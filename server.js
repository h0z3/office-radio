// office-radio — a shared office jukebox / radio station.
// People on the local network add YouTube / YouTube Music links (or search by name),
// songs play in a fair round-robin order from one computer's speakers, with jingles,
// crossfades and a broadcaster console. No npm dependencies: Node + yt-dlp + ffmpeg.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = __dirname;

// ---------------------------------------------------------------- configuration
// Order of precedence: environment variables > config.json > defaults.
let fileConfig = {};
try { fileConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8')); } catch { /* optional */ }
const cfg = (envName, key, def) => process.env[envName] ?? fileConfig[key] ?? def;

const PORT = Number(cfg('PORT', 'port', 3240));
const STATION_NAME = String(cfg('STATION_NAME', 'stationName', '')); // '' → localized default ("Office Radio")
const DEFAULT_LANG = String(cfg('RADIO_LANG', 'language', 'auto'));  // 'tr', 'en' or 'auto' (browser)
const DATA = path.resolve(ROOT, cfg('RADIO_DATA', 'dataDir', 'data'));
const JINGLES = path.resolve(ROOT, cfg('RADIO_JINGLES', 'jinglesDir', 'jingles'));
const CACHE_KEEP = Number(cfg('CACHE_KEEP', 'cacheKeep', 400)); // max cached songs on disk
// 'download': songs are downloaded and played from disk (crossfades, loudness, light show in sync).
// 'youtube':  nothing is downloaded; the player page plays the YouTube video itself (on the record sleeve).
const DEFAULT_SOURCE = String(cfg('RADIO_SOURCE', 'source', 'download')) === 'youtube' ? 'youtube' : 'download';

// Find a tool: explicit setting > ./bin/<name> > system PATH.
function findTool(envName, key, name) {
  const explicit = cfg(envName, key, '');
  if (explicit) return explicit;
  const exe = process.platform === 'win32' ? name + '.exe' : name;
  const local = path.join(ROOT, 'bin', exe);
  return fs.existsSync(local) ? local : name;
}
const YTDLP = findTool('YTDLP', 'ytdlp', 'yt-dlp');
const FFMPEG = findTool('FFMPEG', 'ffmpeg', 'ffmpeg');
// yt-dlp needs a JavaScript runtime for YouTube; the Node running this server is enough.
const JS_RUNTIME = ['--js-runtimes', 'node:' + process.execPath];

const PUBLIC = path.join(ROOT, 'public');
const CACHE = path.join(DATA, 'cache');
const RAW = path.join(DATA, 'raw');
const JCACHE = path.join(DATA, 'jingle-cache');
const ENV = path.join(DATA, 'env'); // rhythm maps for the light show
const STATE_FILE = path.join(DATA, 'state.json');
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|opus|flac|webm)$/i;

for (const d of [DATA, CACHE, RAW, JCACHE, JINGLES, ENV]) fs.mkdirSync(d, { recursive: true });

const CHILD_ENV = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };

// ---------------------------------------------------------------- server messages (TR / EN)
const MSG = {
  en: {
    badRequest: 'Invalid request.',
    needName: 'Type your name first.',
    notYouTube: 'That is not a YouTube / YouTube Music link.',
    cantRead: 'Could not read the link: {e}',
    searchEmpty: 'Type something to search for.',
    searchFailed: 'Search failed: {e}',
    tooLong: '{n} song(s) longer than {m} minutes were skipped',
    duplicate: '{n} song(s) already in the queue',
    perUserLimit: 'limit is {n} songs per person',
    notQueued: 'Not in the queue.',
    ownOnly: 'You can only remove your own songs.',
    nothingPlaying: 'Nothing is playing right now.',
    playerOnly: 'Only from the computer the radio runs on.',
    playerPage: 'The player page only opens on the computer the radio runs on.',
    notFound: 'Not found',
    defaultStation: 'Office Radio',
  },
  tr: {
    badRequest: 'Geçersiz istek.',
    needName: 'Önce adını yaz.',
    notYouTube: 'Bu bir YouTube / YouTube Music linki değil.',
    cantRead: 'Link okunamadı: {e}',
    searchEmpty: 'Aramak için bir şey yaz.',
    searchFailed: 'Arama yapılamadı: {e}',
    tooLong: '{n} şarkı {m} dakikadan uzun olduğu için eklenmedi',
    duplicate: '{n} şarkı zaten sırada',
    perUserLimit: 'kişi başı sınır {n} şarkı',
    notQueued: 'Sırada yok.',
    ownOnly: 'Yalnız kendi şarkını çıkarabilirsin.',
    nothingPlaying: 'Şu an çalan bir şey yok.',
    playerOnly: 'Yalnız radyonun çalıştığı bilgisayardan.',
    playerPage: 'Çalar sayfası yalnız radyonun çalıştığı bilgisayardan açılır.',
    notFound: 'Bulunamadı',
    defaultStation: 'Ofis Radyosu',
  },
};
function langOf(req) {
  const h = String(req.headers['x-lang'] || '').toLowerCase();
  if (MSG[h]) return h;
  if (DEFAULT_LANG !== 'auto' && MSG[DEFAULT_LANG]) return DEFAULT_LANG;
  return /^tr\b/i.test(String(req.headers['accept-language'] || '')) ? 'tr' : 'en';
}
function msg(req, key, vars = {}) {
  return MSG[langOf(req)][key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

// ---------------------------------------------------------------- state
const DEFAULT_SETTINGS = {
  jingleEvery: 4,      // a jingle every N songs (0 = off)
  skipVotes: 3,        // votes needed to skip someone else's song
  maxPerUser: 15,      // max songs waiting per person
  maxMinutes: 12,      // longer videos are not accepted as requests
  idleShuffle: true,   // with no mixes, shuffle from history when the queue is empty
  idleInterrupt: true, // a request interrupts the idle mix, which later resumes
  crossfade: 4,        // seconds of crossfade between songs
  sweepIntro: true,    // play jingles over the next song's intro
  hourlyId: true,      // play a jingle at the top of every hour
  source: DEFAULT_SOURCE, // 'download' or 'youtube' (see above)
};
const streaming = () => state.settings.source === 'youtube';
// In YouTube mode a song is playable as soon as it is queued; nothing waits for a download.
const playable = q => q.status === 'ready' || (streaming() && q.status !== 'error');

let state = {
  settings: { ...DEFAULT_SETTINGS },
  queue: [],          // waiting songs
  history: [],        // played songs, newest first
  lastPlayed: {},     // person -> last time one of their songs played (fair order)
  songsSinceJingle: 0,
  forceJingle: false,
  idleList: [],       // long mixes that loop while nobody requests anything
  lastIdleId: null,
};
try {
  const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  state = { ...state, ...saved, settings: { ...DEFAULT_SETTINGS, ...(saved.settings || {}) } };
  state.idleList = state.idleList || [];
  for (const q of [...state.queue, ...state.idleList]) if (q.status === 'downloading') q.status = 'pending';
} catch { /* first run */ }

// The track on air lives in memory only; a restart starts with the next one.
let current = null;   // { ...item, kind, votes:Set, startedAt }
let player = { pos: 0, dur: 0, paused: false, seen: 0, volume: 80 };
let skipRequested = false;

// Write via a temp file + rename so a crash never leaves half a file. On Windows the
// rename can briefly fail (EPERM/EBUSY) while antivirus or an indexer holds the file:
// retry, then fall back to a direct write. A failed save must never stop the radio.
let saveTimer = null;
function save(attempt = 0) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const json = JSON.stringify(state, null, 1);
    const tmp = STATE_FILE + '.tmp';
    try {
      fs.writeFileSync(tmp, json);
      fs.renameSync(tmp, STATE_FILE);
    } catch (e) {
      if (attempt < 5) return save(attempt + 1);
      try { fs.writeFileSync(STATE_FILE, json); fs.rmSync(tmp, { force: true }); }
      catch (e2) { console.error('[state] could not save:', e2.message); }
    }
  }, attempt ? 200 * attempt : 300);
}

// ---------------------------------------------------------------- helpers
function run(cmd, args, { timeout = 10 * 60 * 1000 } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { env: CHILD_ENV, windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', d => (out += d));
    p.stderr.on('data', d => (err += d));
    const t = setTimeout(() => p.kill(), timeout);
    p.on('error', e => { clearTimeout(t); reject(e.code === 'ENOENT' ? new Error(`${path.basename(cmd)} not found (see README → Requirements)`) : e); });
    p.on('close', code => {
      clearTimeout(t);
      if (code === 0) resolve(out);
      else reject(new Error((err.trim().split('\n').pop() || `exit code ${code}`).slice(0, 300)));
    });
  });
}

function cleanName(s) {
  return String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24);
}

// The player page and admin API answer only to the machine the radio runs on.
// Note: behind a reverse proxy every request looks local — do not proxy this server.
function isLocal(req) {
  const a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

// Accept only YouTube / YouTube Music addresses.
function parseYouTube(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^www\.|^m\./, '');
  if (!['youtube.com', 'music.youtube.com', 'youtu.be'].includes(host)) return null;
  const base = host === 'music.youtube.com' ? 'https://music.youtube.com' : 'https://www.youtube.com';
  const video = host === 'youtu.be' ? u.pathname.slice(1) : u.searchParams.get('v');
  const list = u.searchParams.get('list');
  if (video && /^[\w-]{6,20}$/.test(video)) return { kind: 'video', url: `${base}/watch?v=${video}` };
  if (list && /^[\w-]{6,80}$/.test(list)) return { kind: 'playlist', url: `${base}/playlist?list=${list}` };
  return null;
}

async function fetchInfo(parsed) {
  const args = [...JS_RUNTIME, '-J', '--flat-playlist', '--no-warnings'];
  if (parsed.kind === 'video') args.push('--no-playlist');
  args.push('--', parsed.url);
  const info = JSON.parse(await run(YTDLP, args, { timeout: 90 * 1000 }));
  const entries = info.entries ? info.entries : [info];
  return entries
    .filter(e => e && e.id && /^[\w-]{6,20}$/.test(e.id))
    .map(e => ({ vid: e.id, title: e.title || e.id, duration: e.duration || null }));
}

// Search YouTube by name. Results are short-lived, so a small in-memory cache is enough.
const searchCache = new Map();
async function search(q) {
  const key = q.toLowerCase();
  const hit = searchCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.results;
  const info = JSON.parse(await run(YTDLP, [...JS_RUNTIME, '-J', '--flat-playlist', '--no-warnings', '--', 'ytsearch8:' + q], { timeout: 60 * 1000 }));
  const results = (info.entries || [])
    .filter(e => e && e.id && /^[\w-]{6,20}$/.test(e.id))
    .map(e => ({ vid: e.id, title: e.title || e.id, duration: e.duration || null, channel: e.channel || e.uploader || '' }));
  searchCache.set(key, { at: Date.now(), results });
  if (searchCache.size > 200) searchCache.delete(searchCache.keys().next().value);
  return results;
}

// ---------------------------------------------------------------- rhythm map
// Decodes audio to 8 kHz mono and measures bass / treble / overall level 10 times a second.
// Listeners' pages use it to drive the light show in sync with the song, and the
// player uses it to skip silent intros/outros.
const envPath = key => path.join(ENV, key + '.json');
const envBusy = new Map();
function analyze(srcFile, key) {
  if (fs.existsSync(envPath(key))) return Promise.resolve();
  if (envBusy.has(key)) return envBusy.get(key);
  const p = new Promise(resolve => {
    const ff = spawn(FFMPEG, ['-v', 'error', '-i', srcFile, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { windowsHide: true });
    const N = 800, B = [], H = [], A = [];
    let lp1 = 0, lp2 = 0, cnt = 0, sb = 0, sh = 0, sa = 0, carry = null;
    ff.stdout.on('data', buf => {
      if (carry) { buf = Buffer.concat([carry, buf]); carry = null; }
      if (buf.length & 1) { carry = buf.subarray(buf.length - 1); buf = buf.subarray(0, buf.length - 1); }
      for (let i = 0; i < buf.length; i += 2) {
        const x = buf.readInt16LE(i) / 32768;
        lp1 += 0.111 * (x - lp1);   // below ~150 Hz: bass
        lp2 += 0.79 * (x - lp2);    // below ~2 kHz; the rest is treble
        const hi = x - lp2;
        sb += lp1 * lp1; sh += hi * hi; sa += x * x;
        if (++cnt === N) { B.push(Math.sqrt(sb / N)); H.push(Math.sqrt(sh / N)); A.push(Math.sqrt(sa / N)); cnt = sb = sh = sa = 0; }
      }
    });
    ff.on('close', () => {
      try {
        if (A.length) {
          const pack = arr => {
            const srt = [...arr].sort((a, b) => a - b);
            const ref = srt[Math.floor(srt.length * 0.98)] || 1;
            return Buffer.from(arr.map(v => Math.min(255, Math.round(v / ref * 230)))).toString('base64');
          };
          fs.writeFileSync(envPath(key), JSON.stringify({ fps: 10, bass: pack(B), high: pack(H), rms: pack(A) }));
        }
      } catch (e) { console.error('[rhythm]', key, e.message); }
      envBusy.delete(key); resolve();
    });
    ff.on('error', () => { envBusy.delete(key); resolve(); });
  });
  envBusy.set(key, p);
  return p;
}
// Find the silent start and end of a track from its rhythm map (to avoid dead air).
function cuePoints(key) {
  try {
    const j = JSON.parse(fs.readFileSync(envPath(key), 'utf8'));
    const r = Buffer.from(j.rms, 'base64');
    const thr = 10; // ~4 %
    let a = 0, b = r.length - 1;
    while (a < r.length && r[a] < thr) a++;
    while (b > a && r[b] < thr) b--;
    if (a >= r.length) return {};
    const cueIn = Math.max(0, a / j.fps - 0.15), cueOut = Math.min(r.length / j.fps, (b + 1) / j.fps + 0.3);
    return { cueIn: cueIn > 0.4 ? +cueIn.toFixed(2) : 0, cueOut: r.length / j.fps - cueOut > 0.8 ? +cueOut.toFixed(2) : null };
  } catch { return {}; }
}
const jingleEnvKey = file => 'j_' + file.replace(/\.m4a$/, '');

// ---------------------------------------------------------------- downloads
const cached = vid => path.join(CACHE, vid + '.m4a');
let downloading = 0;
const MAX_DL = 2;

async function download(item) {
  item.status = 'downloading';
  save();
  try {
    if (!fs.existsSync(cached(item.vid))) {
      const long = { timeout: 3 * 60 * 60 * 1000 }; // allow multi-hour mixes
      const rawPath = (await run(YTDLP, [
        ...JS_RUNTIME, '--no-playlist', '--no-warnings', '--no-progress',
        '-f', 'bestaudio[ext=m4a]/bestaudio/best',
        '-o', path.join(RAW, item.vid + '.%(ext)s'),
        '--no-simulate', '--print', 'after_move:filepath',
        '--', `https://www.youtube.com/watch?v=${item.vid}`,
      ], long)).trim().split(/\r?\n/).pop();
      // Loudness-normalize so songs and jingles play at the same level.
      const tmp = cached(item.vid) + '.part.m4a';
      await run(FFMPEG, ['-y', '-v', 'error', '-i', rawPath, '-vn',
        '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', tmp], long);
      fs.renameSync(tmp, cached(item.vid));
      fs.rmSync(rawPath, { force: true });
    }
    item.status = 'ready';
    item.file = item.vid + '.m4a';
    analyze(cached(item.vid), item.vid);
  } catch (e) {
    item.status = 'error';
    item.error = e.message;
    console.error('[download]', item.vid, e.message);
  }
  save();
}

function pumpDownloads() {
  if (streaming()) return;
  while (downloading < MAX_DL) {
    const next = fairOrder().find(q => q.status === 'pending') || state.idleList.find(q => q.status === 'pending');
    if (!next) return;
    downloading++;
    download(next).finally(() => { downloading--; pumpDownloads(); });
  }
}

function trimCache() {
  const keep = new Set([...state.queue.map(q => q.vid), ...state.idleList.map(q => q.vid), current && current.vid]);
  const files = fs.readdirSync(CACHE).filter(f => f.endsWith('.m4a') && !f.includes('.part'))
    .map(f => ({ f, t: fs.statSync(path.join(CACHE, f)).mtimeMs })).sort((a, b) => b.t - a.t);
  for (const { f } of files.slice(CACHE_KEEP)) {
    if (!keep.has(f.replace(/\.m4a$/, ''))) fs.rmSync(path.join(CACHE, f), { force: true });
  }
}

// ---------------------------------------------------------------- jingles
let jingles = [];        // { name, file }
let lastJingle = null;
let jingleBusy = false;

async function scanJingles() {
  if (jingleBusy) return;
  jingleBusy = true;
  try {
    const src = fs.readdirSync(JINGLES).filter(f => AUDIO_EXT.test(f)).sort();
    const list = [];
    for (const f of src) {
      const st = fs.statSync(path.join(JINGLES, f));
      const key = crypto.createHash('md5').update(f + st.size + st.mtimeMs).digest('hex').slice(0, 12) + '.m4a';
      const out = path.join(JCACHE, key);
      if (!fs.existsSync(out)) {
        try {
          await run(FFMPEG, ['-y', '-v', 'error', '-i', path.join(JINGLES, f), '-vn',
            '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', out + '.part.m4a']);
          fs.renameSync(out + '.part.m4a', out);
        } catch (e) { console.error('[jingle]', f, e.message); continue; }
      }
      list.push({ name: f.replace(AUDIO_EXT, ''), file: key });
      analyze(out, jingleEnvKey(key));
    }
    jingles = list;
  } finally { jingleBusy = false; }
}

// ---------------------------------------------------------------- fair order
// Round-robin between people: the person whose song played longest ago goes next,
// with their oldest request. Someone adding 15 songs does not block everyone else.
function fairOrder() {
  const last = { ...state.lastPlayed };
  const byUser = new Map();
  for (const q of state.queue) {
    if (q.status === 'error') continue;
    if (!byUser.has(q.user)) byUser.set(q.user, []);
    byUser.get(q.user).push(q);
  }
  const out = [];
  let tick = Date.now();
  while (byUser.size) {
    let best = null;
    for (const [u, items] of byUser) {
      const k = [last[u] || 0, items[0].addedAt];
      if (!best || k[0] < best.k[0] || (k[0] === best.k[0] && k[1] < best.k[1])) best = { u, k };
    }
    const items = byUser.get(best.u);
    out.push(items.shift());
    last[best.u] = ++tick;
    if (!items.length) byUser.delete(best.u);
  }
  return out;
}

// Where the player gets a song: the downloaded file, or (YouTube mode) the video itself.
function media(vid) {
  return streaming() ? { yt: vid } : { src: '/media/' + vid + '.m4a' };
}

function pickNext(prevKind) {
  const s = state.settings;
  const wantJingle = jingles.length && (state.forceJingle ||
    (s.jingleEvery > 0 && state.songsSinceJingle >= s.jingleEvery && prevKind !== 'jingle'));
  if (wantJingle) {
    const pool = jingles.length > 1 ? jingles.filter(j => j.file !== lastJingle) : jingles;
    const j = pool[Math.floor(Math.random() * pool.length)];
    lastJingle = j.file;
    state.forceJingle = false;
    state.songsSinceJingle = 0;
    return { id: crypto.randomUUID(), kind: 'jingle', title: j.name, user: '', src: '/jingle/' + j.file };
  }

  // If the next person's song is still downloading, take the next ready one.
  const next = fairOrder().find(playable);
  if (next) {
    state.queue = state.queue.filter(q => q.id !== next.id);
    state.lastPlayed[next.user] = Date.now();
    state.songsSinceJingle++;
    return { ...next, kind: 'song', ...media(next.vid) };
  }

  // Queue empty: loop the idle mixes (an interrupted mix resumes first).
  const ready = state.idleList.filter(playable);
  if (ready.length) {
    let m = ready.find(x => x.resumeAt > 0);
    if (!m) {
      const i = ready.findIndex(x => x.id === state.lastIdleId);
      m = ready[(i + 1) % ready.length];
    }
    state.lastIdleId = m.id;
    state.songsSinceJingle++;
    return { id: crypto.randomUUID(), kind: 'idle', mix: true, idleId: m.id, vid: m.vid, title: m.title, duration: m.duration,
      user: '', ...media(m.vid), startAt: m.resumeAt || 0 };
  }

  // No mixes: shuffle something from history.
  if (s.idleShuffle && !state.queue.some(q => q.status !== 'error')) {
    const recent = new Set(state.history.slice(0, 15).map(h => h.vid));
    const pool = state.history.filter(h => h.vid && !recent.has(h.vid) && (streaming() || fs.existsSync(cached(h.vid))));
    const uniq = [...new Map(pool.map(h => [h.vid, h])).values()];
    if (uniq.length) {
      const h = uniq[Math.floor(Math.random() * uniq.length)];
      state.songsSinceJingle++;
      return { id: crypto.randomUUID(), kind: 'idle', vid: h.vid, title: h.title, duration: h.duration,
        user: h.user, ...media(h.vid) };
    }
  }
  return null;
}

function finishCurrent() {
  if (current && current.idleId) {
    const m = state.idleList.find(x => x.id === current.idleId);
    const dur = player.dur || current.duration || 0;
    if (m) m.resumeAt = dur && player.pos < dur - 20 && player.pos > 5 ? Math.floor(player.pos) : 0;
  } else if (current && current.kind !== 'jingle') {
    state.history.unshift({ id: current.id, vid: current.vid, title: current.title, duration: current.duration,
      user: current.user, playedAt: Date.now(), idle: current.kind === 'idle' || undefined });
    state.history = state.history.slice(0, 300);
  }
  current = null;
}

// ---------------------------------------------------------------- public state
function publicState(req) {
  const order = fairOrder();
  const s = state.settings;
  let jingleIn = null;
  if (jingles.length && s.jingleEvery > 0) jingleIn = state.forceJingle ? 0 : Math.max(0, s.jingleEvery - state.songsSinceJingle);
  return {
    now: current && {
      id: current.id, kind: current.kind, mix: !!current.mix, vid: current.vid, yt: !!current.yt, title: current.title, user: current.user,
      envKey: (current.vid && !current.yt && current.vid) || (current.kind === 'jingle' ? jingleEnvKey(current.src.split('/').pop()) : null),
      duration: player.dur || current.duration, pos: player.pos, paused: player.paused,
      votes: current.votes ? current.votes.size : 0,
      voters: current.votes ? [...current.votes] : [],
    },
    playerOnline: Date.now() - player.seen < 6000,
    upcoming: order.map(q => ({ id: q.id, vid: q.vid, title: q.title, duration: q.duration, user: q.user, status: playable(q) ? 'ready' : q.status })),
    failed: state.queue.filter(q => q.status === 'error').map(q => ({ id: q.id, title: q.title, user: q.user, error: q.error })),
    station: {
      name: STATION_NAME || msg(req, 'defaultStation'),
      host: os.hostname(),
      addr: (lanLinks()[0] || '').replace(/^http:\/\/|\/$/g, '') || 'localhost:' + PORT,
      lang: DEFAULT_LANG,
    },
    history: state.history.slice(0, 20),
    idleList: state.idleList.map(m => ({ id: m.id, vid: m.vid, title: m.title, duration: m.duration,
      status: playable(m) ? 'ready' : m.status, error: m.error, resumeAt: m.resumeAt, playing: !!(current && current.idleId === m.id) })),
    today: (() => {
      const mid = new Date(); mid.setHours(0, 0, 0, 0);
      const c = {};
      for (const h of state.history) {
        if (h.playedAt < mid.getTime()) break;
        if (!h.idle && h.user) c[h.user] = (c[h.user] || 0) + 1;
      }
      return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 6);
    })(),
    jingleIn,
    jingles: jingles.map(j => j.name),
    settings: s,
    volume: player.volume,
  };
}

// ---------------------------------------------------------------- http
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', d => { b += d; if (b.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch { reject(Object.assign(new Error('bad json'), { status: 400 })); } });
  });
}

function serveFile(req, res, file, type) {
  let st;
  try { st = fs.statSync(file); } catch { return send(res, 404, { error: 'not found' }); }
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
    if (start >= st.size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${st.size}` });
    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': st.size });
    fs.createReadStream(file).pipe(res);
  }
}

const PAGES = { '/': 'index.html', '/player': 'player.html' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };

// Add songs to the queue for one person (shared by link and search).
function enqueue(req, user, entries) {
  const s = state.settings;
  const mine = state.queue.filter(q => q.user === user && q.status !== 'error').length;
  let room = Math.max(0, s.maxPerUser - mine);
  let added = 0, tooLong = 0, dup = 0;
  const queued = new Set(state.queue.map(q => q.vid));
  for (const e of entries) {
    if (!room) break;
    if (e.duration && e.duration > s.maxMinutes * 60) { tooLong++; continue; }
    if (queued.has(e.vid)) { dup++; continue; }
    queued.add(e.vid);
    state.queue.push({ id: crypto.randomUUID(), vid: e.vid, title: e.title, duration: e.duration, user, addedAt: Date.now() + added, status: streaming() ? 'ready' : 'pending' });
    added++; room--;
  }
  save(); pumpDownloads();
  const notes = [];
  if (tooLong) notes.push(msg(req, 'tooLong', { n: tooLong, m: s.maxMinutes }));
  if (dup) notes.push(msg(req, 'duplicate', { n: dup }));
  if (added < entries.length - tooLong - dup) notes.push(msg(req, 'perUserLimit', { n: s.maxPerUser }));
  return { added, note: notes.join(', ') };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    // --- pages and static files
    if (req.method === 'GET' && PAGES[p]) {
      if (p === '/player' && !isLocal(req)) return send(res, 403, msg(req, 'playerPage'), 'text/plain; charset=utf-8');
      return serveFile(req, res, path.join(PUBLIC, PAGES[p]), TYPES['.html']);
    }
    if (req.method === 'GET' && /^\/static\/[\w.-]+$/.test(p)) {
      const f = path.join(PUBLIC, p.slice(8));
      return serveFile(req, res, f, TYPES[path.extname(f)] || 'application/octet-stream');
    }
    if (req.method === 'GET' && /^\/media\/[\w-]+\.m4a$/.test(p)) return serveFile(req, res, path.join(CACHE, p.slice(7)), 'audio/mp4');
    if (req.method === 'GET' && /^\/jingle\/[\w]+\.m4a$/.test(p)) return serveFile(req, res, path.join(JCACHE, p.slice(8)), 'audio/mp4');

    if (req.method === 'GET' && /^\/api\/env\/[\w-]+$/.test(p)) {
      const key = p.slice(9);
      if (!fs.existsSync(envPath(key))) {
        const src = key.startsWith('j_') ? path.join(JCACHE, key.slice(2) + '.m4a') : cached(key);
        if (!fs.existsSync(src)) return send(res, 404, { error: 'not found' });
        await analyze(src, key);
      }
      if (!fs.existsSync(envPath(key))) return send(res, 404, { error: 'not found' });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' });
      return fs.createReadStream(envPath(key)).pipe(res);
    }

    // --- public API (anyone on the network)
    if (req.method === 'GET' && p === '/api/state') {
      const extra = isLocal(req) ? { isPlayerHost: true, links: lanLinks(),
        jingleFiles: jingles.map(j => ({ name: j.name, src: '/jingle/' + j.file })) } : {};
      return send(res, 200, { ...publicState(req), ...extra });
    }

    if (req.method === 'POST' && p === '/api/search') {
      const b = await readBody(req);
      const q = String(b.q || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
      if (!q) return send(res, 400, { error: msg(req, 'searchEmpty') });
      try { return send(res, 200, { results: await search(q) }); }
      catch (e) { return send(res, 502, { error: msg(req, 'searchFailed', { e: e.message }) }); }
    }

    if (req.method === 'POST' && p === '/api/add') {
      const b = await readBody(req);
      const user = cleanName(b.user);
      if (!user) return send(res, 400, { error: msg(req, 'needName') });
      // Picked from search results: details are already known, no need to ask YouTube again.
      if (b.vid && /^[\w-]{6,20}$/.test(b.vid)) {
        const dur = Number(b.duration);
        return send(res, 200, enqueue(req, user, [{ vid: b.vid, title: String(b.title || b.vid).slice(0, 200),
          duration: Number.isFinite(dur) && dur > 0 ? dur : null }]));
      }
      const parsed = parseYouTube(b.url);
      if (!parsed) return send(res, 400, { error: msg(req, 'notYouTube') });
      let entries;
      try { entries = await fetchInfo(parsed); }
      catch (e) { return send(res, 400, { error: msg(req, 'cantRead', { e: e.message }) }); }
      return send(res, 200, enqueue(req, user, entries));
    }

    if (req.method === 'POST' && p === '/api/remove') {
      const b = await readBody(req);
      const item = state.queue.find(q => q.id === b.id);
      if (!item) return send(res, 404, { error: msg(req, 'notQueued') });
      if (item.user !== cleanName(b.user) && !isLocal(req)) return send(res, 403, { error: msg(req, 'ownOnly') });
      state.queue = state.queue.filter(q => q.id !== b.id);
      save();
      return send(res, 200, { ok: true });
    }

    if (req.method === 'POST' && p === '/api/vote-skip') {
      const b = await readBody(req);
      const user = cleanName(b.user);
      if (!current || !user) return send(res, 400, { error: msg(req, 'nothingPlaying') });
      current.votes = current.votes || new Set();
      current.votes.add(user);
      if (current.votes.size >= state.settings.skipVotes || user === current.user) skipRequested = true;
      return send(res, 200, { ok: true, skipped: skipRequested });
    }

    // --- player computer only
    if (p.startsWith('/api/player/') || p === '/api/settings') {
      if (!isLocal(req)) return send(res, 403, { error: msg(req, 'playerOnly') });
      const b = req.method === 'POST' ? await readBody(req) : {};

      if (p === '/api/player/next') {
        const prevKind = current && current.kind;
        finishCurrent();
        skipRequested = false;
        const n = pickNext(prevKind);
        if (n) { current = { ...n, votes: new Set(), startedAt: Date.now() }; player.pos = n.startAt || 0; player.dur = n.duration || 0; }
        // Older downloads may lack a rhythm map: wait briefly so silent edges can be skipped.
        if (current && current.vid && !current.yt && !fs.existsSync(envPath(current.vid)) && fs.existsSync(cached(current.vid))) {
          await Promise.race([analyze(cached(current.vid), current.vid), new Promise(r => setTimeout(r, 3000))]);
        }
        save(); pumpDownloads(); trimCache();
        return send(res, 200, { track: current && { id: current.id, title: current.title, user: current.user, kind: current.kind, src: current.src, yt: current.yt, startAt: current.startAt || 0,
          // A downloaded file's silent edges do not match the YouTube video, so YouTube mode skips them.
          ...(current.yt ? {} : current.vid ? cuePoints(current.vid) : current.kind === 'jingle' ? cuePoints(jingleEnvKey(current.src.split('/').pop())) : {}) } });
      }
      if (p === '/api/player/progress') {
        player = { ...player, pos: Number(b.pos) || 0, dur: Number(b.dur) || player.dur, paused: !!b.paused,
          volume: Number.isFinite(+b.volume) ? +b.volume : player.volume, seen: Date.now() };
        if (current && current.kind === 'idle' && state.settings.idleInterrupt && current.id === b.id &&
            fairOrder().some(playable)) skipRequested = true;
        const skip = skipRequested && current && current.id === b.id;
        return send(res, 200, { skip, current: current && current.id });
      }
      if (p === '/api/player/idle-add') {
        const parsed = parseYouTube(b.url);
        if (!parsed) return send(res, 400, { error: msg(req, 'notYouTube') });
        let entries;
        try { entries = await fetchInfo(parsed); } catch (e) { return send(res, 400, { error: msg(req, 'cantRead', { e: e.message }) }); }
        const have = new Set(state.idleList.map(m => m.vid));
        let added = 0;
        for (const e of entries.slice(0, 50)) {
          if (have.has(e.vid) || (e.duration && e.duration > 6 * 3600)) continue;
          have.add(e.vid);
          state.idleList.push({ id: crypto.randomUUID(), ...e, status: streaming() ? 'ready' : 'pending', resumeAt: 0 });
          added++;
        }
        save(); pumpDownloads();
        return send(res, 200, { added });
      }
      if (p === '/api/player/idle-remove') {
        state.idleList = state.idleList.filter(m => m.id !== b.id);
        save(); return send(res, 200, { ok: true });
      }
      if (p === '/api/player/idle-retry') {
        for (const m of state.idleList) if (m.status === 'error') { m.status = 'pending'; delete m.error; }
        save(); pumpDownloads(); return send(res, 200, { ok: true });
      }
      if (p === '/api/player/skip') { skipRequested = true; return send(res, 200, { ok: true }); }
      if (p === '/api/player/jingle-now') { state.forceJingle = true; save(); return send(res, 200, { ok: true }); }
      if (p === '/api/player/rescan') { await scanJingles(); return send(res, 200, { jingles: jingles.map(j => j.name) }); }
      if (p === '/api/player/clear-failed') { state.queue = state.queue.filter(q => q.status !== 'error'); save(); return send(res, 200, { ok: true }); }
      if (p === '/api/player/retry') {
        for (const q of state.queue) if (q.status === 'error') { q.status = 'pending'; delete q.error; }
        save(); pumpDownloads(); return send(res, 200, { ok: true });
      }
      if (p === '/api/player/update-ytdlp') {
        try { return send(res, 200, { out: (await run(YTDLP, ['-U'], { timeout: 120000 })).trim() }); }
        catch (e) { return send(res, 500, { error: e.message }); }
      }
      if (p === '/api/settings' && req.method === 'POST') {
        const s = state.settings;
        const num = (k, lo, hi) => { if (b[k] !== undefined && Number.isFinite(+b[k])) s[k] = Math.min(hi, Math.max(lo, Math.round(+b[k]))); };
        num('crossfade', 0, 10); num('jingleEvery', 0, 50); num('skipVotes', 1, 50); num('maxPerUser', 1, 200); num('maxMinutes', 1, 180);
        for (const k of ['sweepIntro', 'hourlyId', 'idleShuffle', 'idleInterrupt']) if (b[k] !== undefined) s[k] = !!b[k];
        if (b.source === 'youtube' || b.source === 'download') {
          s.source = b.source;
          // Back to downloads: fetch whatever is queued that was never downloaded.
          if (!streaming()) for (const q of [...state.queue, ...state.idleList]) if (q.status === 'ready' && !fs.existsSync(cached(q.vid))) q.status = 'pending';
        }
        save(); pumpDownloads();
        return send(res, 200, { settings: s });
      }
    }
    send(res, 404, { error: msg(req, 'notFound') });
  } catch (e) {
    if (e.status === 400) return send(res, 400, { error: msg(req, 'badRequest') });
    console.error(e);
    send(res, 500, { error: e.message });
  }
});

function lanLinks() {
  return Object.values(os.networkInterfaces()).flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
    .map(i => `http://${i.address}:${PORT}/`);
}

if (require.main === module) {
  // A radio should stay on air: log unexpected errors instead of exiting.
  process.on('uncaughtException', e => console.error('[error]', e));
  process.on('unhandledRejection', e => console.error('[error]', e));
  scanJingles().then(() => { setInterval(scanJingles, 30000); });
  pumpDownloads();
  // Prepare rhythm maps for already-downloaded tracks in the background.
  (async () => {
    for (const q of [...state.queue, ...state.idleList]) {
      if (q.status === 'ready' && q.vid && fs.existsSync(cached(q.vid))) await analyze(cached(q.vid), q.vid);
    }
  })();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`office-radio is on air.`);
    console.log(`  Player (this computer):  http://localhost:${PORT}/player`);
    for (const l of lanLinks()) console.log(`  Share with the office:   ${l}`);
    console.log(`  Tools: yt-dlp=${YTDLP}  ffmpeg=${FFMPEG}`);
  });
}

module.exports = { parseYouTube, fairOrder, cuePoints, _state: () => state };
