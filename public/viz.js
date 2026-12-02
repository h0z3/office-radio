// Background light show synced to the music.
// The server makes a rhythm map per track (bass / treble / level, 10 values a second);
// here it is read at the current play position and drawn as large soft color blobs.
// Everyone can switch it on or off on their own page (remembered in the browser).
function createViz(canvas, button) {
  const ctx = canvas.getContext('2d');
  const KEY = 'radio-viz';
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let on = localStorage.getItem(KEY) !== null ? localStorage.getItem(KEY) === '1' : !reduced;
  let env = null, envKey = null, S = null;
  let sb = 0, sh = 0, sa = 0; // smoothed values
  let hueA = 14, hueB = 280;

  const decode = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

  function paintButton() {
    if (!button) return;
    button.textContent = on ? '✦ ' + t('lightsOn') : '✧ ' + t('lightsOff');
    button.classList.toggle('lit', on);
  }
  if (button) button.onclick = () => {
    on = !on;
    localStorage.setItem(KEY, on ? '1' : '0');
    paintButton();
    canvas.classList.toggle('on', on);
  };
  paintButton();
  canvas.classList.toggle('on', on);

  function resize() {
    // Half resolution is enough: the blobs are soft anyway, and it saves CPU.
    canvas.width = Math.max(320, innerWidth / 2 | 0);
    canvas.height = Math.max(240, innerHeight / 2 | 0);
  }
  addEventListener('resize', resize);
  resize();

  async function loadEnv(key) {
    envKey = key;
    env = null;
    if (!key) return;
    try {
      const r = await fetch('/api/env/' + encodeURIComponent(key));
      if (!r.ok || envKey !== key) return;
      const j = await r.json();
      if (envKey !== key) return;
      env = { fps: j.fps, bass: decode(j.bass), high: decode(j.high), rms: decode(j.rms) };
    } catch { /* no rhythm map: stay in calm mode */ }
  }

  function sample(arr, t) {
    const i = t * env.fps, i0 = Math.floor(i), f = i - i0;
    const a = arr[Math.min(arr.length - 1, Math.max(0, i0))] || 0, b = arr[Math.min(arr.length - 1, Math.max(0, i0 + 1))] || 0;
    return (a + (b - a) * f) / 255;
  }

  function blob(x, y, r, hue, alpha) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `hsla(${hue}, 85%, 58%, ${alpha})`);
    g.addColorStop(0.45, `hsla(${hue}, 85%, 50%, ${alpha * 0.45})`);
    g.addColorStop(1, `hsla(${hue}, 85%, 45%, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!on) return;
    const W = canvas.width, H = canvas.height, t = now / 1000;
    const playing = S && S.now && !S.now.paused;
    let b = 0.12, h = 0.08, a = 0.15; // gentle breathing when silent
    if (playing && env) {
      const p = livePos();
      b = sample(env.bass, p); h = sample(env.high, p); a = sample(env.rms, p);
    } else if (playing && S.now.yt) {
      // YouTube mode has no rhythm map: a steady pulse instead (not synced to the beat)
      const k = Math.exp(-((t * 2) % 1) * 5);
      b = 0.22 + 0.3 * k; h = 0.1 + 0.25 * Math.max(0, Math.sin(t * 7.3)) ** 8; a = 0.3 + 0.08 * Math.sin(t * 0.9);
    } else {
      b = 0.12 + Math.sin(t * 0.8) * 0.05;
    }
    // fast attack, slow release
    sb += (b - sb) * (b > sb ? 0.55 : 0.12);
    sh += (h - sh) * (h > sh ? 0.6 : 0.15);
    sa += (a - sa) * (a > sa ? 0.4 : 0.08);

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    const R = Math.max(W, H);
    // bass: the big, slowly drifting main blob
    blob(W * (0.38 + 0.12 * Math.sin(t * 0.13)), H * (0.48 + 0.1 * Math.cos(t * 0.11)), R * (0.32 + 0.3 * sb), hueA, 0.10 + 0.42 * sb);
    // overall level: a second blob from the other side
    blob(W * (0.66 + 0.1 * Math.cos(t * 0.09)), H * (0.42 + 0.12 * Math.sin(t * 0.07)), R * (0.26 + 0.22 * sa), hueB, 0.08 + 0.3 * sa);
    // treble: a small, quickly flashing highlight
    blob(W * (0.5 + 0.25 * Math.sin(t * 0.37)), H * (0.3 + 0.15 * Math.cos(t * 0.29)), R * (0.08 + 0.14 * sh), (hueA + 40) % 360, 0.05 + 0.4 * sh * sh);
  }
  requestAnimationFrame(frame);

  return {
    update(state) {
      S = state;
      const n = S.now;
      const key = n ? n.envKey : null;
      if (key !== envKey) {
        loadEnv(key);
        // colors change per song, always a warm/cool pair
        let hsh = 0; for (const c of String(key || 'radyo')) hsh = (hsh * 31 + c.charCodeAt(0)) % 360;
        hueA = n && n.kind === 'jingle' ? 12 : hsh;
        hueB = (hueA + 150 + (hsh % 60)) % 360;
      }
    },
  };
}
