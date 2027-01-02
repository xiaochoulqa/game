/* 星海守卫战 · 音效（WebAudio 合成）+ 顺序轮播 BGM（s1 → s4 → s10 → out → s1…）
 * 规则：BGM 只按播放列表顺序轮播，一首播完（ended）才换下一首；游戏内任何事件都不切歌。
 *       只有暂停游戏 / 结算时暂停 BGM，恢复时继续当前曲目。
 * 加载策略：先加载第一首 s1，就绪后再串行预取其余曲目（s4 → s10 → out），失败自动重试（最多 3 次）。
 * 静音只关 BGM（setMuted 仅作用于音频元素），音效始终开启。
 */
(function () {
  'use strict';

  const TRACKS = {
    s1: '../assets/bgm/arena-s1.mp3',
    s4: '../assets/bgm/arena-s4.mp3',
    s10: '../assets/bgm/arena-s10.mp3',
    out: '../assets/bgm/arena-out.mp3',
  };
  const PLAYLIST = ['s1', 's4', 's10', 'out']; // 顺序轮播，不做任何事件驱动切歌
  const MAX_RETRY = 3;

  class Sound {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = false;        // 仅静音 BGM
      this.bgm = null;           // 当前播放的 Audio 元素
      this.bgmName = null;       // 当前曲目名
      this.bgmState = 'idle';    // idle | loading | ready | error（首曲状态）
      this.bgmListeners = [];
      this.bgmDuck = false;
      this.tracks = {};          // name -> { audio, state, ready, retries }
      this._plIdx = 0;           // 播放列表下标
      this._preloadIdx = 0;      // 串行预取下标
      this._primed = false;
      this._wantPlay = false;
      this.prime();
    }
    onBgmState(fn) {
      this.bgmListeners.push(fn);
      fn(this.bgmState);
    }
    emitBgmState(s) {
      if (this.bgmState === s) return;
      this.bgmState = s;
      this.bgmListeners.forEach((fn) => fn(s));
    }
    prime() {
      if (this._primed) return;
      this._primed = true;
      this.emitBgmState('loading');
      this._plIdx = 0;
      this.bgmName = PLAYLIST[0];
      this._ensureTrack(PLAYLIST[0]);
    }
    // 创建音频元素并开始加载；不单曲循环，播完由 ended 推进到下一首
    _ensureTrack(name, retries = 0) {
      const cur = this.tracks[name];
      if (cur && cur.state !== 'error') return cur;
      const audio = new Audio();
      audio.preload = 'auto';
      audio.loop = false;
      audio.volume = 0.24; // BGM 压低，避免盖住音效
      audio.muted = this.muted;
      const t = { audio, state: 'loading', ready: false, retries };
      this.tracks[name] = t;
      const onReady = () => {
        if (this.tracks[name] !== t || t.state !== 'loading') return;
        t.ready = true;
        t.state = 'ready';
        if (name === 's1') this.emitBgmState('ready');
        if (name === this.bgmName && this._wantPlay) this._activate(name);
        this._primePreload();
      };
      const onError = () => {
        if (this.tracks[name] !== t || t.state !== 'loading') return;
        if (t.retries < MAX_RETRY) {
          const wait = 1200 * (t.retries + 1);
          setTimeout(() => {
            if (this.tracks[name] !== t) return;
            delete this.tracks[name];
            const nt = this._ensureTrack(name, t.retries + 1);
            if (name === this.bgmName && this._wantPlay && nt.ready) this._activate(name);
            if (nt.state === 'error') this._primePreload();
          }, wait);
          return;
        }
        t.state = 'error';
        t.ready = false;
        if (name === 's1') this.emitBgmState('error');
        // 当前曲加载失败时直接跳下一首，避免卡住
        if (name === this.bgmName && this._wantPlay) this.advance();
        else this._primePreload();
      };
      const onEnded = () => {
        if (this.tracks[name] !== t || this.bgm !== audio || !this._wantPlay) return;
        this.advance();
      };
      audio.addEventListener('canplay', onReady);
      audio.addEventListener('canplaythrough', onReady);
      audio.addEventListener('error', onError);
      audio.addEventListener('ended', onEnded);
      audio.src = TRACKS[name];
      try { audio.load(); } catch (e) {}
      return t;
    }
    // 串行预取：s1 之后，上一首就绪（或彻底失败）再加载下一首
    _primePreload() {
      while (this._preloadIdx < PLAYLIST.length - 1) {
        const name = PLAYLIST[this._preloadIdx + 1];
        const t = this.tracks[name];
        if (!t) { this._ensureTrack(name); return; }
        if (t.state === 'loading') return;
        this._preloadIdx++;
      }
    }
    // 顺序切到下一首（仅由 ended / 加载失败触发）
    advance() {
      this._plIdx = (this._plIdx + 1) % PLAYLIST.length;
      const name = PLAYLIST[this._plIdx];
      this.bgmName = name;
      const t = this._ensureTrack(name);
      if (t.ready) this._activate(name);
      // 未就绪：等 onReady 自动切入
    }
    unlock() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
      } else {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = 0.78;
          this.master.connect(this.ctx.destination);
        }
      }
      if (!this.bgmName) this.prime();
      this._playCurrent();
    }
    // 兼容旧入口：不再响应游戏事件切歌
    setBgm() {}
    _activate(name) {
      const t = this.tracks[name];
      if (!t || !t.ready) return false;
      const a = t.audio;
      if (this.bgm && this.bgm !== a) {
        try { this.bgm.pause(); this.bgm.currentTime = 0; } catch (e) {}
      }
      this.bgm = a;
      a.muted = this.muted;
      this._applyVolume();
      if (this._wantPlay && a.paused) this._playAudio(a);
      return true;
    }
    _playCurrent() {
      this._wantPlay = true;
      const name = this.bgmName || (this.prime(), this.bgmName);
      const t = this.tracks[name] || this._ensureTrack(name);
      if (t.ready) { this._activate(name); return; }
      if (this.bgm && this.bgm.paused) {
        this.bgm.muted = this.muted;
        this._applyVolume();
        this._playAudio(this.bgm);
      }
    }
    _playAudio(a) {
      const p = a.play();
      if (p && p.catch) p.catch(() => {});
    }
    _applyVolume() {
      const vol = 0.24 * (this.bgmDuck ? 0.35 : 1);
      if (this.bgm) { try { this.bgm.volume = vol; } catch (e) {} }
    }
    duckBgm() {} // 不再压低 BGM
    pause() {
      this._wantPlay = false;
      if (this.bgm) this.bgm.pause();
      this.tone(520, 0.14, { type: 'sine', to: 320, vol: 0.1 });
    }
    resume() {
      this._playCurrent();
      this.tone(330, 0.16, { type: 'sine', to: 560, vol: 0.1 });
    }
    setMuted(m) {
      this.muted = !!m;
      for (const k in this.tracks) this.tracks[k].audio.muted = this.muted;
      if (this.bgm) this.bgm.muted = this.muted;
      // 音效不受静音影响：master 始终保持 0.78
      if (this.master) this.master.gain.setTargetAtTime(0.78, this.ctx.currentTime, 0.05);
    }
    // ===== WebAudio 合成音效（不受静音影响） =====
    tone(freq, dur, opts = {}) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime + (opts.delay || 0);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = opts.type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (opts.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t + dur);
      const vol = opts.vol == null ? 0.14 : opts.vol;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + (opts.attack || 0.012));
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }
    noise(dur, vol, filterFreq, delay) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime + (delay || 0);
      const len = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFreq || 900;
      filter.Q.value = 0.8;
      const gain = this.ctx.createGain();
      gain.gain.value = vol;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(t);
    }
    click() { this.tone(660, 0.08, { type: 'sine', to: 880, vol: 0.09 }); }
    start() {
      [392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
        this.tone(f, 0.3, { type: 'triangle', vol: 0.11, delay: i * 0.06 }));
      this.noise(0.3, 0.035, 2600);
    }
    select() {
      this.tone(880, 0.1, { type: 'triangle', vol: 0.1 });
      this.tone(1174.66, 0.16, { type: 'triangle', vol: 0.09, delay: 0.06 });
      this.noise(0.1, 0.03, 3000);
    }
    levelUp() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
        this.tone(f, 0.5, { type: 'triangle', vol: 0.11, delay: i * 0.07 }));
      this.noise(0.22, 0.03, 2800);
    }
    shoot() {
      const k = 0.94 + Math.random() * 0.12;
      this.tone(920 * k, 0.08, { type: 'triangle', to: 420 * k, vol: 0.06 });
      this.noise(0.04, 0.025, 1800);
    }
    hit() {
      this.noise(0.05, 0.045, 1500);
      this.tone(260, 0.05, { type: 'square', to: 170, vol: 0.03 });
    }
    crit() {
      this.tone(1240, 0.09, { type: 'triangle', to: 1900, vol: 0.09 });
      this.tone(1900, 0.07, { type: 'sine', vol: 0.05, delay: 0.04 });
    }
    bossHit() {
      this.tone(170, 0.12, { type: 'sawtooth', to: 85, vol: 0.08 });
      this.noise(0.07, 0.04, 320);
    }
    explode() {
      this.noise(0.34, 0.14, 260);
      this.tone(135, 0.34, { type: 'sine', to: 42, vol: 0.2 });
      this.tone(420, 0.16, { type: 'square', to: 80, vol: 0.035, delay: 0.02 });
    }
    enemyDie() {
      this.tone(520, 0.13, { type: 'triangle', to: 170, vol: 0.06 });
      this.noise(0.09, 0.035, 900);
    }
    thunder() {
      this.noise(0.22, 0.11, 2400);
      this.tone(1700, 0.17, { type: 'sawtooth', to: 280, vol: 0.065 });
      this.noise(0.12, 0.07, 3600, 0.05);
    }
    frost() {
      this.tone(1568, 0.18, { type: 'sine', to: 1174.66, vol: 0.06 });
      this.tone(2093, 0.12, { type: 'triangle', vol: 0.035, delay: 0.03 });
      this.noise(0.12, 0.025, 3200);
    }
    meteor() {
      this.tone(260, 0.5, { type: 'sawtooth', to: 60, vol: 0.1 });
      this.noise(0.45, 0.09, 420, 0.02);
    }
    pickupBomb() {
      this.tone(660, 0.1, { type: 'square', vol: 0.07 });
      this.tone(990, 0.14, { type: 'square', vol: 0.06, delay: 0.07 });
    }
    xp() {
      this.tone(880, 0.07, { type: 'sine', to: 1320, vol: 0.055 });
      this.tone(1320, 0.06, { type: 'triangle', vol: 0.035, delay: 0.04 });
    }
    heal() {
      [523.25, 659.25, 783.99].forEach((f, i) =>
        this.tone(f, 0.34, { type: 'sine', vol: 0.09, delay: i * 0.07 }));
    }
    nova() {
      this.noise(0.55, 0.16, 520);
      this.tone(130, 0.55, { type: 'sawtooth', to: 42, vol: 0.2 });
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
        this.tone(f, 0.4, { type: 'triangle', vol: 0.11, delay: i * 0.035 }));
      this.noise(0.2, 0.07, 3200, 0.04);
    }
    warp() {
      this.tone(987.77, 0.8, { type: 'sine', to: 196, vol: 0.15 });
      this.tone(1318.5, 0.7, { type: 'triangle', to: 261.63, vol: 0.08, delay: 0.05 });
      this.tone(392, 0.9, { type: 'sine', to: 82.41, vol: 0.12, delay: 0.08 });
      this.noise(0.5, 0.05, 1100);
    }
    dash() {
      this.noise(0.18, 0.08, 1400);
      this.tone(300, 0.16, { type: 'sine', to: 920, vol: 0.09 });
    }
    hurt() {
      this.noise(0.18, 0.12, 300);
      this.tone(200, 0.28, { type: 'sawtooth', to: 70, vol: 0.16 });
    }
    bossWarn() {
      this.tone(110, 0.7, { type: 'sawtooth', vol: 0.12 });
      this.tone(146.83, 0.7, { type: 'square', vol: 0.04, delay: 0.03 });
      this.tone(110, 0.7, { type: 'sawtooth', vol: 0.11, delay: 0.5 });
      this.tone(146.83, 0.7, { type: 'square', vol: 0.04, delay: 0.53 });
    }
    bossRoar() {
      this.tone(88, 0.95, { type: 'sawtooth', to: 52, vol: 0.15 });
      this.tone(116, 0.85, { type: 'square', to: 68, vol: 0.055, delay: 0.04 });
      this.noise(0.75, 0.09, 170);
      this.tone(164.8, 0.5, { type: 'sawtooth', to: 82, vol: 0.075, delay: 0.32 });
      this.noise(0.4, 0.05, 240, 0.3);
    }
    waveStart() {
      this.tone(392, 0.18, { type: 'triangle', vol: 0.09 });
      this.tone(523.25, 0.26, { type: 'triangle', vol: 0.09, delay: 0.12 });
    }
    waveClear() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
        this.tone(f, 0.4, { type: 'sine', vol: 0.09, delay: i * 0.08 }));
    }
    gameOver() {
      [392.0, 329.63, 261.63, 196.0, 146.83].forEach((f, i) =>
        this.tone(f, 0.7, { type: 'triangle', vol: 0.11, delay: i * 0.16 }));
      this.noise(0.6, 0.05, 320, 0.1);
    }
  }
  window.gameSound = new Sound();
})();
