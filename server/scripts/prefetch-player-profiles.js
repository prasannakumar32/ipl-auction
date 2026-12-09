import 'dotenv/config';
import { inflateRawSync } from 'node:zlib';
import { createClient } from '@supabase/supabase-js';
import { PLAYERS } from '../data/players.js';

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_KEY are required');
}

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
const CRICSHEET_IPL_URL = 'https://cricsheet.org/downloads/ipl_male_json.zip';
const CRICSHEET_T20I_URL = 'https://cricsheet.org/downloads/t20s_male_json.zip';
const WIKIPEDIA_API = 'https://en.wikipedia.org/w/api.php';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const WIKIPEDIA_HEADERS = {
  'User-Agent': 'IPL-Auction-Mock/1.0 (https://github.com/prasannakumar32/ipl-auction)',
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const normalizeName = name => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const playerByName = new Map(PLAYERS.map(player => [normalizeName(player.name), player.id]));
const playerBySurnameInitial = new Map();
const ambiguousSurnameInitials = new Set();
const surnameInitialMatches = new Set();

function surnameInitialKey(name) {
  const parts = String(name).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) || [];
  if (parts.length < 2) return null;
  return `${parts[0][0]}${parts[parts.length - 1]}`;
}

for (const player of PLAYERS) {
  const key = surnameInitialKey(player.name);
  if (!key || ambiguousSurnameInitials.has(key)) continue;
  if (playerBySurnameInitial.has(key)) {
    playerBySurnameInitial.delete(key);
    ambiguousSurnameInitials.add(key);
  } else {
    playerBySurnameInitial.set(key, player.id);
  }
}

const WIKIPEDIA_COUNTRY_SUFFIX = {
  Australia: 'Australian',
  'New Zealand': 'New Zealand',
  'South Africa': 'South African',
  'Sri Lanka': 'Sri Lankan',
  'West Indies': 'West Indian',
  England: 'English',
  Afghanistan: 'Afghan',
  Zimbabwe: 'Zimbabwean',
  USA: 'American',
  India: 'Indian',
};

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

function createStatsById() {
  return new Map(PLAYERS.map(player => [player.id, createStats()]));
}

const statsById = createStatsById();
let t20iStatsById = createStatsById();
const nonBowlerDismissals = new Set(['run out', 'retired hurt', 'retired out', 'obstructing the field']);

function playerId(name) {
  if (typeof name !== 'string') return undefined;
  const exactId = playerByName.get(normalizeName(name));
  if (exactId !== undefined) return exactId;

  const key = surnameInitialKey(name);
  if (!key || ambiguousSurnameInitials.has(key)) return undefined;
  const matchedId = playerBySurnameInitial.get(key);
  if (matchedId !== undefined) surnameInitialMatches.add(name);
  return matchedId;
}

function collectMatch(match, filename, targetStatsById) {
  if (!match.info || !Array.isArray(match.innings)) return;
  for (const names of Object.values(match.info.players || {})) {
    for (const name of names) {
      const id = playerId(name);
      if (id) targetStatsById.get(id).matches.add(filename);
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
      const stats = targetStatsById.get(id).batting;
      stats.innings++;
      stats.runs += inningsStats.runs;
      stats.balls += inningsStats.balls;
      stats.dismissals += inningsStats.dismissals;
      stats.highest = Math.max(stats.highest, inningsStats.runs);
      if (inningsStats.runs >= 100) stats.hundreds++;
      else if (inningsStats.runs >= 50) stats.fifties++;
    }
    for (const [id, inningsStats] of bowling) {
      const stats = targetStatsById.get(id).bowling;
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

function hasProfileStats(stats) {
  return Boolean(stats?.batting || stats?.bowling);
}

async function loadCricsheetStats(url, format, targetStatsById) {
  console.log(`Downloading Cricsheet ${format} JSON archive…`);
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`Cricsheet ${format} download failed: HTTP ${response.status}`);
  const zip = Buffer.from(await response.arrayBuffer());
  let matchCount = 0;
  for (const [filename, contents] of readZipEntries(zip)) {
    collectMatch(JSON.parse(contents.toString('utf8')), filename, targetStatsById);
    matchCount++;
  }
  if (!matchCount) throw new Error(`Cricsheet ${format} archive did not contain JSON match files`);
  console.log(`Processed ${matchCount} Cricsheet ${format} matches`);
}

function getWikipediaCandidates() {
  const candidatesByTitle = new Map();
  for (const player of PLAYERS) {
    const suffix = WIKIPEDIA_COUNTRY_SUFFIX[player.country];
    const titles = [
      player.name,
      `${player.name} (cricketer)`,
      ...(suffix ? [`${player.name} (${suffix} cricketer)`] : []),
    ];
    for (const title of titles) {
      const key = normalizeName(title);
      if (!candidatesByTitle.has(key)) candidatesByTitle.set(key, { title, playerIds: new Set() });
      candidatesByTitle.get(key).playerIds.add(player.id);
    }
  }
  return [...candidatesByTitle.values()];
}

async function fetchMediaWikiApi(apiUrl, params, source) {
  const url = `${apiUrl}?${params}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        headers: WIKIPEDIA_HEADERS,
        signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      if (attempt === 4) throw error;
      await sleep(1000 * (2 ** attempt));
      continue;
    }

    if (response.ok) {
      const result = await response.json();
      if (!result.error) return result;
      if (!['maxlag', 'ratelimited'].includes(result.error.code)) {
        throw new Error(`${source} API error: ${result.error.info || result.error.code}`);
      }
      if (attempt === 4) throw new Error(`${source} API error after retries: ${result.error.info || result.error.code}`);
      const lag = Number(result.error.lag);
      const delay = Number.isFinite(lag) && lag > 0 ? Math.ceil(lag * 1000) : 1000 * (2 ** attempt);
      console.warn(`${source} delayed the import; retrying in ${Math.ceil(delay / 1000)}s`);
      await sleep(delay);
      continue;
    }
    if (response.status !== 429 && response.status < 500) {
      throw new Error(`${source} returned HTTP ${response.status}`);
    }
    if (attempt === 4) throw new Error(`${source} returned HTTP ${response.status} after retries`);

    const retryAfter = response.headers.get('retry-after');
    const retrySeconds = Number(retryAfter);
    const retryDate = retryAfter ? Date.parse(retryAfter) : NaN;
    const delay = Number.isFinite(retrySeconds) && retrySeconds > 0
      ? retrySeconds * 1000
      : Number.isFinite(retryDate)
        ? Math.max(1000, retryDate - Date.now())
        : 1000 * (2 ** attempt);
    console.warn(`${source} throttled the import; retrying in ${Math.ceil(delay / 1000)}s`);
    await sleep(delay);
  }
  throw new Error(`${source} request retry limit exceeded`);
}

async function fetchWikipediaBatch(titles) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    redirects: '1',
    maxlag: '15',
    prop: 'extracts|pageprops|pageimages',
    exintro: '1',
    explaintext: '1',
    piprop: 'name',
    titles: titles.join('|'),
  });
  return fetchMediaWikiApi(WIKIPEDIA_API, params, 'Wikipedia');
}

async function loadWikipediaProfiles() {
  const candidates = getWikipediaCandidates();
  const profiles = new Map();
  const batchSize = 50;

  for (let offset = 0; offset < candidates.length; offset += batchSize) {
    const batch = candidates.slice(offset, offset + batchSize);
    const idsByTitle = new Map(batch.map(candidate => [normalizeName(candidate.title), new Set(candidate.playerIds)]));
    const result = await fetchWikipediaBatch(batch.map(candidate => candidate.title));
    for (const redirect of result.query?.redirects || []) {
      const sourceIds = idsByTitle.get(normalizeName(redirect.from));
      if (!sourceIds) continue;
      const targetKey = normalizeName(redirect.to);
      if (!idsByTitle.has(targetKey)) idsByTitle.set(targetKey, new Set());
      for (const id of sourceIds) idsByTitle.get(targetKey).add(id);
    }

    for (const page of result.query?.pages || []) {
      if (!page.pageid || page.pageprops?.disambiguation !== undefined) continue;
      const bio = String(page.extract || '').trim();
      if (!bio || !/\bcricket(?:er)?\b/i.test(bio)) continue;
      const playerIds = idsByTitle.get(normalizeName(page.title));
      if (!playerIds) continue;

      const profile = {
        wikidataId: page.pageprops?.wikibase_item || null,
        wikipediaImage: page.pageimage || null,
        bio,
        wikipediaUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
      };
      for (const id of playerIds) {
        if (!profiles.has(id)) profiles.set(id, profile);
      }
    }
    await sleep(250);
  }

  const noArticleCount = PLAYERS.length - profiles.size;
  console.log(`Resolved Wikipedia profiles for ${profiles.size}/${PLAYERS.length} players; ${noArticleCount} have no matching article.`);
  return profiles;
}

function wikidataImage(entity) {
  const claims = entity.claims?.P18 || [];
  const claim = claims.find(item => item.rank === 'preferred' && item.mainsnak?.datavalue?.value)
    || claims.find(item => item.rank !== 'deprecated' && item.mainsnak?.datavalue?.value);
  const filename = claim?.mainsnak?.datavalue?.value;
  return typeof filename === 'string' ? filename : null;
}

function cleanCommonsText(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function commonsFileKey(filename) {
  return String(filename || '').replace(/^File:/i, '').replace(/_/g, ' ').toLowerCase().trim();
}

function commonsMetadataUrl(value) {
  const raw = String(value || '');
  const href = raw.match(/href=["']([^"']+)["']/i)?.[1];
  const url = href || cleanCommonsText(raw);
  return /^https?:\/\//i.test(url) ? url : null;
}

async function loadWikidataFallback(wikipediaProfiles) {
  const found = new Map();
  for (const player of PLAYERS) {
    if (wikipediaProfiles.has(player.id)) continue;
    const params = new URLSearchParams({
      action: 'wbsearchentities',
      format: 'json',
      language: 'en',
      type: 'item',
      limit: '5',
      maxlag: '15',
      search: player.name,
    });
    let result;
    try {
      result = await fetchMediaWikiApi(WIKIDATA_API, params, 'Wikidata');
    } catch (error) {
      console.warn(`Wikidata search skipped for ${player.name}: ${error.message}`);
      await sleep(250);
      continue;
    }
    const hit = (result.search || []).find(item =>
      /cricket/i.test(item.description || '') &&
      normalizeName(item.label || '') === normalizeName(player.name)
    );
    if (hit) found.set(player.id, hit.id);
    await sleep(250);
  }
  console.log(`Wikidata search matched ${found.size} more players without a Wikipedia article.`);
  return found;
}

async function loadWikimediaPhotos(wikipediaProfiles, extraIds = new Map()) {
  const wikidataIds = [...new Set([
    ...[...wikipediaProfiles.values()].map(profile => profile.wikidataId).filter(Boolean),
    ...extraIds.values(),
  ])];
  const filesByWikidataId = new Map();

  for (let offset = 0; offset < wikidataIds.length; offset += 50) {
    const batch = wikidataIds.slice(offset, offset + 50);
    const params = new URLSearchParams({
      action: 'wbgetentities',
      format: 'json',
      maxlag: '15',
      ids: batch.join('|'),
      props: 'claims',
    });
    const result = await fetchMediaWikiApi(WIKIDATA_API, params, 'Wikidata');
    for (const [id, entity] of Object.entries(result.entities || {})) {
      const filename = wikidataImage(entity);
      if (filename) filesByWikidataId.set(id, filename);
    }
    await sleep(250);
  }

  const filesByPlayerId = new Map();
  const wikipediaImagesByPlayerId = new Map();
  for (const [playerId, profile] of wikipediaProfiles) {
    const filename = filesByWikidataId.get(profile.wikidataId);
    if (filename) filesByPlayerId.set(playerId, filename);
    if (profile.wikipediaImage) wikipediaImagesByPlayerId.set(playerId, profile.wikipediaImage);
  }
  for (const [playerId, wikidataId] of extraIds) {
    const filename = filesByWikidataId.get(wikidataId);
    if (filename && !filesByPlayerId.has(playerId)) filesByPlayerId.set(playerId, filename);
  }
  const filenames = [...new Set([...filesByPlayerId.values(), ...wikipediaImagesByPlayerId.values()])];
  const photosByFile = new Map();

  for (let offset = 0; offset < filenames.length; offset += 50) {
    const batch = filenames.slice(offset, offset + 50);
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: '2',
      maxlag: '15',
      prop: 'imageinfo',
      iiprop: 'url|extmetadata',
      iiurlwidth: '330',
      titles: batch.map(filename => `File:${filename}`).join('|'),
    });
    const result = await fetchMediaWikiApi(COMMONS_API, params, 'Wikimedia Commons');
    for (const page of result.query?.pages || []) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const metadata = info.extmetadata || {};
      const license = cleanCommonsText(metadata.LicenseShortName?.value || metadata.UsageTerms?.value);
      const imageUrl = info.thumburl || info.url;
      if (!license || !/^https:\/\//i.test(imageUrl || '')) {
        console.warn(`Skipping Commons image without an HTTPS URL and license: ${page.title}`);
        continue;
      }

      const photographer = cleanCommonsText(metadata.Artist?.value || metadata.Credit?.value) || 'Unknown author';
      photosByFile.set(commonsFileKey(page.title), {
        imageUrl,
        attribution: {
          photographer,
          license,
          licenseUrl: commonsMetadataUrl(metadata.LicenseUrl?.value),
          sourceUrl: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
        },
      });
    }
    await sleep(250);
  }

  const photos = new Map();
  for (const [playerId, filename] of filesByPlayerId) {
    const photo = photosByFile.get(commonsFileKey(filename));
    if (photo) photos.set(playerId, photo);
  }
  for (const [playerId, filename] of wikipediaImagesByPlayerId) {
    if (photos.has(playerId)) continue;
    const photo = photosByFile.get(commonsFileKey(filename));
    if (photo) photos.set(playerId, photo);
  }
  console.log(`Resolved Wikimedia Commons portraits for ${photos.size}/${PLAYERS.length} players.`);
  return photos;
}

await loadCricsheetStats(CRICSHEET_IPL_URL, 'IPL', statsById);
try {
  await loadCricsheetStats(CRICSHEET_T20I_URL, 'T20I', t20iStatsById);
} catch (error) {
  t20iStatsById = createStatsById();
  console.warn(`Could not load Cricsheet T20I fallback; continuing with IPL stats: ${error.message}`);
}
console.log(`Matched ${surnameInitialMatches.size} Cricsheet name variants by surname and first initial.`);
const wikipediaProfiles = await loadWikipediaProfiles();
const extraIds = await loadWikidataFallback(wikipediaProfiles);
let commonsPhotos = new Map();
try {
  commonsPhotos = await loadWikimediaPhotos(wikipediaProfiles, extraIds);
} catch (error) {
  console.warn(`Could not refresh Wikimedia Commons photos; preserving cached photos: ${error.message}`);
}
const { data: existingProfiles, error: existingProfilesError } = await sb.from('player_profiles')
  .select('player_id, image_url, image_attribution, bio, wikipedia_url, batting, bowling, stats_source, cricinfo')
  .in('player_id', PLAYERS.map(player => player.id));
if (existingProfilesError) throw existingProfilesError;
const cachedProfiles = new Map((existingProfiles || []).map(profile => [profile.player_id, profile]));

const rows = PLAYERS.map(player => {
  const wiki = wikipediaProfiles.get(player.id);
  const photo = commonsPhotos.get(player.id);
  const cached = cachedProfiles.get(player.id);
  const iplStats = toProfileStats(statsById.get(player.id));
  const t20iStats = toProfileStats(t20iStatsById.get(player.id));
  const cachedHasStats = hasProfileStats(cached);
  let profileStats = { batting: null, bowling: null };
  let statsSource = 'Unavailable';

  const cachedIplStats = cached?.stats_source === 'Cricsheet IPL'
    || cached?.stats_source === 'Cricsheet IPL + T20I';
  const cachedT20iStats = cached?.stats_source === 'Cricsheet T20I'
    || cached?.stats_source === 'Cricsheet IPL + T20I';
  profileStats.batting = iplStats.batting
    ?? t20iStats.batting
    ?? (cachedIplStats || cachedT20iStats ? cached.batting : null);
  profileStats.bowling = iplStats.bowling
    ?? t20iStats.bowling
    ?? (cachedIplStats || cachedT20iStats ? cached.bowling : null);

  const hasIplStats = Boolean((profileStats.batting && iplStats.batting) || (profileStats.bowling && iplStats.bowling));
  const hasT20iStats = Boolean((profileStats.batting && t20iStats.batting) || (profileStats.bowling && t20iStats.bowling));
  if (hasIplStats && hasT20iStats) statsSource = 'Cricsheet IPL + T20I';
  else if (hasIplStats) statsSource = 'Cricsheet IPL';
  else if (hasT20iStats) statsSource = 'Cricsheet T20I';
  else if (cachedHasStats) {
    profileStats = { batting: cached.batting, bowling: cached.bowling };
    statsSource = cached.stats_source || 'Cached stats';
  }

  return {
    player_id: player.id,
    player_name: player.name,
    country: player.country,
    image_url: photo?.imageUrl || (cached?.image_attribution ? cached.image_url : null),
    image_attribution: photo?.attribution || cached?.image_attribution || null,
    bio: wiki?.bio || cached?.bio || null,
    wikipedia_url: wiki?.wikipediaUrl || cached?.wikipedia_url || null,
    batting: profileStats.batting,
    bowling: profileStats.bowling,
    cricinfo: cached?.cricinfo || null,
    stats_source: statsSource,
    bio_source: 'Wikipedia',
    source_updated_at: new Date().toISOString(),
  };
});

console.log(`Cricsheet IPL stats found for ${[...statsById.values()].filter(stats => stats.batting.innings > 0 || stats.bowling.innings > 0).length} players.`);
console.log(`Cricsheet T20I stats found for ${[...t20iStatsById.values()].filter(stats => stats.batting.innings > 0 || stats.bowling.innings > 0).length} players.`);

for (let offset = 0; offset < rows.length; offset += 100) {
  const { error } = await sb.from('player_profiles').upsert(rows.slice(offset, offset + 100), { onConflict: 'player_id' });
  if (error) throw error;
}

console.log(`Cached profiles for ${rows.length} players.`);
