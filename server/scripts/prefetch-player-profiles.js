import 'dotenv/config';
import { inflateRawSync } from 'node:zlib';
import { createClient } from '@supabase/supabase-js';
import { PLAYERS } from '../data/players.js';

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_KEY are required');
}

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
const CRICSHEET_URL = 'https://cricsheet.org/downloads/ipl_male_json.zip';
const WIKIPEDIA_HEADERS = {
  'User-Agent': 'IPL-Auction-Mock/1.0 (https://github.com/prasannakumar32/ipl-auction)',
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const normalizeName = name => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const playerByName = new Map(PLAYERS.map(player => [normalizeName(player.name), player.id]));

function* readZipEntries(zip) {
  let eocd = -1;
  for (let offset = zip.length - 22; offset >= Math.max(0, zip.length - 65557); offset--) {
    if (zip.readUInt32LE(offset) === 0x06054b50) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error('Could not find the end of the Cricsheet ZIP archive');

  const entryCount = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);
  for (let index = 0; index < entryCount; index++) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) throw new Error('Invalid Cricsheet ZIP directory');
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const name = zip.toString('utf8', offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;
    if (!name.endsWith('.json')) continue;

    if (zip.readUInt32LE(localOffset) !== 0x04034b50) throw new Error(`Invalid ZIP entry: ${name}`);
    const localNameLength = zip.readUInt16LE(localOffset + 26);
    const localExtraLength = zip.readUInt16LE(localOffset + 28);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = zip.subarray(dataOffset, dataOffset + compressedSize);
    if (method === 0) yield [name, compressed];
    else if (method === 8) yield [name, inflateRawSync(compressed)];
    else throw new Error(`Unsupported ZIP compression method ${method} in ${name}`);
  }
}

function createStats() {
  return {
    matches: new Set(),
    batting: { innings: 0, runs: 0, balls: 0, dismissals: 0, highest: 0, hundreds: 0, fifties: 0 },
    bowling: { innings: 0, wickets: 0, balls: 0, runs: 0, bestWickets: 0, bestRuns: Infinity },
  };
}

const statsById = new Map(PLAYERS.map(player => [player.id, createStats()]));
const nonBowlerDismissals = new Set(['run out', 'retired hurt', 'retired out', 'obstructing the field']);

function playerId(name) {
  if (typeof name !== 'string') return undefined;
  return playerByName.get(normalizeName(name));
}

function collectMatch(match, filename) {
  if (!match.info || !Array.isArray(match.innings)) return;
  for (const names of Object.values(match.info.players || {})) {
    for (const name of names) {
      const id = playerId(name);
      if (id) statsById.get(id).matches.add(filename);
    }
  }

  for (const innings of match.innings || []) {
    const batting = new Map();
    const bowling = new Map();
    const ensureBatter = id => {
      if (!batting.has(id)) batting.set(id, { runs: 0, balls: 0, dismissals: 0 });
      return batting.get(id);
    };
    const ensureBowler = id => {
      if (!bowling.has(id)) bowling.set(id, { runs: 0, balls: 0, wickets: 0 });
      return bowling.get(id);
    };

    for (const over of innings.overs || []) {
      for (const delivery of over.deliveries || []) {
        const extras = delivery.extras || {};
        const batterId = playerId(delivery.batter);
        const bowlerId = playerId(delivery.bowler);
        const batter = batterId ? ensureBatter(batterId) : null;
        const bowler = bowlerId ? ensureBowler(bowlerId) : null;
        const isWide = Number(extras.wides || 0) > 0;
        const isNoBall = Number(extras.noballs || 0) > 0;

        if (batter) {
          batter.runs += Number(delivery.runs?.batter || 0);
          if (!isWide) batter.balls++;
        }
        if (bowler) {
          const total = Number(delivery.runs?.total || 0);
          bowler.runs += total - Number(extras.byes || 0) - Number(extras.legbyes || 0) - Number(extras.penalty || 0);
          if (!isWide && !isNoBall) bowler.balls++;
        }
        for (const wicket of delivery.wickets || []) {
          const outId = playerId(wicket.player_out);
          if (outId) ensureBatter(outId).dismissals++;
          if (bowler && !nonBowlerDismissals.has(wicket.kind)) bowler.wickets++;
        }
      }
    }

    for (const [id, inningsStats] of batting) {
      const stats = statsById.get(id).batting;
      stats.innings++;
      stats.runs += inningsStats.runs;
      stats.balls += inningsStats.balls;
      stats.dismissals += inningsStats.dismissals;
      stats.highest = Math.max(stats.highest, inningsStats.runs);
      if (inningsStats.runs >= 100) stats.hundreds++;
      else if (inningsStats.runs >= 50) stats.fifties++;
    }
    for (const [id, inningsStats] of bowling) {
      const stats = statsById.get(id).bowling;
      stats.innings++;
      stats.wickets += inningsStats.wickets;
      stats.balls += inningsStats.balls;
      stats.runs += inningsStats.runs;
      if (inningsStats.wickets > stats.bestWickets ||
          (inningsStats.wickets === stats.bestWickets && inningsStats.runs < stats.bestRuns)) {
        stats.bestWickets = inningsStats.wickets;
        stats.bestRuns = inningsStats.runs;
      }
    }
  }
}

function toProfileStats(stats) {
  const batting = stats.batting.innings ? {
    matches: stats.matches.size,
    innings: stats.batting.innings,
    runs: stats.batting.runs,
    highest: stats.batting.highest,
    average: stats.batting.dismissals ? (stats.batting.runs / stats.batting.dismissals).toFixed(2) : '-',
    strikeRate: stats.batting.balls ? (stats.batting.runs * 100 / stats.batting.balls).toFixed(2) : '-',
    hundreds: stats.batting.hundreds,
    fifties: stats.batting.fifties,
  } : null;
  const bowling = stats.bowling.innings ? {
    innings: stats.bowling.innings,
    wickets: stats.bowling.wickets,
    balls: stats.bowling.balls,
    runs: stats.bowling.runs,
    average: stats.bowling.wickets ? (stats.bowling.runs / stats.bowling.wickets).toFixed(2) : '-',
    economy: stats.bowling.balls ? (stats.bowling.runs * 6 / stats.bowling.balls).toFixed(2) : '-',
    best: stats.bowling.bestWickets ? `${stats.bowling.bestWickets}/${stats.bowling.bestRuns}` : '-',
  } : null;
  return { batting, bowling };
}

async function loadCricsheetStats() {
  console.log('Downloading Cricsheet IPL JSON archive…');
  const response = await fetch(CRICSHEET_URL, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`Cricsheet download failed: HTTP ${response.status}`);
  const zip = Buffer.from(await response.arrayBuffer());
  let matchCount = 0;
  for (const [filename, contents] of readZipEntries(zip)) {
    collectMatch(JSON.parse(contents.toString('utf8')), filename);
    matchCount++;
  }
  if (!matchCount) throw new Error('Cricsheet archive did not contain JSON match files');
  console.log(`Processed ${matchCount} Cricsheet IPL matches`);
}

async function loadWikipediaProfile(player) {
  const title = encodeURIComponent(player.name.replace(/ /g, '_'));
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${title}`;
  const response = await fetch(url, {
    headers: WIKIPEDIA_HEADERS,
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Wikipedia returned HTTP ${response.status}`);
  const page = await response.json();
  if (page.type !== 'standard') return null;
  return {
    imageUrl: page.thumbnail?.source || page.originalimage?.source || null,
    bio: page.extract || null,
    wikipediaUrl: page.content_urls?.desktop?.page || null,
  };
}

await loadCricsheetStats();

let nextPlayer = 0;
let wikipediaFailures = 0;
const wikipediaProfiles = new Map();
const worker = async () => {
  while (nextPlayer < PLAYERS.length) {
    const player = PLAYERS[nextPlayer++];
    try {
      const profile = await loadWikipediaProfile(player);
      if (profile) wikipediaProfiles.set(player.id, profile);
      else console.warn(`Wikipedia page not found for ${player.name}`);
    } catch (error) {
      wikipediaFailures++;
      console.warn(`Wikipedia profile failed for ${player.name}: ${error.message}`);
    }
    await sleep(150);
  }
};
await Promise.all(Array.from({ length: 4 }, worker));

const rows = PLAYERS.map(player => {
  const wiki = wikipediaProfiles.get(player.id);
  const profileStats = toProfileStats(statsById.get(player.id));
  return {
    player_id: player.id,
    player_name: player.name,
    country: player.country,
    image_url: wiki?.imageUrl || null,
    bio: wiki?.bio || null,
    wikipedia_url: wiki?.wikipediaUrl || null,
    batting: profileStats.batting,
    bowling: profileStats.bowling,
    stats_source: 'Cricsheet IPL',
    bio_source: 'Wikipedia',
    source_updated_at: new Date().toISOString(),
  };
});

for (let offset = 0; offset < rows.length; offset += 100) {
  const { error } = await sb.from('player_profiles').upsert(rows.slice(offset, offset + 100), { onConflict: 'player_id' });
  if (error) throw error;
}

console.log(`Cached profiles for ${rows.length} players; ${wikipediaFailures} Wikipedia requests failed.`);
