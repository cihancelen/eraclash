// WebAudio ses motoru — asset yok, her şey sentez (GDD 12).
// SFX: her rolün kendi vuruş sesi. Müzik: çağ başına bir katman, SD'de tempo artar.
// Tarayıcı autoplay politikası: ctx ilk kullanıcı jestinde (zorluk seçimi) açılır.

import type { Fx, Role } from './types';

const NOTE = (semi: number, base = 110) => base * Math.pow(2, semi / 12); // A2 tabanlı
const PENTA = [0, 3, 5, 7, 10, 12, 15, 17]; // A minör pentatonik

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private muted = false;
  private lastPlay = new Map<string, number>();
  // müzik durumu
  private age = 1;
  private sd = false;
  private playing = false;
  private nextBeat = 0;
  private beatIdx = 0;
  private timer: number | null = null;

  constructor() {
    try {
      this.muted = localStorage.getItem('eraclash-muted') === '1';
    } catch { /* yoksay */ }
  }

  get isMuted() {
    return this.muted;
  }

  /** İlk kullanıcı jestinde çağır. */
  enable() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 0.7;
    this.sfxBus.connect(this.master);
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.32;
    this.musicBus.connect(this.master);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try { localStorage.setItem('eraclash-muted', this.muted ? '1' : '0'); } catch { /* yoksay */ }
    if (this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  // ---- SFX temel taşları ----

  /** Aynı anahtarı minMs'den sık çalma (vuruş yağmuru gürültüye dönmesin). */
  private throttled(key: string, minMs: number): boolean {
    const now = performance.now();
    if ((this.lastPlay.get(key) ?? -1e9) + minMs > now) return true;
    this.lastPlay.set(key, now);
    return false;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, opts?: {
    slideTo?: number; attack?: number; lpf?: number;
  }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (opts?.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.slideTo), t0 + dur);
    const g = ctx.createGain();
    const attack = opts?.attack ?? 0.004;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node: AudioNode = osc;
    if (opts?.lpf) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opts.lpf;
      osc.connect(f);
      node = f;
    }
    node === osc ? osc.connect(g) : node.connect(g);
    g.connect(this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  private noise(dur: number, vol: number, lpf: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lpf;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t0);
  }

  // ---- oyun olayları ----

  consumeFx(fx: Fx[]) {
    if (!this.ctx || this.muted) return;
    for (const f of fx) {
      if ('Hit' in f) this.hit(f.Hit.role);
      else if ('Die' in f) this.die();
      else if ('Spawn' in f) this.spawn(f.Spawn.owner === 0);
      else if ('AgeUp' in f) this.ageUp();
      else if ('EventCast' in f) this.eventCast();
      else if ('SdPulse' in f) this.sdPulse();
      else if ('Aoe' in f) this.aoe();
      else if ('BaseHit' in f && !this.throttled('base', 220)) this.baseHit();
      else if ('OrganBought' in f) this.purchase();
    }
  }

  private hit(role: Role) {
    if (this.throttled(`hit-${role}`, 90)) return;
    if (role === 'Tank') this.tone(95, 0.09, 'square', 0.16, { slideTo: 55, lpf: 500 }); // tok gümleme
    else if (role === 'Melee') this.tone(240, 0.06, 'square', 0.13, { slideTo: 150, lpf: 1600 }); // ısırık
    else this.tone(760, 0.05, 'sine', 0.12, { slideTo: 1250 }); // tükürük "plip"
  }

  private die() {
    if (this.throttled('die', 70)) return;
    this.noise(0.14, 0.16, 900);
    this.tone(200, 0.14, 'sine', 0.1, { slideTo: 60 });
  }

  private spawn(mine: boolean) {
    if (this.throttled('spawn', 100)) return;
    this.tone(mine ? 330 : 262, 0.07, 'triangle', 0.08, { slideTo: mine ? 495 : 330 });
  }

  private ageUp() {
    // metamorfoz: yükselen swell + parlama
    this.tone(110, 0.7, 'sawtooth', 0.12, { slideTo: 440, attack: 0.2, lpf: 1200 });
    this.tone(220, 0.9, 'sine', 0.14, { slideTo: 880, attack: 0.25 });
    this.noise(0.5, 0.08, 2500);
  }

  private eventCast() {
    // 1 sn telegraf uyarısı: iki kısa tiz bip
    this.tone(880, 0.09, 'square', 0.12);
    setTimeout(() => this.tone(1100, 0.09, 'square', 0.12), 130);
  }

  private sdPulse() {
    this.tone(60, 0.5, 'sine', 0.3, { slideTo: 34, attack: 0.01 });
    this.noise(0.3, 0.12, 350);
  }

  private aoe() {
    this.noise(0.4, 0.2, 700);
    this.tone(150, 0.35, 'sawtooth', 0.1, { slideTo: 70, lpf: 600 });
  }

  private baseHit() {
    this.tone(120, 0.12, 'square', 0.1, { slideTo: 75, lpf: 700 });
  }

  private purchase() {
    // organ satın alma: yumuşak iki notalı onay
    this.tone(392, 0.1, 'triangle', 0.12);
    setTimeout(() => this.tone(587, 0.14, 'triangle', 0.12), 90);
  }

  uiClick() {
    if (!this.ctx || this.muted) return;
    this.tone(600, 0.04, 'sine', 0.08, { slideTo: 900 });
  }

  result(won: boolean) {
    if (!this.ctx || this.muted) return;
    const seq = won ? [0, 7, 12, 19] : [7, 3, 0, -5];
    seq.forEach((semi, i) =>
      setTimeout(() => this.tone(NOTE(semi, 220), 0.35, won ? 'triangle' : 'sawtooth', 0.14, { lpf: 2200 }), i * 150),
    );
  }

  // ---- katmanlı müzik ----

  /** Her karede çağır: çağ ve SD durumunu takip eder, döngüyü sürer. */
  setState(age: number, sd: boolean, running: boolean) {
    this.age = age;
    this.sd = sd;
    if (running && !this.playing && this.ctx) {
      this.playing = true;
      this.nextBeat = this.ctx.currentTime + 0.1;
      this.beatIdx = 0;
      this.timer = window.setInterval(() => this.schedule(), 80);
    } else if (!running && this.playing) {
      this.playing = false;
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = null;
    }
  }

  private mtone(freq: number, t0: number, dur: number, type: OscillatorType, vol: number, lpf = 3000) {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lpf;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(f).connect(g).connect(this.musicBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  /** 8'lik nota ızgarası; katmanlar çağa göre açılır (GDD 12). */
  private schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    const bpm = this.sd ? 132 : 100;
    const eighth = 60 / bpm / 2;
    while (this.nextBeat < ctx.currentTime + 0.25) {
      const t = this.nextBeat;
      const i = this.beatIdx;
      if (this.muted) { this.nextBeat += eighth; this.beatIdx++; continue; }
      // Katman 1 (her çağ): pad — 2 barda bir akor nefesi
      if (i % 16 === 0) {
        const root = this.sd ? NOTE(-2, 110) : 110;
        this.mtone(root, t, eighth * 14, 'sawtooth', 0.05, 700);
        this.mtone(root * 1.5, t, eighth * 14, 'sawtooth', 0.035, 700);
        this.mtone(root * 2.378, t, eighth * 14, 'sine', 0.03); // minör 3'lü üst oktav
      }
      // Katman 2 (çağ 2+): bas nabzı — vuruş başına
      if (this.age >= 2 && i % 4 === 0) {
        this.mtone(this.sd ? 51.9 : 55, t, eighth * 1.6, 'triangle', 0.16, 300);
      }
      // Katman 3 (çağ 3+): pentatonik arp
      if (this.age >= 3 && i % 2 === 0) {
        const step = PENTA[(i / 2 + (this.sd ? 3 : 0)) % PENTA.length];
        this.mtone(NOTE(step, 440), t, eighth * 0.9, 'sine', 0.05);
      }
      // Katman 4 (çağ 4+): perküsyon — hat + kick
      if (this.age >= 4) {
        if (i % 4 === 0) this.mtone(70, t, 0.09, 'sine', 0.2, 200); // kick
        if (i % 2 === 1) {
          // hat: kısa gürültü yerine tiz kısa sinüs cızırtısı
          this.mtone(7000 + (i % 4) * 500, t, 0.03, 'square', 0.012, 9000);
        }
      }
      // SD: her barda tiz gerilim tık'ı
      if (this.sd && i % 8 === 4) this.mtone(1760, t, 0.05, 'square', 0.03);
      this.nextBeat += eighth;
      this.beatIdx++;
    }
  }
}

export const audio = new AudioEngine();
