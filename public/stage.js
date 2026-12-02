// Record shelf: played songs on the left, the one on air in the middle (its vinyl
// sliding out of the sleeve), the queue on the right. Each song is a 3D sleeve with a spine.
// dock: the "now playing" bar at the bottom; backdrop: the blurred full-page background.
const stationName = () => STATION_NAME || t('defaultStation');

function createStage(root, { onSkip, onRemove, onReadd, getMe, local, dock, backdrop } = {}) {
  root.innerHTML = `
    <section class="stage">
      <div class="shelf" tabindex="0" aria-label="${t('shelfAria')}">
        <div class="disc"><div class="spin"><div class="lbl"></div></div></div>
        <div class="sleeve-video"><div class="screen"></div></div>
      </div>
      <div class="focus"></div>
    </section>`;
  const dockEl = dock || root;
  dockEl.insertAdjacentHTML('afterbegin', `
      <div class="nowbar">
        <div class="nb-cover"></div>
        <div class="nb-meta"><div class="nb-t"></div><div class="nb-a"></div></div>
        <div class="nb-prog"><span class="p"></span><div class="bar"><i></i></div><span class="d"></span></div>
        <button class="vote" hidden></button>
        <div class="offline" hidden>${t('playerOff')}</div>
      </div>`);
  const q = s => root.querySelector(s) || dockEl.querySelector(s);
  const shelf = q('.shelf'), disc = q('.disc'), video = q('.sleeve-video');
  let videoOn = false; // YouTube mode: the video plays on the sleeve that is on air
  const nodes = new Map();
  let items = [], nowIdx = 0, offset = 0, idleTimer = null, S = null, bg = null;
  if (onSkip) q('.vote').onclick = onSkip;

  // ----- browsing
  function browse(step) {
    const target = Math.max(-nowIdx, Math.min(items.length - 1 - nowIdx, offset + step));
    if (target === offset) return;
    offset = target;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { offset = 0; layout(); renderFocus(); }, 12000);
    layout(); renderFocus();
  }
  let wheelAcc = 0, wheelT = 0;
  shelf.addEventListener('wheel', e => {
    e.preventDefault();
    wheelAcc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const now = performance.now();
    if (Math.abs(wheelAcc) > 40 && now - wheelT > 90) { browse(Math.sign(wheelAcc)); wheelAcc = 0; wheelT = now; }
  }, { passive: false });
  shelf.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') browse(1);
    else if (e.key === 'ArrowLeft') browse(-1);
    else if (e.key === 'Escape' || e.key === 'Home') browse(-offset);
    else return;
    e.preventDefault();
  });
  let dragX = null;
  shelf.addEventListener('pointerdown', e => { dragX = e.clientX; });
  shelf.addEventListener('pointerup', e => {
    if (dragX !== null && Math.abs(e.clientX - dragX) > 40) browse(e.clientX < dragX ? 2 : -2);
    dragX = null;
  });

  // ----- sleeve
  function sleeve(it) {
    const st = splitTitle(it.title);
    const spineTxt = it.kind === 'jingle' ? stationName().toLocaleUpperCase(LOCALE) + ' · JINGLE' : it.kind === 'empty' ? stationName().toLocaleUpperCase(LOCALE) : `${st.title}${st.artist ? '  ·  ' + st.artist : ''}`;
    const front = el('div', { class: 'face front', 'data-loading': t('preparing') });
    if (it.vid) front.append(el('img', { src: thumb(it.vid, true), alt: '', draggable: 'false' }));
    else front.append(el('div', { class: 'blank' }, el('b', {}, it.kind === 'jingle' ? '♪' : '—'), it.kind === 'jingle' ? it.title : t('queueEmpty')));
    front.append(el('div', { class: 'sheen' }));
    const mk = side => el('div', { class: 'face ' + side, style: it.user ? `--h:${hue(it.user)}` : null }, el('span', {}, spineTxt));
    const n = el('div', { class: 'sleeve ' + it.kind, title: it.title || '' }, front, el('div', { class: 'face back' }), mk('left'), mk('right'), mk('top'), mk('bottom'));
    n.onclick = () => { const i = items.findIndex(x => x.key === it.key); if (i >= 0) browse(i - nowIdx - offset); };
    return n;
  }

  // ----- layout
  function layout() {
    const H = root.clientHeight || innerHeight * 0.6;
    const W = Math.round(Math.max(140, Math.min(340, root.clientWidth * 0.3, H * 0.64)));
    shelf.style.setProperty('--w', W + 'px');
    const c = nowIdx + offset;
    const cur = items[nowIdx];
    const discOut = offset === 0 && cur && cur.kind === 'now';
    items.forEach((it, i) => {
      const n = nodes.get(it.key);
      const d = i - c, a = Math.abs(d), sg = Math.sign(d);
      let x = 0, z = 110, r = 0;
      if (d) {
        // while the vinyl is out, the sleeves on the right make room for it
        x = sg * (W * 0.74 + (a - 1) * W * 0.22) + (discOut && d > 0 ? W * 0.42 : 0);
        z = -a * 14; r = -sg * 72;
      }
      n.style.transform = `translateX(${x}px) translateZ(${z}px) rotateY(${r}deg)`;
      n.style.zIndex = 100 - a;
      n.style.opacity = a > 8 ? 0 : Math.max(0.18, 1 - a * 0.13);
      n.style.pointerEvents = a > 8 ? 'none' : '';
      n.classList.toggle('center', d === 0);
    });
    disc.classList.toggle('out', !!discOut);
    // the video screen rides along with the on-air sleeve
    const nowNode = cur && cur.kind === 'now' ? nodes.get(cur.key) : null;
    if (nowNode) { video.style.transform = nowNode.style.transform; video.style.opacity = nowNode.style.opacity; }
    video.classList.toggle('on', !!(videoOn && nowNode));
    disc.classList.toggle('spinning', !!(discOut && S && S.now && !S.now.paused && (local || S.playerOnline)));
  }

  // ----- info under the shelf while browsing
  let focusSig = '';
  function renderFocus() {
    const f = q('.focus');
    const it = items[nowIdx + offset];
    const me = getMe ? getMe() : '';
    // Rebuild only when the focus changes, so buttons are not replaced mid-click.
    const sig = offset && it ? [it.key, it.kind, it.at ? clock(it.at) : '', me].join('|') : '';
    if (sig === focusSig) return;
    focusSig = sig;
    f.innerHTML = '';
    if (!sig) { f.classList.remove('show'); return; }
    const st = splitTitle(it.title);
    const when = it.kind === 'up' ? (it.at ? t('playsAt', { t: clock(it.at) }) : t('queued')) : it.kind === 'hist' ? t('played', { ago: ago(it.playedAt) }) : '';
    const acts = [];
    if (it.kind === 'up' && onRemove && (local || it.user === me)) acts.push(el('button', { class: 'btn', onclick: () => onRemove(it.id) }, t('removeFromQueue')));
    if (it.kind === 'hist' && onReadd && it.vid) acts.push(el('button', { class: 'btn', onclick: () => onReadd(it.vid) }, '↻ ' + t('addAgain')));
    acts.push(el('button', { class: 'btn ghost', onclick: () => browse(-offset) }, t('backToNow')));
    f.append(el('div', { class: 'ft' }, st.title), el('div', { class: 'fa' }, st.artist || ''),
      el('div', { class: 'fb' }, it.user ? avatar(it.user) : null, it.user ? whoTag(it.user) : null, when ? ' · ' + when : ''),
      el('div', { class: 'facts' }, ...acts));
    f.classList.add('show');
  }

  // ----- bottom bar
  function tick() {
    const p = livePos();
    q('.nb-prog .bar i').style.width = live.dur ? Math.min(100, (p / live.dur) * 100) + '%' : '0';
    q('.nb-prog .p').textContent = live.id ? fmt(p) : '';
    q('.nb-prog .d').textContent = live.id && live.dur ? '-' + fmt(live.dur - p) : '';
  }
  setInterval(tick, 250);

  addEventListener('resize', () => layout());
  if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(root);

  function update(state) {
    S = state;
    const n = S.now;
    const me = getMe ? getMe() : '';
    if (!local || !n || live.id !== n.id) {
      Object.assign(live, n ? { pos: n.pos, dur: n.duration || 0, at: performance.now(), paused: !!n.paused, id: n.id }
                            : { pos: 0, dur: 0, paused: true, id: null });
    }

    // build the shelf: history (oldest first) + on air + queue
    const plan = schedule(S).filter(p => p.q);
    const hist = S.history.slice(0, 9).reverse().map(h => ({ ...h, key: h.id || 'h' + h.playedAt, kind: 'hist' }));
    const cur = n ? [{ ...n, key: n.id, kind: n.kind === 'jingle' ? 'jingle' : 'now' }]
                  : [{ key: 'empty', kind: 'empty', title: '' }];
    const ups = plan.slice(0, 12).map(p => ({ ...p.q, key: p.q.id, kind: 'up', at: p.at }));
    const curKey = items[nowIdx + offset] && items[nowIdx + offset].key;
    items = [...hist, ...cur, ...ups];
    nowIdx = hist.length;
    if (offset) { // keep the focused sleeve in place while browsing
      const i = items.findIndex(x => x.key === curKey);
      offset = i >= 0 ? i - nowIdx : 0;
    }
    const keep = new Set(items.map(x => x.key));
    for (const [k, node] of nodes) if (!keep.has(k)) { node.remove(); nodes.delete(k); }
    for (const it of items) {
      let node = nodes.get(it.key);
      if (!node) {
        node = sleeve(it);
        shelf.append(node);
        nodes.set(it.key, node);
      }
      // queued → on air → played: the same sleeve slides along
      node.classList.remove('hist', 'now', 'up', 'jingle', 'empty');
      node.classList.add(it.kind);
      node.classList.toggle('mine', !!me && it.user === me && it.kind === 'up');
      node.classList.toggle('loading', it.status === 'pending' || it.status === 'downloading');
    }
    layout();
    renderFocus();

    // background + vinyl label
    const cover = n && n.vid ? thumb(n.vid, true) : null;
    if (cover !== bg) {
      bg = cover;
      if (backdrop) backdrop.style.backgroundImage = cover ? `url(${cover})` : 'none';
      q('.lbl').style.backgroundImage = cover ? `url(${cover})` : 'none';
    }

    // bottom bar
    const isJ = n && n.kind === 'jingle';
    const st = n ? splitTitle(n.title) : null;
    const nbc = q('.nb-cover');
    nbc.innerHTML = '';
    nbc.append(n && n.vid ? el('img', { src: thumb(n.vid), alt: '' }) : el('span', {}, '♪'));
    q('.nb-t').textContent = !n ? (S.upcoming.length ? t('preparingSongs') : t('silence')) : isJ ? n.title : st.title;
    const a = q('.nb-a');
    a.innerHTML = '';
    if (!n) a.append(S.upcoming.length ? '' : t('beFirst'));
    else if (isJ) a.append(t('jingle') + ' · ' + stationName());
    else if (n.mix) a.append(st.artist ? st.artist + ' · ' : '', t('idleMix'), n.paused ? ' · ' + t('paused') : '');
    else a.append(st.artist ? st.artist + ' · ' : '', n.user ? whoTag(n.user) : '', n.kind === 'idle' ? ' · ' + t('idleHistory') : n.paused ? ' · ' + t('paused') : '');
    q('.nb-prog').style.visibility = n ? '' : 'hidden';
    const v = q('.vote');
    v.hidden = !onSkip || !n || isJ;
    const vsig = v.hidden ? '' : [n.id, n.votes, n.voters.includes(me), me, S.settings.skipVotes, LANG].join('|');
    if (!v.hidden && vsig !== v.dataset.sig) {
      v.dataset.sig = vsig;
      const own = n.user === me, voted = n.voters.includes(me);
      v.disabled = voted && !own;
      v.innerHTML = '';
      if (own) v.append(t('skipMine'));
      else {
        const dots = el('span', { class: 'dots' });
        for (let i = 0; i < S.settings.skipVotes; i++) dots.append(el('i', { class: i < n.votes ? 'on' : '' }));
        v.append(voted ? t('voted') : t('voteSkip'), dots);
        v.title = t('voteSkipTitle', { n: S.settings.skipVotes });
      }
    }
    q('.offline').hidden = local || S.playerOnline;
    q('.offline').title = t('playerOffTitle');
    tick();
  }
  update.screen = q('.sleeve-video .screen');
  update.setVideo = on => { if (on !== videoOn) { videoOn = on; layout(); } };
  return update;
}
