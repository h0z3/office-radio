// YouTube mode: songs are not downloaded, the official YouTube embed plays them.
// YTDeck wraps one embedded player so the playout engine can treat it like an
// <audio> element (currentTime, duration, paused, volume, play/pause, events).
// The video itself is shown on the record sleeve that is on air.

let ytApi = null;
function loadYT() {
  if (ytApi) return ytApi;
  ytApi = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytApi = null; reject(new Error('YouTube could not be reached')); };
    document.head.append(s);
    setTimeout(() => { if (!(window.YT && window.YT.Player)) { ytApi = null; reject(new Error('YouTube could not be reached')); } }, 15000);
  });
  return ytApi;
}

// YouTube error codes 101 / 150: the owner does not allow the video to be embedded.
const YT_BLOCKED = new Set([101, 150]);

class YTDeck extends EventTarget {
  constructor(holder, { muted = false } = {}) {
    super();
    this.isYT = true;
    this.holder = holder;          // element the iframe lives in (positioned by stage.js)
    this.muted = muted;
    this.p = null; this.ready = null; this.vid = null;
    this.state = -1;               // YT.PlayerState: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
    this._vol = -1;
    this._g = 0; this._t = 0; this._rate = 0; this._end = null; // fade state used by the engine
    this.onended = null; this.onerror = null; this.errorCode = 0;
  }
  init() {
    if (this.ready) return this.ready;
    this.ready = loadYT().then(YT => new Promise(resolve => {
      const box = document.createElement('div');
      this.holder.append(box);
      // this.p is set only once the player is ready: before that it has no methods.
      new YT.Player(box, {
        width: '100%', height: '100%',
        playerVars: { controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: e => { this.p = e.target; if (this.muted) this.p.mute(); resolve(this); },
          onStateChange: e => this._onState(e.data),
          onError: e => { this.errorCode = e.data; this.state = -1; if (this.onerror) this.onerror(e.data); },
        },
      });
    }));
    this.ready.catch(() => { this.ready = null; });
    return this.ready;
  }
  _onState(s) {
    this.state = s;
    if (s === 1) {
      // no captions on the sleeve (YouTube may turn them on from the viewer's own settings)
      try { this.p.unloadModule('captions'); this.p.unloadModule('cc'); } catch { /* not loaded */ }
      this.dispatchEvent(new Event('play'));
    }
    else if (s === 2) this.dispatchEvent(new Event('pause'));
    else if (s === 0) { this.dispatchEvent(new Event('pause')); if (this.onended) this.onended(); }
  }
  load(vid, start = 0) {
    this.vid = vid; this.errorCode = 0; this.state = -1; this._kick = performance.now();
    if (!this.muted) { this._vol = 0; this.p.setVolume(0); } // the engine fades it up
    this.p.loadVideoById({ videoId: vid, startSeconds: start || 0 });
  }
  get currentTime() { try { return this.vid && this.p ? this.p.getCurrentTime() || 0 : 0; } catch { return 0; } }
  set currentTime(v) { if (this.p && this.vid) this.p.seekTo(v, true); }
  get duration() { try { const d = this.vid && this.p ? this.p.getDuration() : 0; return d > 0 ? d : NaN; } catch { return NaN; } }
  get paused() { return !(this.vid && (this.state === 1 || this.state === 3)); }
  set volume(v) {
    const n = Math.round(Math.max(0, Math.min(1, v)) * 100);
    if (this.p && !this.muted && n !== this._vol) { this._vol = n; this.p.setVolume(n); }
  }
  // loadVideoById usually starts playing by itself, but not always (autoplay rules,
  // a fresh browser profile): if the video is still not running, ask again.
  kick() {
    if (!this.p || !this.vid || ![-1, 5].includes(this.state)) return;
    const now = performance.now();
    if (now - this._kick > 1500) { this._kick = now; this.p.playVideo(); }
  }
  play() { if (this.p && this.vid) this.p.playVideo(); return Promise.resolve(); }
  pause() { if (this.p && this.vid) this.p.pauseVideo(); }
  stop() { if (this.p && this.vid) this.p.stopVideo(); this.vid = null; this.state = -1; }
}
