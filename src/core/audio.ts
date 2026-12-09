// Áudio com Web Audio: amostras (mp3) + sons sintetizados para a bola na mesa.

export type Channel = 'music' | 'sfx' | 'voice' | 'crowd';

const FILES = [
  'hit_pop', 'hit_flat0', 'hit_flat1', 'hit_flat2', 'hit_power0', 'hit_power1', 'net', 'swish1', 'swish2', 'swish3',
  'crowd_ambience', 'crowd_cheer', 'crowd_cheer_big', 'crowd_ooh', 'applause', 'music_menu', 'music_match', 'music_victory',
  'jingle_point', 'jingle_win', 'jingle_lose', 'ui_move', 'ui_ok', 'ui_back', 'ui_start', 'vo_ready', 'vo_go', 'vo_you_win',
  'vo_you_lose', 'ump_game_point', 'ump_match_point', 'ump_game_over', 'ump_congratulations', 'camera',
];

class AudioManager {
  ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private gains = {} as Record<Channel, GainNode>;
  private master: GainNode | null = null;
  volume: Record<Channel, number> = { music: 0.5, sfx: 0.9, voice: 0.9, crowd: 0.6 };
  private music: { name: string; src: AudioBufferSourceNode; g: GainNode } | null = null;
  private ambience: { src: AudioBufferSourceNode; g: GainNode } | null = null;
  rate = 1;
  private loading: Promise<void> | null = null;

  /** Precisa ser chamado num gesto do usuário. */
  unlock() {
    if (!this.ctx) {
      try { this.ctx = new AudioContext(); } catch { return; }
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      for (const ch of ['music', 'sfx', 'voice', 'crowd'] as Channel[]) {
        const g = this.ctx.createGain();
        g.gain.value = this.volume[ch];
        g.connect(this.master);
        this.gains[ch] = g;
      }
      this.load();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  private fetching = new Map<string, Promise<void>>();
  private fetchOne(n: string) {
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve();
    let p = this.fetching.get(n);
    if (!p) {
      p = (async () => {
        try {
          const r = await fetch(`assets/audio/${n}.mp3`);
          const buf = await ctx.decodeAudioData(await r.arrayBuffer());
          this.buffers.set(n, buf);
          if (n === this.pendingMusic) this.playMusic(n);
        } catch { /* o jogo funciona sem som */ }
      })();
      this.fetching.set(n, p);
    }
    return p;
  }

  /** Efeitos primeiro; a música (os arquivos maiores) só quando for tocar. */
  private load() {
    if (this.loading || !this.ctx) return this.loading;
    this.loading = Promise.all(FILES.filter((n) => !n.startsWith('music_')).map((n) => this.fetchOne(n))).then(() => {
      if (this.pendingMusic && this.volume.music > 0) void this.fetchOne(this.pendingMusic);
    });
    return this.loading;
  }

  private channelOf(name: string): Channel {
    if (name.startsWith('music_')) return 'music';
    if (name.startsWith('ump_') || name.startsWith('vo_')) return 'voice';
    if (name.startsWith('crowd_') || name === 'applause') return 'crowd';
    return 'sfx';
  }

  setVolume(ch: Channel, v: number) {
    this.volume[ch] = v;
    if (this.gains[ch]) this.gains[ch].gain.value = v;
    if (ch === 'music' && v > 0 && this.pendingMusic && !this.music) this.playMusic(this.pendingMusic);
  }

  play(name: string, opts: { vol?: number; rate?: number; pan?: number } = {}) {
    const ctx = this.ctx, buf = this.buffers.get(name);
    if (!ctx || !buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (opts.rate ?? 1) * this.rate;
    const g = ctx.createGain();
    g.gain.value = opts.vol ?? 1;
    let node: AudioNode = g;
    if (opts.pan !== undefined && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, opts.pan));
      g.connect(p); node = p;
    }
    src.connect(g);
    node.connect(this.gains[this.channelOf(name)]);
    src.start();
  }

  /** "Toc" de bola na mesa: ruído curto filtrado + tom (sintetizado). */
  tock(intensity: number, pan = 0, pitch = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1150 * pitch * this.rate, t);
    o.frequency.exponentialRampToValueAtTime(700 * pitch * this.rate, t + 0.05);
    const g = ctx.createGain();
    const v = Math.min(1, 0.25 + intensity * 0.18);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07 / this.rate);
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    o.connect(g).connect(p).connect(this.gains.sfx);
    o.start(t); o.stop(t + 0.1);
    // clique
    const n = ctx.createBufferSource();
    const nb = ctx.createBuffer(1, 600, ctx.sampleRate);
    const d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 70);
    n.buffer = nb;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 3200 * pitch; f.Q.value = 1.2;
    const ng = ctx.createGain(); ng.gain.value = v * 0.8;
    n.connect(f).connect(ng).connect(p);
    n.start(t);
  }

  private pendingMusic: string | null = null;
  playMusic(name: string | null, fade = 0.8) {
    const ctx = this.ctx;
    this.pendingMusic = name;
    if (this.music && this.music.name === name) return;
    if (this.music && ctx) {
      const old = this.music;
      old.g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
      setTimeout(() => { try { old.src.stop(); } catch { /* ok */ } }, fade * 1000 + 100);
      this.music = null;
    }
    if (!name || !ctx) return;
    const buf = this.buffers.get(name);
    if (!buf) { if (this.volume.music > 0) void this.fetchOne(name); return; }
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = name !== 'music_victory';
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(1, ctx.currentTime, fade / 3);
    src.connect(g).connect(this.gains.music);
    src.start();
    this.music = { name, src, g };
  }

  crowd(level: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const buf = this.buffers.get('crowd_ambience');
    if (!buf) return;
    if (!this.ambience && level > 0) {
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(g).connect(this.gains.crowd);
      src.start();
      this.ambience = { src, g };
    }
    if (this.ambience) this.ambience.g.gain.setTargetAtTime(level, ctx.currentTime, 0.4);
  }

  setRate(r: number) { this.rate = r; }
}

export const Audio = new AudioManager();
