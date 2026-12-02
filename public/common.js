// Shared helpers plus the "up next" list components. Needs i18n.js loaded first.
const $ = s => document.querySelector(s);

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v);
  }
  for (const k of kids) if (k != null && k !== false) e.append(k);
  return e;
}

async function api(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lang': LANG }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || t('error', { n: r.status }));
  return j;
}
const getState = async () => (await fetch('/api/state', { headers: { 'X-Lang': LANG } })).json();

let toastTimer;
function toast(text, kind) {
  let box = $('#toast');
  if (!box) { box = el('div', { id: 'toast', class: 'toast', role: 'status' }); document.body.append(box); }
  box.textContent = text;
  box.className = 'toast show ' + (kind || '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), kind === 'err' ? 6000 : 3200);
}

const fmt = s => {
  if (!s && s !== 0) return '';
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};
const clock = ms => new Date(ms).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return t('agoNow');
  if (m < 60) return t('agoMin', { n: m });
  const h = Math.round(m / 60);
  return h < 24 ? t('agoHour', { n: h }) : t('agoDay', { n: Math.round(h / 24) });
}
const thumb = (vid, hq) => vid ? `https://i.ytimg.com/vi/${vid}/${hq ? 'hqdefault' : 'mqdefault'}.jpg` : '';

// "Artist - Title (Official Video)" → { title, artist }
function splitTitle(raw) {
  let s = String(raw || '')
    .replace(/\s*[\(\[](official|resmi|lyric|lyrics|audio|video|hd|4k|mv|klip|music video|visuali[sz]er)[^\)\]]*[\)\]]/gi, '')
    .replace(/\s*\|.*$/, '').trim();
  const m = s.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : { artist: '', title: s || raw };
}

// A stable color and initials per person
function hue(name) { let h = 0; for (const c of String(name)) h = (h * 31 + c.codePointAt(0)) % 360; return h; }
function initials(name) {
  const p = String(name || '?').trim().split(/\s+/);
  return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toLocaleUpperCase(LOCALE);
}
function avatar(name, cls) { return el('span', { class: 'av ' + (cls || ''), style: `--h:${hue(name)}`, title: name }, initials(name)); }
function whoTag(name) { return el('span', { class: 'who', style: `--h:${hue(name)}` }, name); }

// ------------------------------------------------ now playing position
// The server reports the position every 2 s; in between the bar advances on the local clock.
const live = { pos: 0, dur: 0, at: 0, paused: true, id: null };
function livePos() { return live.paused ? live.pos : Math.min(live.dur || 1e9, live.pos + (performance.now() - live.at) / 1000); }

// Station name in the top-left corner: the last word gets the accent color.
let STATION_NAME = '';
function renderBrand(S) {
  const name = (S.station && S.station.name) || t('defaultStation');
  STATION_NAME = name;
  document.title = document.body.dataset.page === 'player' ? `${name} · ${t('player')}` : name;
  for (const b of document.querySelectorAll('.brand')) {
    if (b.dataset.name === name) continue;
    b.dataset.name = name;
    const words = name.trim().split(/\s+/);
    const last = words.pop();
    b.innerHTML = '';
    b.append(words.length ? words.join(' ') + ' ' : '', el('b', {}, last));
  }
}

// Top center: the computer the radio runs on, and its address
function renderStation(S) {
  renderBrand(S);
  const b = $('#station');
  if (!b || !S.station) return;
  const sig = S.station.host + S.station.addr + LANG;
  if (b.dataset.sig === sig) return;
  b.dataset.sig = sig;
  b.innerHTML = '';
  b.append(el('span', { class: 'st-k' }, t('onAirFrom')), el('b', {}, S.station.host), el('span', { class: 'st-a' }, S.station.addr));
}

// ------------------------------------------------ up next (with estimated times)
function schedule(S) {
  const DEF = 210, JING = 12;
  let at = Date.now() + (S.now ? Math.max(0, (S.now.duration || DEF) - livePos()) * 1000 : 0);
  const out = [];
  S.upcoming.forEach((q, i) => {
    if (S.jingleIn !== null && i === S.jingleIn && !(i === 0 && S.now && S.now.kind === 'jingle')) {
      out.push({ jingle: true, at }); at += JING * 1000;
    }
    out.push({ q, at, n: i + 1 }); at += (q.duration || DEF) * 1000;
  });
  return out;
}

function songRow(q, { time, mine, actions = [], extra } = {}) {
  const st = splitTitle(q.title);
  const chips = [];
  if (q.status === 'pending' || q.status === 'downloading') chips.push(el('span', { class: 'chip dl' }, t('preparing')));
  if (q.idle) chips.push(el('span', { class: 'chip' }, t('fromArchive')));
  return el('li', { class: 'row' + (mine ? ' mine' : '') },
    time !== undefined ? el('span', { class: 'time' }, time) : null,
    el('div', { class: 'thumb' }, q.vid ? el('img', { src: thumb(q.vid), alt: '', loading: 'lazy' }) : null),
    el('div', { class: 't' },
      el('div', { class: 'a', title: q.title }, st.title),
      el('div', { class: 'b' }, q.user ? avatar(q.user) : null, st.artist ? st.artist : (q.user || ''),
        q.duration ? ' · ' + fmt(q.duration) : '', extra ? ' · ' + extra : '')),
    ...chips,
    ...actions);
}

function jingleRow(at) {
  return el('li', { class: 'jrow' }, el('span', { class: 'time' }, at ? clock(at) : ''), t('jingle'));
}

// Language switch (TR / EN) shown in the top bar
function langSwitch() {
  const b = $('#langBtn');
  if (!b) return;
  b.textContent = LANG === 'tr' ? 'EN' : 'TR';
  b.title = t('switchLang');
  b.onclick = () => setLang(LANG === 'tr' ? 'en' : 'tr');
}
