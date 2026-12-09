import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import http from 'http';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { createClient } from '@supabase/supabase-js';
import { TEAMS } from './data/teams.js';
import { PLAYERS } from './data/players.js';

const PORT = process.env.PORT || 4000;
const ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const sb = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY) : null;
if (!sb) console.warn('⚠ Supabase env missing – rooms will not be persisted.');

const LOT_SECS = 20, BID_RESET_SECS = 10, BREAK_MS = 3500, MIN_PRICE = 30;
const rooms = new Map();
const byId = new Map(PLAYERS.map(p => [p.id, p]));

// ---------- helpers ----------
const inc = l => (l < 100 ? 5 : l < 200 ? 10 : l < 500 ? 20 : 25); // lakh
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const rid = (n = 6) => Array.from({ length: n }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');
function rnd(str) { // deterministic 0..1 hash
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^= h >>> 16) >>> 0) / 4294967296;
}
const nextAmount = c => (c.bidder ? c.bid + inc(c.bid) : c.player.base);

function buildQueue() {
  const sets = new Map();
  PLAYERS.forEach(p => { if (!sets.has(p.setNo)) sets.set(p.setNo, []); sets.get(p.setNo).push(p.id); });
  return [...sets.keys()].sort((a, b) => a - b).flatMap(k => shuffle(sets.get(k)));
}

function newRoom(code, visibility = 'private') {
  const teams = {};
  TEAMS.forEach(t => { teams[t.id] = { id: t.id, purse: t.purse, slots: t.slots, osLeft: t.os, retained: t.retained.length, bought: [], owner: null }; });
  return { code, visibility, status: 'lobby', phase: 'idle', teams, members: {}, queue: buildQueue(), cursor: 0, current: null, lastResult: null,
    sales: [], unsold: [], log: [], seed: rid(8), accel: false, breakUntil: 0, pausedAt: 0,
    pendingWrites: [], cleanupPending: false, cleanupError: false, closing: false, voiceMembers: new Map() };
}

// ---------- bot brain ----------
function worth(room, p) { // what the "market" thinks the player is worth, in lakh
  const r = rnd(room.seed + 'w' + p.id), b = p.base;
  if (b >= 200) return 300 + r * 900;
  if (b >= 150) return 200 + r * 400;
  if (b >= 100) return 120 + r * 330;
  if (b >= 75) return 75 + r * 200;
  if (b >= 40) return 40 + r * 110;
  return r > 0.96 ? 150 + (r - 0.96) * 7500 : 30 + r * 60; // rare uncapped breakout
}
const bidError = (t, p, amt) => {
  if (t.slots <= 0) return 'Squad full';
  if (p.overseas && t.osLeft <= 0) return 'No overseas slots left';
  if (t.purse - amt < (t.slots - 1) * MIN_PRICE) return 'Not enough purse to fill remaining squad slots';
  return null;
};
const strictOk = (t, p, amt) => !bidError(t, p, amt);
const botMax = (room, t, p) => Math.min(worth(room, p) * (0.55 + rnd(room.seed + p.id + t.id) * 0.8), t.purse - (t.slots - 1) * MIN_PRICE);

function botBids(room, now) {
  const c = room.current;
  if (now < c.openAt) return;
  const amt = nextAmount(c);
  const cands = Object.values(room.teams).filter(t => !t.owner && t.id !== c.bidder && strictOk(t, c.player, amt) && amt <= botMax(room, t, c.player));
  if (cands.length && Math.random() < 0.45) placeBid(room, cands[Math.floor(Math.random() * cands.length)].id);
}

// ---------- auction engine ----------
function placeBid(room, teamId) {
  const c = room.current, t = room.teams[teamId], now = Date.now();
  if (room.status !== 'live' || room.phase !== 'lot' || !c || !t || c.bidder === teamId) return 'Cannot bid now';
  if (now >= c.endsAt) return 'Bidding has closed';
  if (now < c.openAt) return 'Bidding opens shortly';
  const amt = nextAmount(c);
  const error = bidError(t, c.player, amt);
  if (error) return error;
  c.bid = amt; c.bidder = teamId;
  c.endsAt = now + BID_RESET_SECS * 1000;
  c.openAt = now + 1200;
  emitState(room);
  return null;
}

function nextLot(room) {
  const unsoldNow = room.unsold;
  if (room.cursor >= room.queue.length) {
    if (!room.accel && unsoldNow.length && Object.values(room.teams).some(t => t.slots > 0)) {
      room.accel = true; room.queue.push(...shuffle([...unsoldNow])); room.unsold = [];
      room.log.push({ t: Date.now(), text: '⚡ Accelerated round: unsold players are back in!' });
    } else return finish(room);
  }
  if (Object.values(room.teams).every(t => t.slots <= 0)) return finish(room);
  const p = byId.get(room.queue[room.cursor++]);
  room.current = { player: p, bid: null, bidder: null, endsAt: Date.now() + LOT_SECS * 1000, openAt: Date.now() + 1500, lotNo: room.cursor };
  room.phase = 'lot';
  emitState(room);
}

function closeLot(room) {
  const c = room.current, p = c.player;
  if (c.bidder) {
    const t = room.teams[c.bidder];
    t.purse -= c.bid; t.slots -= 1; if (p.overseas) t.osLeft -= 1;
    t.bought.push({
      id: p.id, name: p.name, price: c.bid, role: p.role, country: p.country,
      overseas: p.overseas, capped: p.capped, setCode: p.setCode, base: p.base,
    });
    room.sales.push({ lotNo: c.lotNo, playerId: p.id, teamId: c.bidder, price: c.bid });
    room.lastResult = { sold: true, player: p, teamId: c.bidder, price: c.bid };
    room.log.push({ t: Date.now(), text: `SOLD: ${p.name} → ${c.bidder} for ${c.bid} L`, sold: true });
    if (sb) trackWrite(room, sb.from('sales').insert({ room_code: room.code, lot_no: c.lotNo, player_id: p.id, player_name: p.name, team_id: c.bidder, price_lakh: c.bid }), 'sale persist');
  } else {
    room.unsold.push(p.id);
    room.lastResult = { sold: false, player: p };
    room.log.push({ t: Date.now(), text: `UNSOLD: ${p.name}` });
  }
  room.log = room.log.slice(-60);
  room.phase = 'break'; room.breakUntil = Date.now() + BREAK_MS;
  persist(room); emitState(room);
}

function passLot(room, passSet = false, allowBotBid = false) {
  const c = room.current;
  if (room.status !== 'live' || room.phase !== 'lot' || !c) return 'No active player to pass';
  if (c.bidder && !(allowBotBid && !room.teams[c.bidder]?.owner)) return 'Cannot pass after bidding has started';

  const passedIds = [c.player.id];
  if (passSet) {
    const remaining = room.queue.slice(room.cursor);
    const skipped = remaining.filter(id => byId.get(id)?.setNo === c.player.setNo);
    room.queue.splice(room.cursor, remaining.length, ...remaining.filter(id => !skipped.includes(id)));
    passedIds.push(...skipped);
  }
  if (!room.accel) room.unsold.push(...passedIds);

  room.lastResult = { sold: false, passed: true, player: c.player, passedCount: passedIds.length };
  room.log.push({
    t: Date.now(),
    text: passSet
      ? `PASSED SET: ${c.player.setCode} (${passedIds.length} players)`
      : `PASSED: ${c.player.name}`,
  });
  room.log = room.log.slice(-60);
  room.phase = 'break';
  room.breakUntil = Date.now() + BREAK_MS;
  persist(room);
  emitState(room);
  return null;
}

function finish(room) {
  room.status = 'done'; room.phase = 'done'; room.current = null;
  room.cleanupPending = !!sb; emitState(room);
  if (sb) {
    persist(room);
    removePersistedRoom(room).then(() => {
      room.cleanupPending = false; emitState(room);
    }).catch(error => {
      room.cleanupPending = false; room.cleanupError = true;
      console.error('room cleanup:', error.message); emitState(room);
    });
  }
}

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.status !== 'live' || room.closing) continue;
    if (room.phase === 'break') { if (now >= room.breakUntil) nextLot(room); }
    else if (room.phase === 'lot') {
      if (now >= room.current.endsAt) closeLot(room);
      else botBids(room, now);
    }
  }
}, 500);

// ---------- views & persistence ----------
function view(room) {
  const upcoming = room.queue.slice(room.cursor, room.cursor + 6).map(id => { const p = byId.get(id); return { id, name: p.name, base: p.base, role: p.role, overseas: p.overseas }; });
  return {
    code: room.code, visibility: room.visibility, status: room.status, phase: room.phase, serverNow: Date.now(), teams: room.teams,
    members: Object.values(room.members).map(m => ({ memberId: m.memberId, name: m.name, teamId: m.teamId, isHost: m.isHost })),
    activeMemberCount: connectedRoomMembers(room).size,
    current: room.current, lastResult: room.lastResult, log: room.log.slice(-25), upcoming,
    progress: { done: room.cursor, total: room.queue.length, accel: room.accel }, paused: !!room.pausedAt,
    cleanupPending: room.cleanupPending, cleanupError: room.cleanupError,
  };
}
function publicRoomList() {
  return [...rooms.values()]
    .filter(room => room.visibility === 'public' && room.status === 'lobby' && !room.closing)
    .map(room => ({
      code: room.code,
      hostName: Object.values(room.members).find(m => m.isHost)?.name || 'Host',
      memberCount: Object.keys(room.members).length,
      availableTeams: Object.values(room.teams).filter(team => !team.owner).length,
    }));
}
function emitRoomDirectory() { io.emit('rooms:list', publicRoomList()); }
const emitState = room => {
  io.to(room.code).emit('state', view(room));
};

function trackWrite(room, request, label) {
  const write = request.then(({ error }) => {
    if (error) console.error(`${label}:`, error.message);
  }).catch(error => console.error(`${label}:`, error.message));
  room.pendingWrites.push(write);
  return write;
}

function persist(room) {
  if (!sb) return;
  const state = { visibility: room.visibility, teams: room.teams, members: room.members, queue: room.queue, cursor: room.phase === 'lot' ? room.cursor - 1 : room.cursor, sales: room.sales, unsold: room.unsold, log: room.log, seed: room.seed, accel: room.accel };
  return trackWrite(room, sb.from('rooms').upsert({ code: room.code, status: room.status === 'live' ? 'paused' : room.status, state, updated_at: new Date().toISOString() }), 'persist');
}

async function removePersistedRoom(room) {
  if (!sb) return;
  await Promise.all(room.pendingWrites);
  const { error: salesError } = await sb.from('sales').delete().eq('room_code', room.code);
  if (salesError) throw salesError;
  const { error: roomError } = await sb.from('rooms').delete().eq('code', room.code);
  if (roomError) throw roomError;
}

async function rehydrate() {
  if (!sb) return;
  const { data, error } = await sb.from('rooms').select('*').neq('status', 'done').gte('updated_at', new Date(Date.now() - 48 * 3600e3).toISOString());
  if (error) return console.error('rehydrate:', error.message);
  for (const row of data || []) {
    const s = row.state; if (!s.teams) continue;
    const room = { ...newRoom(row.code), ...s, code: row.code, visibility: s.visibility === 'public' ? 'public' : 'private', status: row.status === 'lobby' ? 'lobby' : 'paused', phase: row.status === 'lobby' ? 'idle' : 'break', breakUntil: 0, pausedAt: row.status === 'lobby' ? 0 : Date.now(), current: null, lastResult: null };
    rooms.set(row.code, room);
  }
  console.log(`Restored ${rooms.size} room(s) from Supabase`);
}

// ---------- http + sockets ----------
const app = express();
app.use(cors({ origin: ORIGIN === '*' ? true : ORIGIN.split(',') }));
app.get('/api/health', (_, res) => res.json({ ok: true, rooms: rooms.size, db: !!sb }));
app.get('/api/meta', (_, res) => res.json({ teams: TEAMS.map(({ id, name, color, retained, retainedGroups, purse, slots, os }) => ({ id, name, color, retained, retainedGroups, purse, slots, os })), playerCount: PLAYERS.length }));

const playerProfileCache = new Map();

app.get('/api/players/:id/profile', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Valid player id is required' });
  const player = PLAYERS.find(item => item.id === id);
  if (!player) return res.status(404).json({ error: 'Player not found' });
  if (playerProfileCache.has(player.id)) return res.json(playerProfileCache.get(player.id));
  if (!sb) return res.status(503).json({ error: 'Player profile cache is not configured' });

  const { data, error } = await sb.from('player_profiles')
    .select('player_name, country, image_url, image_attribution, bio, wikipedia_url, batting, bowling, stats_source, cricinfo')
    .eq('player_id', player.id)
    .maybeSingle();
  if (error) {
    console.error('player profile cache:', error.message);
    return res.status(503).json({ error: 'Could not load player profile cache' });
  }
  if (!data) return res.status(404).json({ error: 'Player profile has not been seeded' });

  const profile = {
    name: data.player_name,
    country: data.country,
    image: data.image_attribution ? data.image_url : null,
    imageAttribution: data.image_attribution,
    bio: data.bio,
    profileUrl: data.wikipedia_url,
    batting: data.batting,
    bowling: data.bowling,
    statsSource: data.stats_source,
    cricinfo: data.cricinfo,
  };
  playerProfileCache.set(player.id, profile);
  res.json(profile);
});

const clientDist = fileURLToPath(new URL('../client/dist', import.meta.url));
app.use(express.static(clientDist));
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: ORIGIN === '*' ? true : ORIGIN.split(',') } });

function member(room, clientId) { return room.members[clientId]; }

function connectedRoomMembers(room) {
  const socketIds = io.sockets.adapter.rooms.get(room.code) || [];
  return new Set([...socketIds].map(socketId => {
    const roomSocket = io.sockets.sockets.get(socketId);
    return roomSocket?.data?.code === room.code ? roomSocket.data.clientId : null;
  }).filter(Boolean));
}

function isSoloHost(room, socket, m) {
  if (!room || !m?.isHost) return false;
  const clientId = socket.data?.clientId;
  const activeMembers = connectedRoomMembers(room);
  return !!clientId && activeMembers.size === 1 && activeMembers.has(clientId);
}

io.on('connection', socket => {
  socket.on('rooms:discover', cb => { if (typeof cb === 'function') cb(publicRoomList()); });

  const enter = (room, clientId, name, isHost, cb) => {
    let m = member(room, clientId);
    if (!m) m = room.members[clientId] = { memberId: rid(6), name: String(name).slice(0, 20), teamId: null, isHost };
    else m.name = String(name).slice(0, 20) || m.name;
    socket.join(room.code); socket.data = { code: room.code, clientId };
    cb?.({ code: room.code, memberId: m.memberId });
    if (room.status !== 'done') persist(room);
    emitState(room);
    if (room.status === 'lobby') emitRoomDirectory();
  };

  socket.on('room:create', ({ name, clientId, visibility }, cb) => {
    if (!name?.trim() || !clientId) return cb?.({ error: 'Enter your name' });
    let code; do code = rid(5).toUpperCase(); while (rooms.has(code));
    const room = newRoom(code, visibility === 'public' ? 'public' : 'private'); rooms.set(code, room); enter(room, clientId, name.trim(), true, cb);
  });

  socket.on('room:join', ({ code, name, clientId }, cb) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room) return cb?.({ error: 'Room not found' });
    if (room.closing) return cb?.({ error: 'Room is closing' });
    if (room.visibility === 'public' && room.status !== 'lobby' && !member(room, clientId)) return cb?.({ error: 'This public room has already started' });
    if (!member(room, clientId) && !name?.trim()) return cb?.({ error: 'Enter your name' });
    if (!member(room, clientId) && room.status === 'done') return cb?.({ error: 'Auction already finished' });
    enter(room, clientId, name?.trim() || member(room, clientId)?.name, false, cb);
  });

  socket.on('room:leave', (_, cb) => {
    const { code } = socket.data || {};
    const room = rooms.get(code);
    if (!room) {
      socket.data = {};
      return cb?.({});
    }
    socket.leave(code);
    socket.data = {};
    emitState(room);
    if (room.status === 'lobby') emitRoomDirectory();
    cb?.({});
  });

  const ctx = () => {
    const { code, clientId } = socket.data || {};
    const room = rooms.get(code);
    return room && !room.closing ? { room, m: member(room, clientId) } : {};
  };

  socket.on('team:pick', ({ teamId }, cb) => {
    const { room, m } = ctx(); if (!m) return;
    if (room.status !== 'lobby') return cb?.({ error: 'Auction already started' });
    if (teamId) {
      const t = room.teams[teamId]; if (!t) return;
      if (t.owner && t.owner !== m.memberId) return cb?.({ error: 'Team already taken' });
    }
    Object.values(room.teams).forEach(t => { if (t.owner === m.memberId) t.owner = null; });
    m.teamId = teamId || null; if (teamId) room.teams[teamId].owner = m.memberId;
    persist(room); emitState(room); emitRoomDirectory(); cb?.({});
  });

  socket.on('auction:start', (_, cb) => {
    const { room, m } = ctx(); if (!m?.isHost) return cb?.({ error: 'Only host can start' });
    if (room.status !== 'lobby') return;
    if (!Object.values(room.teams).some(t => t.owner)) return cb?.({ error: 'Pick at least one team to play (others become bots)' });
    room.status = 'live'; room.log.push({ t: Date.now(), text: '🔨 Auction started! Unclaimed teams are played by bots.' });
    nextLot(room); persist(room); emitRoomDirectory(); cb?.({});
  });

  socket.on('auction:pause', (_, cb) => {
    const { room, m } = ctx(); if (!m?.isHost || room.status !== 'live') return;
    room.status = 'paused'; room.pausedAt = Date.now(); persist(room); emitState(room); cb?.({});
  });
  socket.on('auction:resume', (_, cb) => {
    const { room, m } = ctx(); if (!m?.isHost || room.status !== 'paused') return;
    const d = Date.now() - room.pausedAt; room.pausedAt = 0; room.status = 'live';
    if (room.current && room.phase === 'lot') { room.current.endsAt += d; room.current.openAt += d; }
    else if (room.phase === 'break') room.breakUntil = Date.now() + 1500;
    emitState(room); cb?.({});
  });
  socket.on('auction:pass-player', (_, cb) => {
    const { room, m } = ctx();
    if (!m?.isHost) return cb?.({ error: 'Only the host can pass players' });
    if (!isSoloHost(room, socket, m)) return cb?.({ error: 'The host can pass players only when alone in the room' });
    cb?.({ error: passLot(room, false, true) });
  });
  socket.on('auction:pass-set', (_, cb) => {
    const { room, m } = ctx();
    if (!m?.isHost) return cb?.({ error: 'Only the host can pass a set' });
    if (!isSoloHost(room, socket, m)) return cb?.({ error: 'The host can pass a set only when alone in the room' });
    cb?.({ error: passLot(room, true, true) });
  });
  socket.on('bid', (_, cb) => {
    const { room, m } = ctx(); if (!m?.teamId) return cb?.({ error: 'Pick a team first' });
    cb?.({ error: placeBid(room, m.teamId) });
  });

  socket.on('room:close', async (_, cb) => {
    const { room, m } = ctx();
    if (!m?.isHost) return cb?.({ error: 'Only the host can close this room' });
    room.closing = true;
    try {
      await removePersistedRoom(room);
      rooms.delete(room.code);
      io.to(room.code).emit('room:closed');
      emitRoomDirectory();
      io.in(room.code).socketsLeave(room.code);
      cb?.({});
    } catch (error) {
      room.closing = false;
      room.cleanupError = true;
      console.error('room cleanup:', error.message);
      emitState(room);
      cb?.({ error: 'Could not delete the saved room data. Please try again.' });
    }
  });

  socket.on('voice:join', (_, cb) => {
    const { room, m } = ctx();
    if (!room || !m) return cb?.({ error: 'Join a room before using voice chat' });
    const peers = [...room.voiceMembers.entries()]
      .filter(([peerId]) => peerId !== socket.id)
      .map(([peerId, peer]) => ({ peerId, name: peer.name }));
    room.voiceMembers.set(socket.id, { name: m.name });
    socket.to(room.code).emit('voice:peer-joined', { peerId: socket.id, name: m.name });
    cb?.({ peers });
  });

  socket.on('voice:signal', ({ to, signal } = {}, cb) => {
    const { room, m } = ctx();
    if (!room || !m || !room.voiceMembers.has(socket.id)) return cb?.({ error: 'Join voice chat first' });
    if (!room.voiceMembers.has(to)) return cb?.({ error: 'Friend is no longer in voice chat' });
    io.to(to).emit('voice:signal', { from: socket.id, signal });
    cb?.({});
  });

  socket.on('voice:leave', (_, cb) => {
    const { room } = ctx();
    if (!room) return cb?.({});
    if (room.voiceMembers.delete(socket.id)) socket.to(room.code).emit('voice:peer-left', { peerId: socket.id });
    cb?.({});
  });

  socket.on('disconnect', () => {
    const { code } = socket.data || {};
    const room = rooms.get(code);
    if (room?.voiceMembers.delete(socket.id)) socket.to(code).emit('voice:peer-left', { peerId: socket.id });
    if (room) emitState(room);
  });
});

await rehydrate();
server.listen(PORT, () => console.log(`IPL auction server on :${PORT}`));
