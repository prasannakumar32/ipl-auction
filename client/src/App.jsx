import { useEffect, useMemo, useRef, useState } from 'react';
import { clientId, SERVER, socket } from './socket.js';
import VoiceChat from './VoiceChat.jsx';
import { discordInvite, supabase } from './supabase.js';

export const fmt = l => (l >= 100 ? `₹${+(l / 100).toFixed(2)} Cr` : `₹${l} L`);
const incr = l => (l < 100 ? 5 : l < 200 ? 10 : l < 500 ? 20 : 25);
const MIN_PRICE = 30;
const emit = (e, d) => new Promise(r => socket.emit(e, d, r));

export default function App() {
  const [meta, setMeta] = useState(null);
  const [room, setRoom] = useState(null);
  const [me, setMe] = useState(null); // { code, memberId }
  const [err, setErr] = useState('');
  const [offset, setOffset] = useState(0);
  const [closingRoom, setClosingRoom] = useState(false);
  const [closeRoomError, setCloseRoomError] = useState('');
  const [googleUser, setGoogleUser] = useState(null);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setGoogleUser(session?.user || null);
      setAuthError('');
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setAuthError(error.message);
      setGoogleUser(data.session?.user || null);
    }).catch(error => setAuthError(error.message));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    fetch(`${SERVER}/api/meta`).then(r => r.json()).then(setMeta).catch(() => setErr('Cannot reach the auction server. Is it running?'));
    const onState = s => { setRoom(s); setOffset(s.serverNow - Date.now()); };
    const onRoomClosed = () => {
      localStorage.removeItem('ipl_session');
      setMe(null); setRoom(null); setErr('This room was closed by its host.');
      setClosingRoom(false); setCloseRoomError('');
    };
    const tryRejoin = async () => {
      const s = JSON.parse(localStorage.getItem('ipl_session') || 'null');
      if (!s) return;
      const r = await emit('room:join', { code: s.code, name: s.name, clientId });
      if (r?.error) localStorage.removeItem('ipl_session'); else setMe({ code: r.code, memberId: r.memberId });
    };
    socket.on('state', onState);
    socket.on('room:closed', onRoomClosed);
    socket.on('connect', tryRejoin);
    if (socket.connected) tryRejoin();
    return () => { socket.off('state', onState); socket.off('room:closed', onRoomClosed); socket.off('connect', tryRejoin); };
  }, []);

  const enter = (r, name) => {
    if (r?.error) return setErr(r.error);
    setClosingRoom(false); setCloseRoomError('');
    setErr(''); setMe({ code: r.code, memberId: r.memberId });
    localStorage.setItem('ipl_session', JSON.stringify({ code: r.code, name }));
  };
  const leave = () => {
    if (socket.connected) socket.emit('room:leave');
    localStorage.removeItem('ipl_session'); setMe(null); setRoom(null);
    setClosingRoom(false); setCloseRoomError('');
  };
  const closeRoom = async () => {
    if (!window.confirm('Close this room for everyone and permanently delete its room and sales data? Save results first if needed.')) return;
    setClosingRoom(true); setCloseRoomError('');
    try {
      const result = await emit('room:close');
      if (result?.error) { setCloseRoomError(result.error); setClosingRoom(false); }
    } catch {
      setCloseRoomError('Could not reach the server. Check your connection and try again.');
      setClosingRoom(false);
    }
  };
  const signInWithGoogle = async () => {
    if (!supabase) return setAuthError('Google sign-in is not configured. Guest play is still available.');
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) setAuthError(error.message);
    } catch (error) {
      setAuthError(error.message);
    }
  };
  const signOut = async () => {
    if (!supabase) return;
    try {
      const { error } = await supabase.auth.signOut();
      if (error) setAuthError(error.message);
    } catch (error) {
      setAuthError(error.message);
    }
  };

  const myMember = room?.members.find(m => m.memberId === me?.memberId);
  const teamsMeta = useMemo(() => Object.fromEntries((meta?.teams || []).map(t => [t.id, t])), [meta]);

  if (!meta) return <div className="wrap"><div className="card">{err || 'Loading…'}</div></div>;
  if (!me || !room) return (
    <Home
      onEnter={enter}
      teamCount={meta.teams.length}
      err={err}
      authError={authError}
      googleUser={googleUser}
      authConfigured={!!supabase}
      onGoogleSignIn={signInWithGoogle}
      onSignOut={signOut}
      onDismissNotification={() => { setErr(''); setAuthError(''); }}
    />
  );

  const ctx = { room, me, myMember, teamsMeta, offset, leave, closeRoom, closingRoom };
  return (
    <div className="wrap">
      <div className="top no-print">
        <div className="brand">🏏 IPL <span>2027</span> Mock Auction</div>
        <div className="row">
          <span className="pill">Room <b>{room.code}</b></span>
          <span className={`pill room-visibility ${room.visibility === 'public' ? 'public' : 'private'}`}>{room.visibility === 'public' ? 'Public room' : 'Private room'}</span>
          <span className="pill">You: <b>{myMember?.name}</b>{myMember?.teamId ? <> · <b>{myMember.teamId}</b></> : ' · spectator'}</span>
          {myMember?.isHost && <button className="btn red sm" disabled={closingRoom} onClick={closeRoom}>{closingRoom ? 'Closing…' : 'Close room'}</button>}
          <button className="btn ghost sm" onClick={leave}>Leave</button>
        </div>
      </div>
      {closeRoomError && <div className="err no-print">{closeRoomError}</div>}
      {room.status !== 'done' && <VoiceChat discordInvite={discordInvite} />}
      {room.status === 'lobby' && <Lobby {...ctx} />}
      {(room.status === 'live' || room.status === 'paused') && <Auction {...ctx} />}
      {room.status === 'done' && <Results {...ctx} />}
    </div>
  );
}

function Home({ onEnter, teamCount, err, authError, googleUser, authConfigured, onGoogleSignIn, onSignOut, onDismissNotification }) {
  const [name, setName] = useState(localStorage.getItem('ipl_name') || '');
  const [code, setCode] = useState('');
  const [visibility, setVisibility] = useState('private');
  const [publicRooms, setPublicRooms] = useState([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [entering, setEntering] = useState(false);
  const [connected, setConnected] = useState(socket.connected);
  const profileName = googleUser?.user_metadata?.full_name || googleUser?.user_metadata?.name || googleUser?.email?.split('@')[0] || '';
  useEffect(() => {
    if (profileName) setName(current => current || profileName.slice(0, 20));
  }, [profileName]);
  useEffect(() => {
    let active = true;
    const updateRooms = rooms => {
      if (!active) return;
      setPublicRooms(Array.isArray(rooms) ? rooms : []);
      setRoomsLoading(false);
    };
    const refreshRooms = () => {
      setConnected(true);
      socket.emit('rooms:discover', updateRooms);
    };
    const disconnected = () => { setConnected(false); setRoomsLoading(false); };
    socket.on('rooms:list', updateRooms);
    socket.on('connect', refreshRooms);
    socket.on('disconnect', disconnected);
    setConnected(socket.connected);
    if (socket.connected) refreshRooms();
    return () => {
      active = false;
      socket.off('rooms:list', updateRooms);
      socket.off('connect', refreshRooms);
      socket.off('disconnect', disconnected);
    };
  }, []);
  const go = async (kind, roomCode = code) => {
    const roomName = name.trim() || profileName;
    if (!roomName) return;
    localStorage.setItem('ipl_name', roomName);
    setEntering(true);
    try {
      const event = kind === 'create' ? 'room:create' : 'room:join';
      const payload = kind === 'create' ? { name: roomName, clientId, visibility } : { name: roomName, code: roomCode, clientId };
      const r = await emit(event, payload);
      onEnter(r, roomName);
    } finally {
      setEntering(false);
    }
  };
  const canEnter = (!!name.trim() || !!googleUser) && connected && !entering;
  return (
    <div className="wrap home">
      <header className="home-header">
        <div className="brand">🏏 IPL <span>2027</span> Mock Auction</div>
        <span className="season-tag">FRIENDS • FRANCHISES • LIVE BIDDING</span>
      </header>
      <section className="home-hero">
        <div className="hero-copy">
          <span className="eyebrow">YOUR AUCTION. YOUR STRATEGY.</span>
          <h1>Build your squad.<br /><span>Own the auction.</span></h1>
          <p>Pick a franchise, challenge your friends and compete for every player. Unclaimed teams keep bidding with the auction bots.</p>
          <div className="hero-highlights">
            <span><b>{teamCount}</b> franchises</span><span><b>282</b> players</span><span><b>Live</b> multiplayer</span>
          </div>
        </div>
        <div className="hero-scorecard" aria-hidden="true">
          <span className="scorecard-label">THE HAMMER IS YOURS</span>
          <strong>₹<span>200</span><small>Cr</small></strong>
          <i />
          <span className="scorecard-foot">Pick your team. Make it count.</span>
        </div>
      </section>
      <section className="account-strip">
        <div className="account-copy">
          <span className="account-icon">✦</span>
          <div><b>{googleUser ? 'Signed in' : 'Play your way'}</b><span>{googleUser ? googleUser.email : 'Continue as a guest or connect with Google.'}</span></div>
        </div>
        {googleUser
          ? <button className="btn ghost sm" onClick={onSignOut}>Sign out</button>
          : <button className="btn ghost" disabled={!authConfigured} onClick={onGoogleSignIn}>Continue with Google</button>}
      </section>
      {!googleUser && !authConfigured && (
        <p className="auth-note" role="status">
          Google sign-in is unavailable until <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> are set in Render and the client is rebuilt. Guest play is ready.
        </p>
      )}
      <section className="card identity-card">
        <label className="mut" htmlFor="player-name">Your player name{googleUser ? ' (optional)' : ''}</label>
        <input id="player-name" value={name} maxLength={20} onChange={e => setName(e.target.value)} placeholder="e.g. Prasanna" autoComplete="nickname" />
      </section>
      <div className="room-actions">
        <section className="card room-action-card create-card">
          <div className="action-heading"><span className="action-icon">＋</span><div><span className="eyebrow">START A GAME</span><h2>Create a room</h2></div></div>
          <p className="mut">Choose who can find your lobby. You can wait for friends or start when ready.</p>
          <div className="visibility-picker" role="group" aria-label="Room visibility">
            <button type="button" className={`visibility-option ${visibility === 'private' ? 'selected' : ''}`} aria-pressed={visibility === 'private'} onClick={() => setVisibility('private')}>
              <span className="visibility-icon">⌑</span><span><b>Private</b><small>Join with room code</small></span>
            </button>
            <button type="button" className={`visibility-option ${visibility === 'public' ? 'selected' : ''}`} aria-pressed={visibility === 'public'} onClick={() => setVisibility('public')}>
              <span className="visibility-icon">◎</span><span><b>Public</b><small>Discoverable in lobby</small></span>
            </button>
          </div>
          <button className="btn gold action-button" disabled={!canEnter} onClick={() => go('create')}>{entering ? 'Opening room…' : !connected ? 'Connecting…' : `Create ${visibility} room`}</button>
        </section>
        <section className="card room-action-card join-card">
          <div className="action-heading"><span className="action-icon">↗</span><div><span className="eyebrow">GOT AN INVITE?</span><h2>Join a private room</h2></div></div>
          <p className="mut">Enter the 5-character code shared by the host.</p>
          <label className="sr-only" htmlFor="room-code">Room code</label>
          <input id="room-code" className="room-code-input" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="ROOM CODE" maxLength={5} autoCapitalize="characters" />
          <button className="btn action-button" disabled={!canEnter || code.length < 5} onClick={() => go('join')}>{!connected ? 'Connecting…' : 'Join with code'}</button>
        </section>
      </div>
      <section className="card public-directory">
        <div className="directory-heading">
          <div><span className="eyebrow">OPEN LOBBIES</span><h2>Join a public room</h2><p className="mut">Public rooms are visible while their host is waiting in the lobby.</p></div>
          <button className="btn ghost sm" disabled={roomsLoading || !socket.connected} onClick={() => {
            setRoomsLoading(true);
            socket.emit('rooms:discover', rooms => { setPublicRooms(Array.isArray(rooms) ? rooms : []); setRoomsLoading(false); });
          }}>{roomsLoading ? 'Refreshing…' : 'Refresh'}</button>
        </div>
        <div className="public-room-list" aria-live="polite">
          {roomsLoading && !publicRooms.length
            ? <div className="directory-empty"><span className="loading-dot" /> Connecting to public lobbies…</div>
            : publicRooms.length
              ? publicRooms.map(publicRoom => (
                <article className="public-room" key={publicRoom.code}>
                  <div className="public-room-info"><span className="public-status"><i /> OPEN</span><h3>{publicRoom.hostName}'s room</h3><p>{publicRoom.memberCount} {publicRoom.memberCount === 1 ? 'player' : 'players'} · {publicRoom.availableTeams} franchises available</p></div>
                  <button className="btn sm" disabled={!canEnter} aria-label={`Join ${publicRoom.hostName}'s public room`} onClick={() => go('join', publicRoom.code)}>Join room</button>
                </article>
              ))
              : <div className="directory-empty"><span className="empty-icon">⌂</span><div><b>{connected ? 'No public rooms right now' : 'Reconnecting to the auction server'}</b><span>{connected ? 'Create one above or join with a private room code.' : 'Room actions will be available when the connection returns.'}</span></div></div>}
        </div>
      </section>
      {(authError || err) && (
        <NotificationDialog
          title={authError ? 'Google sign-in failed' : err === 'Room not found' ? 'Room not found' : 'Unable to continue'}
          message={authError || (err === 'Room not found' ? 'We could not find a room with that code. Check it with the host and try again.' : err)}
          onClose={onDismissNotification}
        />
      )}
    </div>
  );
}

function NotificationDialog({ title, message, onClose }) {
  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="notification-dialog"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="notification-title"
      aria-describedby="notification-message"
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="notification-content">
        <span className="notification-icon" aria-hidden="true">!</span>
        <h2 id="notification-title">{title}</h2>
        <p id="notification-message">{message}</p>
        <button className="btn gold" autoFocus onClick={() => dialogRef.current?.close()}>Got it</button>
      </div>
    </dialog>
  );
}

function TeamCard({ t, team, mine, children }) {
  return (
    <div className={`team ${mine ? 'mine' : ''}`} style={{ '--c': t.color }}>
      <h3>{t.name}</h3>
      <div className="stats">
        <span>Purse <b>{fmt(team.purse)}</b></span>
        <span>Slots <b>{team.slots}</b></span>
        <span>OS left <b>{team.osLeft}</b></span>
        <span>Retained <b>{team.retained}</b></span>
      </div>
      {children}
    </div>
  );
}

function RetainedPlayers({ groups }) {
  const visibleGroups = (groups || []).filter(group => group.players.length > 0);
  if (!visibleGroups.length) return <p className="mut">No retained players.</p>;

  return (
    <div className="retained-groups">
      {visibleGroups.map(group => (
        <section className="retained-group" key={group.role}>
          <h4>{group.role}<span>{group.players.length}</span></h4>
          <ul>
            {group.players.map(name => <li key={name}>{name}</li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Lobby({ room, myMember, teamsMeta }) {
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const pick = async id => { const r = await emit('team:pick', { teamId: id }); setMsg(r?.error || ''); };
  const start = async () => { const r = await emit('auction:start'); setMsg(r?.error || ''); };
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
    } catch {
      setMsg('Could not copy the room code. Please copy it manually.');
    }
  };
  const canStart = Object.values(room.teams).some(team => team.owner);
  const owners = Object.fromEntries(room.members.map(m => [m.memberId, m.name]));
  return (
    <>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <div className="mut">{room.visibility === 'public' ? 'Public room · anyone can join while you wait' : 'Private room · share this code with invited friends'}</div>
            <div className="room-code-row">
              <div className="code">{room.code}</div>
              <button className="btn ghost sm" onClick={copyCode}>{copied ? 'Copied' : 'Copy code'}</button>
            </div>
          </div>
          <div style={{ minWidth: 220 }}>
            <div className="mut">Players in lobby ({room.members.length})</div>
            {room.members.map(m => <div key={m.memberId}>{m.name}{m.isHost ? ' 👑' : ''} <span className="mut">{m.teamId ? `· ${m.teamId}` : '· no team yet'}</span></div>)}
          </div>
          {myMember?.isHost
            ? <div className="host-lobby-actions">
              <span className="mut">Wait for friends or start now. Unclaimed teams are bots.</span>
              <button className="btn gold" disabled={!canStart} onClick={start}>Start auction ▶</button>
            </div>
            : <span className="pill">Waiting for the host to start…</span>}
        </div>
        {msg && <div className="err">{msg}</div>}
      </div>
      <h3 style={{ marginTop: 18 }}>Pick your franchise <span className="mut" style={{ fontWeight: 400, fontSize: 13 }}>(teams nobody picks will be played by bots)</span></h3>
      <div className="teams">
        {Object.values(room.teams).map(team => {
          const t = teamsMeta[team.id]; const mine = team.owner === myMember?.memberId;
          return (
            <TeamCard key={team.id} t={t} team={team} mine={mine}>
              {team.owner
                ? <div><b>{owners[team.owner]}</b> {mine && <button className="btn ghost sm" onClick={() => pick(null)}>Release</button>}</div>
                : <div className="row"><span className="mut">🤖 Bot</span><button className="btn sm" onClick={() => pick(team.id)}>Play as {team.id}</button></div>}
            </TeamCard>
          );
        })}
      </div>
    </>
  );
}

function useCountdown(endsAt, offset) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(i); }, []);
  return endsAt ? Math.max(0, Math.ceil((endsAt - (now + offset)) / 1000)) : 0;
}

const playerPortraitCache = new Map();

function PlayerPortrait({ player }) {
  const [portrait, setPortrait] = useState(() => playerPortraitCache.get(player.id) || null);
  const [loaded, setLoaded] = useState(false);
  const initials = player.name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase();
  const photo = portrait?.image || '';

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setLoaded(false);
    setPortrait(playerPortraitCache.get(player.id) || null);

    const cached = playerPortraitCache.get(player.id);
    if (cached) {
      setPortrait(cached);
      return () => { cancelled = true; controller.abort(); };
    }

    fetch(`${SERVER}/api/players/${player.id}/profile`, { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (cancelled) return;
        const image = data?.image;
        if (typeof image === 'string' &&
            /^https?:\/\//i.test(image) &&
            !/default-player-logo/i.test(image)) {
          const value = { image, attribution: data.imageAttribution || null };
          playerPortraitCache.set(player.id, value);
          setPortrait(value);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; controller.abort(); };
  }, [player.id]);

  return (
    <div className="player-portrait-wrap">
      <div className={`player-portrait ${loaded ? 'loaded' : ''}`}>
        {photo ? (
          <img src={photo} alt={player.name} onLoad={() => setLoaded(true)} onError={() => {
            playerPortraitCache.delete(player.id);
            setPortrait(null);
          }} />
        ) : (
          <span aria-label={player.name}>{initials}</span>
        )}
      </div>
      {photo && portrait?.attribution && (
        <div className="photo-credit">
          <a href={portrait.attribution.sourceUrl} target="_blank" rel="noreferrer">
            Photo: {portrait.attribution.photographer}
          </a>
          {portrait.attribution.license && (
            <> · <a href={portrait.attribution.licenseUrl || portrait.attribution.sourceUrl} target="_blank" rel="noreferrer">{portrait.attribution.license}</a></>
          )}
        </div>
      )}
    </div>
  );
}

function PlayerProfile({ player }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setProfile(null);
    setProfileError('');
    setLoading(true);
    fetch(`${SERVER}/api/players/${player.id}/profile`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load the player profile');
        return data;
      })
      .then(data => setProfile(data))
      .catch(error => {
        if (error.name !== 'AbortError') setProfileError(error.message);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [player.id]);

  const batting = profile?.batting;
  const bowling = profile?.bowling;
  const cricinfo = profile?.cricinfo;
  const statsSourceLabel = profile?.statsSource === 'Cricsheet IPL' ? 'IPL Stats · Cricsheet'
    : profile?.statsSource === 'Cricsheet IPL + T20I' ? 'IPL Stats + T20I fallback · Cricsheet'
    : profile?.statsSource === 'Cricsheet T20I' ? 'T20I Stats · Cricsheet'
    : profile?.statsSource === 'ESPNcricinfo T20' ? 'T20 Career Stats · ESPNcricinfo'
    : profile?.statsSource === 'Unavailable' ? 'Stats unavailable'
    : 'Career stats';
  const hasCricinfoData = Object.values(cricinfo || {}).some(value =>
    value !== null && value !== undefined && value !== ''
  );
  return (
    <div className="t20i-panel">
      <div className="t20i-heading">
        <span>{statsSourceLabel}</span>
        {profile?.profileUrl && <a href={profile.profileUrl} target="_blank" rel="noreferrer">Wikipedia ↗</a>}
      </div>
      {loading ? (
        <div className="t20i-loading">Loading player profile…</div>
      ) : profileError ? (
        <div className="t20i-loading">{profileError}</div>
      ) : (
        <>
          {profile?.bio && <p className="mut" style={{ margin: '0 0 10px', lineHeight: 1.5 }}>{profile.bio}</p>}
          <div className="t20i-grid">
            <div className="t20i-section">
              <strong>Batting</strong>
              {batting ? (
                <>
                  <span><b>{batting.matches}</b><small>Matches</small></span>
                  <span><b>{batting.runs}</b><small>Runs</small></span>
                  <span><b>{batting.average}</b><small>Average</small></span>
                  <span><b>{batting.strikeRate}</b><small>SR</small></span>
                </>
              ) : <em>Not available</em>}
            </div>
            <div className="t20i-section">
              <strong>Bowling</strong>
              {bowling ? (
                <>
                  <span><b>{bowling.wickets}</b><small>Wickets</small></span>
                  <span><b>{bowling.best}</b><small>BBI</small></span>
                  <span><b>{bowling.average}</b><small>Average</small></span>
                  <span><b>{bowling.economy}</b><small>Econ</small></span>
                </>
              ) : <em>Not available</em>}
            </div>
          </div>
          {hasCricinfoData && (
            <>
              <div className="t20i-heading" style={{ marginTop: 12 }}>
                <span>ESPNcricinfo profile</span>
                {cricinfo.profileUrl && <a href={cricinfo.profileUrl} target="_blank" rel="noreferrer">Player card ↗</a>}
              </div>
              <div className="cricinfo-grid">
                <div><small>Name</small><b>{cricinfo.fullName || player.name}</b></div>
                <div><small>Team</small><b>{cricinfo.team || '—'}</b></div>
                <div><small>Role</small><b>{cricinfo.role || '—'}</b></div>
                <div><small>Date of birth</small><b>{cricinfo.dateOfBirth || '—'}</b></div>
                <div><small>Age</small><b>{cricinfo.age ?? '—'}</b></div>
                <div><small>Gender</small><b>{cricinfo.gender || '—'}</b></div>
                {cricinfo.battingStyle && <div><small>Batting style</small><b>{cricinfo.battingStyle}</b></div>}
                {cricinfo.bowlingStyle && <div><small>Bowling style</small><b>{cricinfo.bowlingStyle}</b></div>}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function Auction({ room, myMember, teamsMeta, offset }) {
  const c = room.current;
  const secs = useCountdown(c?.endsAt, offset);
  const [tab, setTab] = useState('mine');
  const [viewTeam, setViewTeam] = useState(null);
  const [msg, setMsg] = useState('');
  const myTeam = myMember?.teamId && room.teams[myMember.teamId];
  const isHost = myMember?.isHost;
  const hostAlone = isHost && room.activeMemberCount === 1;
  const next = c ? (c.bidder ? c.bid + incr(c.bid) : c.player.base) : 0;
  const holder = c?.bidder && teamsMeta[c.bidder];

  const biddingOpensAt = c && Date.now() + offset < c.openAt;
  const why = room.status === 'paused' ? 'Auction paused'
    : !myTeam ? 'Spectating – pick a team in the lobby next time'
    : c?.bidder === myMember.teamId ? 'You are the highest bidder'
    : secs === 0 ? 'Automatic hammer…'
    : biddingOpensAt ? 'Bidding opens shortly…'
    : myTeam.slots <= 0 ? 'Your squad is full'
    : c?.player.overseas && myTeam.osLeft <= 0 ? 'No overseas slots left'
    : myTeam.purse - next < (myTeam.slots - 1) * MIN_PRICE ? 'Not enough purse to fill remaining squad slots' : '';
  const canBid = room.phase === 'lot' && room.status === 'live' && secs > 0 && !biddingOpensAt && !why;
  const bid = async () => { const r = await emit('bid'); setMsg(r?.error || ''); };
  const host = async e => { const r = await emit(e); setMsg(r?.error || ''); };
  const passSet = async () => {
    if (window.confirm(`Pass this player and the remaining players in ${c.player.setCode}? They can return in the accelerated round.`)) {
      await host('auction:pass-set');
    }
  };

  // keyboard shortcut: space to bid
  const bidRef = useRef(); bidRef.current = { canBid, bid };
  useEffect(() => {
    const h = e => { if (e.code === 'Space' && e.target.tagName !== 'INPUT') { e.preventDefault(); if (bidRef.current.canBid) bidRef.current.bid(); } };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, []);

  const shown = viewTeam || myMember?.teamId;
  const shownTeam = shown && room.teams[shown];
  const retained = shown ? teamsMeta[shown].retained : [];

  return (
    <div className="layout">
      <div>
        <div className="card lot">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="pill">Lot <b>{room.progress.done}</b> / {room.progress.total}{room.progress.accel ? ' ⚡ accelerated' : ''}</span>
            {room.paused && <span className="pill" style={{ color: 'var(--gold)' }}>⏸ PAUSED</span>}
            {isHost && (
              <div className="row">
                {room.status === 'live' && c && room.phase === 'lot' && (
                  hostAlone ? (
                    <>
                      <button className="btn ghost sm" disabled={!!c.bidder && !!room.teams[c.bidder]?.owner} onClick={() => host('auction:pass-player')}>Pass player</button>
                      <button className="btn ghost sm" disabled={!!c.bidder && !!room.teams[c.bidder]?.owner} onClick={passSet}>Pass set</button>
                    </>
                  ) : <span className="mut host-skip-note">Skip is available when you’re alone in the room</span>
                )}
                {room.status === 'live' ? <button className="btn ghost sm" onClick={() => host('auction:pause')}>Pause</button> : <button className="btn gold sm" onClick={() => host('auction:resume')}>Resume</button>}
              </div>
            )}
          </div>
          <div className="bar"><i style={{ width: `${(room.progress.done / room.progress.total) * 100}%` }} /></div>

          {c && room.phase === 'lot' ? (
            <>
              <div style={{ marginTop: 14 }} className="mut">Set {c.player.setCode}</div>
              <div className="lot-player">
                <PlayerPortrait player={c.player} />
                <div className="lot-player-details">
                  <div className="name">{c.player.name}</div>
                  <div className="tags">
                    <span className="tag">{c.player.role}</span>
                    <span className={`tag ${c.player.overseas ? 'os' : ''}`}>{c.player.country}{c.player.overseas ? ' ✈ overseas' : ''}</span>
                    <span className={`tag ${c.player.capped ? 'cap' : ''}`}>{c.player.capped ? 'Capped' : 'Uncapped'}</span>
                    <span className="tag">Base {fmt(c.player.base)}</span>
                  </div>
                  <PlayerProfile player={c.player} />
                </div>
              </div>
              <div className="bidrow">
                <div>
                  <div className="mut">{c.bidder ? 'Current bid' : 'Opening price'}</div>
                  <div className="price">{fmt(c.bidder ? c.bid : c.player.base)}</div>
                  {holder && <span className="holder" style={{ '--c': holder.color }}>{c.bidder}{room.teams[c.bidder].owner ? '' : ' 🤖'}</span>}
                </div>
                <div className={`timer ${secs <= 5 ? 'low' : ''}`}>{secs === 0 ? '🔨' : `${secs}s`}</div>
              </div>
              <button className="btn gold bigbid" disabled={!canBid} onClick={bid}>{canBid ? `BID ${fmt(next)}  (Space)` : why || 'Waiting…'}</button>
              {msg && <div className="err">{msg}</div>}
            </>
          ) : (
            <div style={{ padding: '28px 0', textAlign: 'center' }} className="mut">Next lot coming up…</div>
          )}

          {room.lastResult && (
            <div className={`banner ${room.lastResult.sold ? 'sold' : 'unsold'}`}>
              {room.lastResult.sold
                ? `SOLD! ${room.lastResult.player.name} → ${teamsMeta[room.lastResult.teamId].name} for ${fmt(room.lastResult.price)}`
                : room.lastResult.passed
                  ? `PASSED: ${room.lastResult.player.name}${room.lastResult.passedCount > 1 ? ` · ${room.lastResult.passedCount} players from ${room.lastResult.player.setCode}` : ''}`
                  : `UNSOLD: ${room.lastResult.player.name}`}
            </div>
          )}
        </div>

        <div className="tabs">
          {[['mine', 'Squad'], ['log', 'Live log'], ['next', 'Up next']].map(([k, l]) => <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
        </div>
        <div className="card list">
          {tab === 'mine' && (shownTeam ? (
            <>
              <div><b>{teamsMeta[shown].name}</b> <span className="mut">· purse {fmt(shownTeam.purse)} · {shownTeam.slots} slots · {shownTeam.osLeft} overseas left</span></div>
              <div className="mut" style={{ marginTop: 6 }}>Bought in this auction ({shownTeam.bought.length})</div>
              {shownTeam.bought.length ? shownTeam.bought.map(b => <div key={b.id}><span className="good">{b.name}</span> {b.overseas ? '✈' : ''} <span className="mut">· {b.role}</span> — {fmt(b.price)}</div>) : <div className="mut">Nothing yet</div>}
              <div className="retained-title">Retained ({retained.length})</div>
              <RetainedPlayers groups={teamsMeta[shown].retainedGroups} />
            </>
          ) : <div className="mut">Click a team on the right to view its squad.</div>)}
          {tab === 'log' && [...room.log].reverse().map((l, i) => <div key={i} className={l.sold ? 'good' : 'mut'}>{l.text}</div>)}
          {tab === 'next' && room.upcoming.map(p => <div key={p.id}>{p.name} <span className="mut">· {p.role}{p.overseas ? ' ✈' : ''} · base {fmt(p.base)}</span></div>)}
        </div>
      </div>

      <div className="card" style={{ alignSelf: 'start' }}>
        <h3 style={{ marginBottom: 8 }}>Franchises</h3>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Team</th><th>Purse</th><th>Slots</th><th>OS</th></tr></thead>
            <tbody>
              {Object.values(room.teams).sort((a, b) => b.purse - a.purse).map(t => (
                <tr key={t.id} className={t.id === myMember?.teamId ? 'me' : ''} onClick={() => { setViewTeam(t.id); setTab('mine'); }} style={{ cursor: 'pointer' }}>
                  <td><span className="dot" style={{ '--c': teamsMeta[t.id].color }} />{t.id} {t.owner ? '👤' : '🤖'}</td>
                  <td>{fmt(t.purse)}</td><td>{t.slots}</td><td>{t.osLeft}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mut" style={{ marginTop: 10, fontSize: 12 }}>
          Bid steps: +5L under ₹1 Cr · +10L to ₹2 Cr · +20L to ₹5 Cr · +25L above. Timer resets to 10s on every bid.
        </div>
      </div>
    </div>
  );
}

function Results({ room, teamsMeta, myMember }) {
  const [exportError, setExportError] = useState('');
  const rows = Object.values(room.teams).map(t => {
    const spent = t.bought.reduce((s, b) => s + b.price, 0);
    const top = [...t.bought].sort((a, b) => b.price - a.price)[0];
    return { ...t, spent, top };
  }).sort((a, b) => b.spent - a.spent);
  const teamId = myMember?.teamId;
  const myTeam = teamId && room.teams[teamId];
  const myTeamMeta = teamId && teamsMeta[teamId];
  const mySpent = myTeam?.bought.reduce((sum, player) => sum + player.price, 0) || 0;
  const exportImage = async () => {
    setExportError('');
    try {
      await downloadSquadPng(myTeam, myTeamMeta, myMember.name);
    } catch (error) {
      setExportError(error.message);
    }
  };
  return (
    <>
      <div className="card no-print"><h2>🏆 Auction complete</h2><p className="mut">{room.progress.done} lots run. Here is how every franchise finished.</p></div>
      {myTeam && myTeamMeta ? (
        <section className="card squad-export" id="squad-export">
          <div className="squad-heading">
            <div>
              <div className="mut">YOUR AUCTION SQUAD</div>
              <h2>{myTeamMeta.name}</h2>
              <p className="mut">Manager: {myMember.name} · IPL 2027 Mock Auction</p>
            </div>
            <div className="squad-actions no-print">
              <button className="btn gold" onClick={() => window.print()}>Save as PDF</button>
              <button className="btn" onClick={exportImage}>Save as PNG</button>
            </div>
          </div>
          <div className="stats squad-stats">
            <span>Players bought <b>{myTeam.bought.length}</b></span>
            <span>Spent <b>{fmt(mySpent)}</b></span>
            <span>Purse left <b>{fmt(myTeam.purse)}</b></span>
            <span>Slots left <b>{myTeam.slots}</b></span>
          </div>
          <h3>Players bought</h3>
          {myTeam.bought.length ? myTeam.bought.map(player => (
            <div className="squad-player" key={player.id}>
              <span><b>{player.name}</b><span className="mut"> · {player.role}{player.overseas ? ' · Overseas' : ''}</span></span>
              <b>{fmt(player.price)}</b>
            </div>
          )) : <p className="mut">No players were bought by this team.</p>}
          {myTeamMeta.retained?.length > 0 && (
            <>
              <h3 className="retained-heading">Retained players</h3>
              <RetainedPlayers groups={myTeamMeta.retainedGroups} />
            </>
          )}
          {exportError && <div className="err no-print">{exportError}</div>}
        </section>
      ) : <div className="card no-print"><p className="mut">You did not select a team, so there is no personal squad to export. All team results are below.</p></div>}
      {room.cleanupPending && <div className="card no-print"><p className="mut">Deleting this room’s saved data… Results remain available until the room is closed.</p></div>}
      {room.cleanupError && <div className="err no-print">Could not automatically delete this room’s saved data. The host can retry by closing the room.</div>}
      <div className="teams no-print">
        {rows.map(t => (
          <TeamCard key={t.id} t={teamsMeta[t.id]} team={t} mine={t.id === myMember?.teamId}>
            <div className="stats"><span>Spent <b>{fmt(t.spent)}</b></span><span>Bought <b>{t.bought.length}</b></span><span>{t.owner ? '👤 Human' : '🤖 Bot'}</span></div>
            {t.top && <div className="mut">Top buy: <b style={{ color: 'var(--gold)' }}>{t.top.name}</b> {fmt(t.top.price)}</div>}
            <div className="list" style={{ maxHeight: 150, marginTop: 6 }}>{t.bought.map(b => <div key={b.id}>{b.name} <span className="mut">— {fmt(b.price)}</span></div>)}</div>
          </TeamCard>
        ))}
      </div>
    </>
  );
}

async function downloadSquadPng(team, teamMeta, ownerName) {
  if (!team || !teamMeta) throw new Error('Select a team before exporting its squad.');
  const retainedGroups = (teamMeta.retainedGroups || []).filter(group => group.players.length > 0);
  const bought = team.bought || [];
  const canvas = document.createElement('canvas');
  const width = 1200;
  canvas.width = width;
  let context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create the squad image in this browser.');

  const padding = 82;
  const contentWidth = width - padding * 2;
  const groupGap = 14;
  const groupWidth = (contentWidth - groupGap) / 2;
  context.font = '600 17px Arial, sans-serif';
  const groupLayouts = retainedGroups.map(group => {
    const lines = [];
    let line = [];
    let lineWidth = 0;
    for (const name of group.players) {
      const chipWidth = context.measureText(name).width + 20;
      const nextWidth = lineWidth + (line.length ? 8 : 0) + chipWidth;
      if (line.length && nextWidth > groupWidth - 32) {
        lines.push(line);
        line = [];
        lineWidth = 0;
      }
      lineWidth += (line.length ? 8 : 0) + chipWidth;
      line.push(name);
    }
    if (line.length) lines.push(line);
    return { group, lines, height: 52 + lines.length * 36 };
  });

  let cursorY = 326;
  let retainedHeadingY = null;
  if (groupLayouts.length) {
    retainedHeadingY = cursorY;
    cursorY += 38;
    for (let index = 0; index < groupLayouts.length; index += 2) {
      const row = groupLayouts.slice(index, index + 2);
      const rowHeight = Math.max(...row.map(layout => layout.height));
      row.forEach((layout, column) => {
        layout.x = padding + column * (groupWidth + groupGap);
        layout.y = cursorY;
      });
      cursorY += rowHeight + 12;
    }
  }
  let boughtHeadingY = null;
  let boughtRowsY = null;
  if (bought.length) {
    cursorY += groupLayouts.length ? 8 : 0;
    boughtHeadingY = cursorY;
    boughtRowsY = cursorY + 40;
    cursorY = boughtRowsY + bought.length * 58;
  }
  const showEmptyMessage = !groupLayouts.length && !bought.length;
  canvas.height = Math.max(390, cursorY + (showEmptyMessage ? 48 : 54));
  context = canvas.getContext('2d');

  context.fillStyle = '#080d18';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#111a2b';
  context.fillRect(40, 40, width - 80, canvas.height - 80);
  context.fillStyle = '#f4bf4f';
  context.fillRect(40, 40, 10, canvas.height - 80);
  context.textBaseline = 'top';
  context.fillStyle = '#9aa9bd';
  context.font = '700 20px Arial, sans-serif';
  context.fillText('IPL 2027 MOCK AUCTION · YOUR SQUAD', 82, 78);
  context.fillStyle = '#f2f5fb';
  context.font = '700 42px Arial, sans-serif';
  context.fillText(teamMeta.name, 82, 116);
  context.fillStyle = '#9aa9bd';
  context.font = '22px Arial, sans-serif';
  context.fillText(`Manager: ${ownerName}`, 82, 174);
  context.fillText(`Bought: ${team.bought.length}   ·   Spent: ${fmt(team.bought.reduce((sum, player) => sum + player.price, 0))}   ·   Purse left: ${fmt(team.purse)}`, 82, 212);
  context.fillStyle = '#f4bf4f';
  context.font = '700 24px Arial, sans-serif';
  context.fillText('SQUAD PLAYERS', 82, 274);

  if (showEmptyMessage) {
    context.fillStyle = '#9aa9bd';
    context.font = '22px Arial, sans-serif';
    context.fillText('No retained or auction players.', 82, 330);
  }

  if (retainedHeadingY !== null) {
    context.fillStyle = '#f4bf4f';
    context.font = '700 20px Arial, sans-serif';
    context.fillText('RETAINED PLAYERS', padding, retainedHeadingY);
  }
  groupLayouts.forEach(({ group, lines, x, y, height }) => {
    context.fillStyle = '#111a2b';
    context.fillRect(x, y, groupWidth, height);
    context.strokeStyle = '#2a3a53';
    context.strokeRect(x, y, groupWidth, height);
    context.fillStyle = '#f2f5fb';
    context.font = '700 19px Arial, sans-serif';
    context.fillText(group.role, x + 14, y + 14);
    context.fillStyle = '#f4bf4f';
    context.font = '700 17px Arial, sans-serif';
    context.textAlign = 'right';
    context.fillText(String(group.players.length), x + groupWidth - 14, y + 16);
    context.textAlign = 'left';

    context.font = '600 17px Arial, sans-serif';
    lines.forEach((line, lineIndex) => {
      let chipX = x + 14;
      const chipY = y + 48 + lineIndex * 36;
      line.forEach(name => {
        const chipWidth = context.measureText(name).width + 20;
        context.fillStyle = '#0b1321';
        context.fillRect(chipX, chipY, chipWidth, 28);
        context.strokeStyle = '#2a3a53';
        context.strokeRect(chipX, chipY, chipWidth, 28);
        context.fillStyle = '#9aa9bd';
        context.fillText(name, chipX + 10, chipY + 5);
        chipX += chipWidth + 8;
      });
    });
  });

  if (boughtHeadingY !== null) {
    context.fillStyle = '#f4bf4f';
    context.font = '700 20px Arial, sans-serif';
    context.fillText('PLAYERS BOUGHT', padding, boughtHeadingY);
  }
  bought.forEach((player, index) => {
    const y = boughtRowsY + index * 58;
    context.strokeStyle = '#2a3a53';
    context.beginPath();
    context.moveTo(padding, y + 50);
    context.lineTo(width - padding, y + 50);
    context.stroke();
    context.fillStyle = '#f2f5fb';
    context.font = '700 22px Arial, sans-serif';
    context.fillText(player.name, 82, y);
    context.fillStyle = '#9aa9bd';
    context.font = '18px Arial, sans-serif';
    context.fillText(`${player.role}${player.overseas ? ' · Overseas' : ''}`, 82, y + 27);
    context.fillStyle = '#63d69a';
    context.font = '700 20px Arial, sans-serif';
    context.textAlign = 'right';
    context.fillText(fmt(player.price), width - padding, y + 8);
    context.textAlign = 'left';
  });

  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The browser could not generate the squad image.');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ipl-2027-${teamMeta.id.toLowerCase()}-squad.png`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
