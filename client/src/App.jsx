import { useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const SERVER = import.meta.env.VITE_SERVER_URL || 'http://localhost:4000';
const socket = io(SERVER);

const clientId = (() => {
  let v = localStorage.getItem('ipl_cid');
  if (!v) { v = crypto.randomUUID(); localStorage.setItem('ipl_cid', v); }
  return v;
})();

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

  useEffect(() => {
    fetch(`${SERVER}/api/meta`).then(r => r.json()).then(setMeta).catch(() => setErr('Cannot reach the auction server. Is it running?'));
    const onState = s => { setRoom(s); setOffset(s.serverNow - Date.now()); };
    const tryRejoin = async () => {
      const s = JSON.parse(localStorage.getItem('ipl_session') || 'null');
      if (!s) return;
      const r = await emit('room:join', { code: s.code, name: s.name, clientId });
      if (r?.error) localStorage.removeItem('ipl_session'); else setMe({ code: r.code, memberId: r.memberId });
    };
    socket.on('state', onState);
    socket.on('connect', tryRejoin);
    if (socket.connected) tryRejoin();
    return () => { socket.off('state', onState); socket.off('connect', tryRejoin); };
  }, []);

  const enter = (r, name) => {
    if (r?.error) return setErr(r.error);
    setErr(''); setMe({ code: r.code, memberId: r.memberId });
    localStorage.setItem('ipl_session', JSON.stringify({ code: r.code, name }));
  };
  const leave = () => { localStorage.removeItem('ipl_session'); setMe(null); setRoom(null); };

  const myMember = room?.members.find(m => m.memberId === me?.memberId);
  const teamsMeta = useMemo(() => Object.fromEntries((meta?.teams || []).map(t => [t.id, t])), [meta]);

  if (!meta) return <div className="wrap"><div className="card">{err || 'Loading…'}</div></div>;
  if (!me || !room) return <Home onEnter={enter} err={err} />;

  const ctx = { room, me, myMember, teamsMeta, offset, leave };
  return (
    <div className="wrap">
      <div className="top">
        <div className="brand">🏏 IPL <span>2027</span> Mock Auction</div>
        <div className="row">
          <span className="pill">Room <b>{room.code}</b></span>
          <span className="pill">You: <b>{myMember?.name}</b>{myMember?.teamId ? <> · <b>{myMember.teamId}</b></> : ' · spectator'}</span>
          <button className="btn ghost sm" onClick={leave}>Leave</button>
        </div>
      </div>
      {room.status === 'lobby' && <Lobby {...ctx} />}
      {(room.status === 'live' || room.status === 'paused') && <Auction {...ctx} />}
      {room.status === 'done' && <Results {...ctx} />}
    </div>
  );
}

function Home({ onEnter, err }) {
  const [name, setName] = useState(localStorage.getItem('ipl_name') || '');
  const [code, setCode] = useState('');
  const go = async (kind) => {
    localStorage.setItem('ipl_name', name);
    const r = await emit(kind === 'create' ? 'room:create' : 'room:join', { name, code, clientId });
    onEnter(r, name);
  };
  return (
    <div className="wrap home">
      <h1>🏏 IPL 2027 Mock Auction</h1>
      <p>Real retentions, real purses, the real 282-player Goa auction pool. Play with friends — unclaimed teams are run by bots.</p>
      <div className="card" style={{ marginTop: 22, textAlign: 'left' }}>
        <label className="mut">Your name</label>
        <input value={name} maxLength={20} onChange={e => setName(e.target.value)} placeholder="e.g. Prasanna" />
      </div>
      <div className="grid2">
        <div className="card">
          <h3>Host a new auction</h3>
          <p className="mut">You get a room code to share with friends.</p>
          <button className="btn gold" disabled={!name.trim()} onClick={() => go('create')}>Create room</button>
        </div>
        <div className="card">
          <h3>Join with a code</h3>
          <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="ROOM CODE" maxLength={5} style={{ margin: '8px 0' }} />
          <button className="btn" disabled={!name.trim() || code.length < 5} onClick={() => go('join')}>Join room</button>
        </div>
      </div>
      {err && <div className="err">{err}</div>}
    </div>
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

function Lobby({ room, myMember, teamsMeta }) {
  const [msg, setMsg] = useState('');
  const pick = async id => { const r = await emit('team:pick', { teamId: id }); setMsg(r?.error || ''); };
  const start = async () => { const r = await emit('auction:start'); setMsg(r?.error || ''); };
  const owners = Object.fromEntries(room.members.map(m => [m.memberId, m.name]));
  return (
    <>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <div className="mut">Share this code with your friends</div>
            <div className="code">{room.code}</div>
          </div>
          <div style={{ minWidth: 220 }}>
            <div className="mut">Players in lobby ({room.members.length})</div>
            {room.members.map(m => <div key={m.memberId}>{m.name}{m.isHost ? ' 👑' : ''} <span className="mut">{m.teamId ? `· ${m.teamId}` : '· no team yet'}</span></div>)}
          </div>
          {myMember?.isHost
            ? <button className="btn gold" onClick={start}>Start auction ▶</button>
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

function Auction({ room, myMember, teamsMeta, offset }) {
  const c = room.current;
  const secs = useCountdown(c?.endsAt, offset);
  const [tab, setTab] = useState('mine');
  const [viewTeam, setViewTeam] = useState(null);
  const [msg, setMsg] = useState('');
  const myTeam = myMember?.teamId && room.teams[myMember.teamId];
  const isHost = myMember?.isHost;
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
  const host = async e => { await emit(e); };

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
                {room.status === 'live' ? <button className="btn ghost sm" onClick={() => host('auction:pause')}>Pause</button> : <button className="btn gold sm" onClick={() => host('auction:resume')}>Resume</button>}
                <button className="btn ghost sm" disabled={room.phase !== 'lot'} onClick={() => host('auction:skip')}>Force hammer</button>
              </div>
            )}
          </div>
          <div className="bar"><i style={{ width: `${(room.progress.done / room.progress.total) * 100}%` }} /></div>

          {c && room.phase === 'lot' ? (
            <>
              <div style={{ marginTop: 14 }} className="mut">Set {c.player.setCode}</div>
              <div className="name">{c.player.name}</div>
              <div className="tags">
                <span className="tag">{c.player.role}</span>
                <span className={`tag ${c.player.overseas ? 'os' : ''}`}>{c.player.country}{c.player.overseas ? ' ✈ overseas' : ''}</span>
                <span className={`tag ${c.player.capped ? 'cap' : ''}`}>{c.player.capped ? 'Capped' : 'Uncapped'}</span>
                <span className="tag">Base {fmt(c.player.base)}</span>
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
              <div className="mut" style={{ marginTop: 6 }}>Retained ({retained.length})</div>
              <div className="mut">{retained.join(', ')}</div>
            </>
          ) : <div className="mut">Click a team on the right to view its squad.</div>)}
          {tab === 'log' && [...room.log].reverse().map((l, i) => <div key={i} className={l.sold ? 'good' : 'mut'}>{l.text}</div>)}
          {tab === 'next' && room.upcoming.map(p => <div key={p.id}>{p.name} <span className="mut">· {p.role}{p.overseas ? ' ✈' : ''} · base {fmt(p.base)}</span></div>)}
        </div>
      </div>

      <div className="card" style={{ alignSelf: 'start' }}>
        <h3 style={{ marginBottom: 8 }}>Franchises</h3>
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
        <div className="mut" style={{ marginTop: 10, fontSize: 12 }}>
          Bid steps: +5L under ₹1 Cr · +10L to ₹2 Cr · +20L to ₹5 Cr · +25L above. Timer resets to 10s on every bid.
        </div>
      </div>
    </div>
  );
}

function Results({ room, teamsMeta, myMember }) {
  const rows = Object.values(room.teams).map(t => {
    const spent = t.bought.reduce((s, b) => s + b.price, 0);
    const top = [...t.bought].sort((a, b) => b.price - a.price)[0];
    return { ...t, spent, top };
  }).sort((a, b) => b.spent - a.spent);
  return (
    <>
      <div className="card"><h2>🏆 Auction complete</h2><p className="mut">{room.progress.done} lots run. Here is how every franchise finished.</p></div>
      <div className="teams">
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
