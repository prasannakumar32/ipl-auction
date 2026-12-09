import { useEffect, useRef, useState } from 'react';
import { socket } from './socket.js';

const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];

export default function VoiceChat({ discordInvite }) {
  const [voiceOn, setVoiceOn] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [error, setError] = useState('');
  const localStream = useRef(null);
  const peerConnections = useRef(new Map());
  const pendingCandidates = useRef(new Map());
  const peerNames = useRef(new Map());
  const active = useRef(false);
  const connectPeerRef = useRef(null);
  const cleanupRef = useRef(null);

  const stopVoice = (notify = true) => {
    if (notify && active.current && socket.connected) socket.emit('voice:leave');
    active.current = false;
    localStream.current?.getTracks().forEach(track => track.stop());
    localStream.current = null;
    peerConnections.current.forEach(peer => peer.close());
    peerConnections.current.clear();
    pendingCandidates.current.clear();
    peerNames.current.clear();
    setParticipants([]);
    setRemoteStreams({});
    setVoiceOn(false);
    setMuted(false);
    setConnecting(false);
  };
  cleanupRef.current = stopVoice;

  useEffect(() => {
    const refreshParticipants = () => setParticipants(
      [...peerNames.current].map(([peerId, peerName]) => ({ peerId, name: peerName })),
    );
    const sendSignal = (to, signal) => {
      if (!active.current) return;
      socket.emit('voice:signal', { to, signal }, response => {
        if (response?.error) setError(response.error);
      });
    };
    const createPeer = (peerId, peerName) => {
      peerNames.current.set(peerId, peerName || 'Friend');
      let peer = peerConnections.current.get(peerId);
      if (peer) return peer;

      peer = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      peerConnections.current.set(peerId, peer);
      localStream.current?.getTracks().forEach(track => peer.addTrack(track, localStream.current));
      peer.onicecandidate = event => {
        if (event.candidate) sendSignal(peerId, { candidate: event.candidate });
      };
      peer.ontrack = event => {
        const [stream] = event.streams;
        if (stream) setRemoteStreams(current => ({ ...current, [peerId]: stream }));
      };
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === 'failed') setError('Voice connection failed. Try the Discord option.');
      };
      return peer;
    };
    const connectPeer = async (peerId, peerName, shouldOffer) => {
      const peer = createPeer(peerId, peerName);
      refreshParticipants();
      if (shouldOffer && peer.signalingState === 'stable') {
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        sendSignal(peerId, { description: peer.localDescription });
      }
    };
    connectPeerRef.current = connectPeer;

    const onPeerJoined = ({ peerId, name: peerName }) => {
      if (!active.current || !peerId || peerId === socket.id) return;
      connectPeer(peerId, peerName, socket.id.localeCompare(peerId) < 0)
        .catch(connectError => setError(connectError.message));
    };
    const onPeerLeft = ({ peerId }) => {
      peerConnections.current.get(peerId)?.close();
      peerConnections.current.delete(peerId);
      pendingCandidates.current.delete(peerId);
      peerNames.current.delete(peerId);
      setRemoteStreams(current => {
        const next = { ...current };
        delete next[peerId];
        return next;
      });
      refreshParticipants();
    };
    const onSignal = async ({ from, signal }) => {
      if (!active.current || !from || !signal) return;
      try {
        const peer = createPeer(from, peerNames.current.get(from));
        refreshParticipants();
        if (signal.description) {
          await peer.setRemoteDescription(signal.description);
          if (signal.description.type === 'offer') {
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            sendSignal(from, { description: peer.localDescription });
          }
          const candidates = pendingCandidates.current.get(from) || [];
          for (const candidate of candidates) await peer.addIceCandidate(candidate);
          pendingCandidates.current.delete(from);
        } else if (signal.candidate) {
          if (peer.remoteDescription) await peer.addIceCandidate(signal.candidate);
          else pendingCandidates.current.set(from, [...(pendingCandidates.current.get(from) || []), signal.candidate]);
        }
      } catch (signalError) {
        setError(signalError.message);
      }
    };
    const onDisconnect = () => {
      if (!active.current) return;
      cleanupRef.current?.(false);
      setError('Voice disconnected. Rejoin to use your microphone again.');
    };

    socket.on('voice:peer-joined', onPeerJoined);
    socket.on('voice:peer-left', onPeerLeft);
    socket.on('voice:signal', onSignal);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('voice:peer-joined', onPeerJoined);
      socket.off('voice:peer-left', onPeerLeft);
      socket.off('voice:signal', onSignal);
      socket.off('disconnect', onDisconnect);
      connectPeerRef.current = null;
      cleanupRef.current?.();
    };
  }, []);

  const joinVoice = async () => {
    setError('');
    if (!socket.connected) {
      setError('Connecting to the auction server. Please try again in a moment.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone access is not available in this browser.');
      return;
    }
    setConnecting(true);
    try {
      localStream.current = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      active.current = true;
      const joinTimeout = window.setTimeout(() => {
        if (!active.current) return;
        setError('Voice chat did not respond. Please try again or use Discord.');
        cleanupRef.current?.();
      }, 15000);
      socket.emit('voice:join', {}, response => {
        window.clearTimeout(joinTimeout);
        if (!active.current) return;
        if (response?.error) {
          setError(response.error);
          cleanupRef.current?.(false);
          return;
        }
        const peers = response?.peers || [];
        peers.forEach(peer => peerNames.current.set(peer.peerId, peer.name));
        setParticipants([...peerNames.current].map(([peerId, peerName]) => ({ peerId, name: peerName })));
        setVoiceOn(true);
        setConnecting(false);
        peers.forEach(peer => {
          const shouldOffer = socket.id.localeCompare(peer.peerId) < 0;
          const connectPeer = connectPeerRef.current;
          if (connectPeer) connectPeer(peer.peerId, peer.name, shouldOffer)
            .catch(connectError => setError(connectError.message));
        });
      });
    } catch (mediaError) {
      cleanupRef.current?.(false);
      setError(mediaError.message || 'Could not access your microphone. Check browser permissions.');
    }
  };

  const toggleMute = () => {
    const nextMuted = !muted;
    localStream.current?.getAudioTracks().forEach(track => { track.enabled = !nextMuted; });
    setMuted(nextMuted);
  };

  return (
    <section className="card voice-panel">
      <div className="voice-copy">
        <h3>Friends voice chat</h3>
        <p className="mut">Join when you’re ready. Your microphone stays off until you allow it.</p>
        {voiceOn && <div className="mut">Connected to {participants.length} friend{participants.length === 1 ? '' : 's'}.</div>}
      </div>
      <div className="voice-controls">
        {voiceOn ? (
          <>
            <button className="btn ghost" onClick={toggleMute}>{muted ? 'Unmute mic' : 'Mute mic'}</button>
            <button className="btn red" onClick={() => stopVoice()}>Leave voice</button>
          </>
        ) : <button className="btn gold" disabled={connecting} onClick={joinVoice}>{connecting ? 'Connecting…' : 'Enable mic'}</button>}
        {discordInvite
          ? <a className="btn ghost" href={discordInvite} target="_blank" rel="noreferrer">Join Discord</a>
          : <span className="mut voice-hint">Add VITE_DISCORD_INVITE to enable Discord.</span>}
      </div>
      {participants.map(person => <span className="voice-person" key={person.peerId}>{person.name}</span>)}
      {Object.entries(remoteStreams).map(([peerId, stream]) => (
        <audio
          className="voice-audio"
          key={peerId}
          autoPlay
          playsInline
          ref={element => {
            if (element && element.srcObject !== stream) element.srcObject = stream;
          }}
        />
      ))}
      {error && <div className="err voice-error">{error}</div>}
    </section>
  );
}
