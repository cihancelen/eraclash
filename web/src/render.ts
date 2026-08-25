// Render katmanı: sprite + prosedürel hibrit. web/public/assets altında dosyası
// bulunan her varlık sprite olarak çizilir; bulunmayan prosedürel geometriye düşer.
// Böylece sanat parça parça gelebilir. Sim'i sadece okur (GDD 13).

import { Application, Assets, Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { SimSnap, UnitSnap, Fx, Organ, Role } from './types';
import { LANE_LEN, ORGAN_INFO, SUDDEN_DEATH_TICK } from './types';

const P0_OUTLINE = 0x35e0b0;
const P1_OUTLINE = 0xff5c5c;

// dal renk aileleri: çağ ilerledikçe doygunlaşır (GDD 11)
function unitFill(age: number, branch: string | null): number {
  if (age <= 1) return 0x5a7ca3; // Sular: soluk mavi-gri
  const A: Record<number, number> = { 2: 0xb8862f, 3: 0xd49a26, 4: 0xf0a81c }; // A: amber
  const B: Record<number, number> = { 2: 0x7a5cb8, 3: 0x8a54d4, 4: 0x9a48f0 }; // B: mor
  return (branch === 'A' ? A : B)[age] ?? 0x5a7ca3;
}

function darken(c: number, f: number): number {
  const r = Math.floor(((c >> 16) & 0xff) * f);
  const g = Math.floor(((c >> 8) & 0xff) * f);
  const b = Math.floor((c & 0xff) * f);
  return (r << 16) | (g << 8) | b;
}

// ---- varlık yolları (bkz. web/public/assets/README.md) ----
const AB_KEYS = ['1', '2A', '2B', '3A', '3B', '4A', '4B'];
const ROLE_FILE: Record<Role, string> = { Tank: 'tank', Melee: 'melee', Ranged: 'ranged' };
export const ORGAN_FILE: Record<Organ, string> = {
  AcidGland: 'acid', SpikeShell: 'spike', Digest: 'digest',
  Pheromone: 'pheromone', ThickMembrane: 'membrane', Regen: 'regen',
};
const abKey = (age: number, branch: string | null) => (age <= 1 ? '1' : `${age}${branch ?? 'A'}`);
const unitPath = (ab: string, role: Role) => `/assets/units/${ab}/${ROLE_FILE[role]}.png`;
const basePath = (ab: string) => `/assets/bases/${ab}.png`;

interface Flash { from: number; to: number; ttl: number; color: number }
interface Particle { x: number; y: number; vx: number; vy: number; ttl: number; max: number; r: number; color: number; grav: number }
interface UnitMeta { dx: number; lastHp: number; hitFlash: number; born: number }

export class Renderer {
  private app = new Application();
  private world = new Container();
  private g = new Graphics(); // arka plan + prosedürel gövdeler (sprite katmanının altı)
  private spriteLayer = new Container();
  private gTop = new Graphics(); // HP barları, auralar, parçacıklar, perde efektleri
  private tex = new Map<string, Texture>();
  private unitSprites = new Map<number, Sprite>();
  private baseSprites: (Sprite | null)[] = [null, null];
  private baseKeys: string[] = ['', ''];
  private flashes: Flash[] = [];
  private particles: Particle[] = [];
  private meta = new Map<number, UnitMeta>();
  private plankton: { x: number; y: number; s: number; p: number }[] = [];
  private shake = 0;
  private redPulse = 0;
  private t = 0;
  private ready = false;

  async init(host: HTMLElement) {
    await this.app.init({ background: 0x0a1020, resizeTo: host, antialias: true });
    host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.world);
    this.world.addChild(this.g);
    this.world.addChild(this.spriteLayer);
    this.world.addChild(this.gTop);
    for (let i = 0; i < 42; i++) {
      this.plankton.push({ x: Math.random(), y: Math.random(), s: 1 + Math.random() * 2, p: Math.random() * 7 });
    }
    await this.loadAssets();
    this.ready = true;
  }

  /** Var olan sprite'ları yükle; 404'ler sessizce prosedürel moda düşer. */
  private async loadAssets() {
    const paths: string[] = [];
    for (const ab of AB_KEYS) {
      for (const role of ['Tank', 'Melee', 'Ranged'] as Role[]) paths.push(unitPath(ab, role));
      paths.push(basePath(ab));
    }
    for (const f of Object.values(ORGAN_FILE)) paths.push(`/assets/organs/${f}.png`);
    await Promise.allSettled(
      paths.map(async (p) => {
        try {
          const t = (await Assets.load(p)) as Texture;
          this.tex.set(p, t);
        } catch { /* dosya yok: prosedürel fallback */ }
      }),
    );
    if (this.tex.size > 0) console.log(`[render] ${this.tex.size} sprite yüklendi, geri kalanı prosedürel`);
  }

  /** rAF askıdayken (örtülü pencere) elle render: tick döngüsü çağırır. */
  renderNow() {
    if (this.ready) this.app.render();
  }

  private burst(x: number, y: number, color: number, n: number, speed: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.4,
        ttl: 0.5 + Math.random() * 0.4, max: 0.9, r: 1.6 + Math.random() * 2.6, color, grav: 260,
      });
    }
  }

  /** fx listesi her tick'te bir kez işlenir (main bunun tekilliğini sağlar). */
  consumeFx(fx: Fx[]) {
    for (const f of fx) {
      if ('Aoe' in f) this.flashes.push({ from: f.Aoe.from, to: f.Aoe.to, ttl: 0.5, color: 0xffb454 });
      if ('AgeUp' in f) this.shake = 0.6;
      if ('SdPulse' in f) { this.redPulse = 0.5; this.shake = Math.max(this.shake, 0.3); }
    }
  }

  draw(s: SimSnap, dt: number) {
    if (!this.ready) return;
    this.t += dt;
    const w = this.app.renderer.width / this.app.renderer.resolution;
    const h = this.app.renderer.height / this.app.renderer.resolution;
    const margin = Math.max(30, w * 0.05);
    const groundY = h * 0.68;
    const toPx = (x: number) => margin + (x / LANE_LEN) * (w - 2 * margin);
    const sd = s.tick >= SUDDEN_DEATH_TICK;

    this.shake = Math.max(0, this.shake - dt);
    this.redPulse = Math.max(0, this.redPulse - dt);
    this.world.x = this.shake > 0 ? (Math.random() - 0.5) * 16 * this.shake : 0;
    this.world.y = this.shake > 0 ? (Math.random() - 0.5) * 10 * this.shake : 0;

    const g = this.g;
    const gt = this.gTop;
    g.clear();
    gt.clear();

    // ---- arka plan ----
    g.rect(0, 0, w, h).fill(sd ? 0x180d18 : 0x0a1020);
    g.rect(0, groundY * 0.35, w, groundY * 0.65).fill({ color: sd ? 0x2a1020 : 0x0e1830, alpha: 0.8 });
    this.hills(g, w, groundY, 0.55, 90, sd ? 0x241226 : 0x13223c, 0.02);
    this.hills(g, w, groundY, 0.78, 46, sd ? 0x301631 : 0x1a2c4a, 0.033);
    for (const pl of this.plankton) {
      const px = ((pl.x + this.t * 0.008 * pl.s) % 1) * w;
      const py = pl.y * groundY + Math.sin(this.t * 0.7 + pl.p) * 8;
      g.circle(px, py, pl.s).fill({ color: sd ? 0xff8a7a : 0x7ab8d9, alpha: 0.14 });
    }
    g.rect(0, groundY, w, h - groundY).fill(sd ? 0x1c0f18 : 0x101a2e);
    g.moveTo(0, groundY).lineTo(w, groundY).stroke({ width: 2, color: sd ? 0x5c2733 : 0x2a3f61 });
    for (let i = 0; i < 14; i++) {
      const bx = ((i * 0.073 + 0.02) % 1) * w;
      g.ellipse(bx, groundY + 12 + (i % 3) * 9, 9, 2.4).fill({ color: 0x000000, alpha: 0.22 });
    }

    // ---- yuvalar ----
    for (const p of [0, 1] as const) this.drawBase(s, p, toPx(p === 0 ? 0 : LANE_LEN), groundY, w);

    // ---- birimler ----
    const seen = new Set<number>();
    for (const u of s.units) {
      seen.add(u.id);
      let m = this.meta.get(u.id);
      if (!m) {
        m = { dx: u.x, lastHp: u.hp, hitFlash: 0, born: this.t };
        this.meta.set(u.id, m);
        this.burst(toPx(u.x), groundY - 14, unitFill(u.age, u.branch), 5, 60);
      }
      m.dx += (u.x - m.dx) * Math.min(1, dt * 14); // 20Hz sim → 60fps yumuşatma
      if (u.hp < m.lastHp) m.hitFlash = 0.18;
      m.lastHp = u.hp;
      m.hitFlash = Math.max(0, m.hitFlash - dt);
      this.drawUnit(u, m, toPx(m.dx), groundY, s);
    }
    for (const [id, m] of this.meta) {
      if (!seen.has(id)) {
        this.burst(toPx(m.dx), groundY - 14, 0xd8e6f5, 10, 130);
        this.meta.delete(id);
        const sp = this.unitSprites.get(id);
        if (sp) {
          sp.destroy();
          this.unitSprites.delete(id);
        }
      }
    }

    // ---- perde efektleri (sprite'ların üstünde) ----
    if (sd || this.redPulse > 0) {
      const a = (sd ? 0.05 : 0) + this.redPulse * 0.5;
      gt.rect(0, 0, w, h).fill({ color: 0xff2b2b, alpha: Math.min(0.45, a) });
    }
    for (const f of this.flashes) {
      f.ttl -= dt;
      if (f.ttl <= 0) continue;
      const x0 = toPx(f.from);
      const x1 = toPx(f.to);
      gt.rect(x0, groundY - 110, x1 - x0, 110).fill({ color: f.color, alpha: f.ttl * 0.55 });
      if (Math.random() < 0.6) {
        this.particles.push({
          x: x0 + Math.random() * (x1 - x0), y: groundY - 100,
          vx: 0, vy: 240, ttl: 0.3, max: 0.3, r: 2.2, color: f.color, grav: 0,
        });
      }
    }
    this.flashes = this.flashes.filter((f) => f.ttl > 0);

    for (const p of this.particles) {
      p.ttl -= dt;
      if (p.ttl <= 0) continue;
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y > groundY - 1) { p.y = groundY - 1; p.vy *= -0.35; }
      gt.circle(p.x, p.y, p.r * Math.min(1, p.ttl / (p.max * 0.5))).fill({ color: p.color, alpha: Math.min(0.9, p.ttl / p.max + 0.15) });
    }
    this.particles = this.particles.filter((p) => p.ttl > 0);
  }

  private hills(g: Graphics, w: number, groundY: number, yF: number, amp: number, color: number, freq: number) {
    const base = groundY * yF;
    g.moveTo(0, groundY);
    g.lineTo(0, base);
    for (let x = 0; x <= w; x += 16) {
      g.lineTo(x, base - (Math.sin(x * freq) * 0.6 + Math.sin(x * freq * 2.7 + 2) * 0.4) * amp);
    }
    g.lineTo(w, groundY);
    g.closePath();
    g.fill({ color, alpha: 0.9 });
  }

  private drawBase(s: SimSnap, p: 0 | 1, bx: number, groundY: number, screenW: number) {
    const g = this.g;
    const gt = this.gTop;
    const ps = s.players[p];
    const morphing = ps.morph_until > s.tick;
    const wobble = morphing ? 1 + 0.1 * Math.sin(this.t * 18) : 1 + 0.02 * Math.sin(this.t * 2 + p * 3);
    const rw = (36 + ps.age * 8) * wobble;
    const rh = (56 + ps.age * 10) * wobble;
    const cy = groundY - rh / 2;
    const fill = unitFill(ps.age, ps.branch);
    const outline = p === 0 ? P0_OUTLINE : P1_OUTLINE;

    // kök / etek gölgesi her modda
    g.ellipse(bx, groundY - 3, rw * 1.25, 10).fill({ color: darken(fill, 0.45), alpha: 0.8 });

    const key = abKey(ps.age, ps.branch);
    const t = this.tex.get(basePath(key));
    if (t) {
      let sp = this.baseSprites[p];
      if (!sp) {
        sp = new Sprite(t);
        sp.anchor.set(0.5, 1);
        this.spriteLayer.addChild(sp);
        this.baseSprites[p] = sp;
      }
      if (this.baseKeys[p] !== key) {
        sp.texture = t;
        this.baseKeys[p] = key;
      }
      const targetH = rh * 1.15;
      const sc = targetH / t.height;
      sp.scale.set((p === 0 ? 1 : -1) * sc, sc);
      sp.x = bx;
      sp.y = groundY + 2;
      sp.alpha = morphing ? 0.6 : 1;
    } else {
      const old = this.baseSprites[p];
      if (old) {
        old.destroy();
        this.baseSprites[p] = null;
        this.baseKeys[p] = '';
      }
      // prosedürel yuva
      g.ellipse(bx, cy, rw, rh / 2)
        .fill({ color: darken(fill, morphing ? 0.5 : 0.75) })
        .stroke({ width: 3, color: outline });
      const pulse = 1 + 0.08 * Math.sin(this.t * (morphing ? 16 : 3.2) + p);
      g.ellipse(bx, cy + rh * 0.06, rw * 0.5 * pulse, rh * 0.28 * pulse).fill({ color: fill, alpha: 0.95 });
      g.ellipse(bx - rw * 0.14, cy - rh * 0.04, rw * 0.16, rh * 0.09).fill({ color: 0xffffff, alpha: 0.25 });
      for (let i = 0; i < ps.age + 1; i++) {
        const a = Math.PI * (0.25 + (0.5 * i) / ps.age);
        const sx = bx + Math.cos(a) * rw * 0.95;
        const sy = cy - Math.sin(a) * (rh / 2) * 0.95;
        const ex = bx + Math.cos(a) * (rw + 10);
        const ey = cy - Math.sin(a) * (rh / 2 + 12);
        g.moveTo(sx, sy).lineTo(ex, ey).stroke({ width: 3.5, color: outline, alpha: 0.85 });
      }
    }

    // taraf halkası: sprite modunda sahiplik rengi bununla okunur
    g.ellipse(bx, groundY - 1, rw * 1.1, 6).stroke({ width: 2.5, color: outline, alpha: 0.8 });

    // ---- kaplamalar (her iki modda gTop'a) ----
    if (morphing) {
      const prog = 1 - Math.max(0, ps.morph_until - s.tick) / 60;
      gt.moveTo(bx, cy - (rw + 14))
        .arc(bx, cy, rw + 14, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2)
        .stroke({ width: 5, color: 0xb18cff });
      if (Math.random() < 0.5) this.burst(bx, cy, 0xb18cff, 1, 60);
    }
    if (ps.invuln_until > s.tick) {
      gt.ellipse(bx, cy, rw + 18, rh / 2 + 14).stroke({ width: 2.5, color: 0xffe27a, alpha: 0.65 + 0.3 * Math.sin(this.t * 9) });
    }
    // organ rozetleri (rakibe de görünür — dürüstlük)
    const owned = (ps.organs ?? []).filter(Boolean) as Organ[];
    owned.forEach((o, i) => {
      const ox = bx - (owned.length - 1) * 13 + i * 26;
      const oy = groundY - rh - 20 + 2 * Math.sin(this.t * 3 + i * 2);
      gt.circle(ox, oy, 7).fill(ORGAN_INFO[o].color).stroke({ width: 1.5, color: outline });
    });
    if (owned.includes('SpikeShell') && s.tick < SUDDEN_DEATH_TICK && !morphing) {
      const dir = p === 0 ? 1 : -1;
      const reachPx = (1400 / LANE_LEN) * screenW * 0.9;
      for (let i = 1; i <= 4; i++) {
        const sx = bx + dir * (i / 4) * reachPx;
        gt.poly([sx - 4, groundY, sx, groundY - 8, sx + 4, groundY]).fill({ color: 0xffb454, alpha: 0.5 });
      }
    }
  }

  private drawUnit(u: UnitSnap, m: UnitMeta, px: number, groundY: number, s: SimSnap) {
    const g = this.g;
    const gt = this.gTop;
    const growIn = Math.min(1, (this.t - m.born) / 0.22 + 0.35);
    const scale = 1.5 * (1 + (u.age - 1) * 0.17) * growIn;
    const outline = u.owner === 0 ? P0_OUTLINE : P1_OUTLINE;
    const baseFill = unitFill(u.age, u.branch);
    const dir = u.owner === 0 ? 1 : -1;
    const haste = s.players[u.owner].haste_until > s.tick;
    const invuln = s.players[u.owner].invuln_until > s.tick;
    const phase = u.id * 2.13;
    const walking = Math.abs(u.x - m.dx) > 1 || u.cd === 0;
    const bob = Math.sin(this.t * (haste ? 22 : 13) + phase) * (walking ? 2.2 : 0.8);
    const period = u.role === 'Tank' ? 20 : u.role === 'Melee' ? 16 : 24;
    const justHit = u.cd > period - 5;
    const lunge = justHit ? dir * 7 * scale : 0;
    const x = px + lunge;
    const yb = groundY + bob * 0.4;

    let bw = 0;
    let bh = 0;
    if (u.role === 'Tank') { bw = 17 * scale; bh = 20 * scale; }
    else if (u.role === 'Melee') { bw = 10 * scale; bh = 16 * scale; }
    else { bw = 8 * scale; bh = 24 * scale; }
    const cy = yb - bh * 0.62 - 4;

    // gölge + taraf halkası (her modda)
    g.ellipse(px, groundY - 1, bw * 1.3, 3.2).fill({ color: 0x000000, alpha: 0.3 });
    g.ellipse(px, groundY - 1, bw * 1.35, 3.6).stroke({ width: 1.5, color: outline, alpha: 0.55 });

    // ---- gövde: sprite varsa sprite, yoksa prosedürel ----
    const t = this.tex.get(unitPath(abKey(u.age, u.branch), u.role));
    if (t) {
      let sp = this.unitSprites.get(u.id);
      if (!sp) {
        sp = new Sprite(t);
        sp.anchor.set(0.5, 1);
        this.spriteLayer.addChild(sp);
        this.unitSprites.set(u.id, sp);
      }
      if (sp.texture !== t) sp.texture = t;
      const targetH = (u.role === 'Tank' ? 46 : u.role === 'Melee' ? 38 : 50) * (1 + (u.age - 1) * 0.15) * growIn;
      const sc = targetH / t.height;
      sp.scale.set(dir * sc, sc);
      sp.x = x;
      sp.y = yb + 1;
      sp.tint = m.hitFlash > 0 ? 0xffb0b0 : 0xffffff;
    } else {
      const stale = this.unitSprites.get(u.id);
      if (stale) {
        stale.destroy();
        this.unitSprites.delete(u.id);
      }
      this.drawBody(u, x, cy, yb, groundY, bw, bh, scale, dir, haste, walking, phase, baseFill, outline, m);
    }

    // ---- kaplamalar (her modda gTop) ----
    if (u.role === 'Ranged' && justHit && u.cd === period - 1) {
      this.particles.push({
        x: x + dir * (bw + 8 * scale), y: cy - bh * 0.22,
        vx: dir * 420, vy: -30, ttl: 0.22, max: 0.22, r: 2.6 * scale, color: 0xbfe86a, grav: 160,
      });
    }
    if (haste) {
      for (let i = 0; i < 2; i++) {
        gt.moveTo(x - dir * (bw + 4 + i * 5), cy - 3 + i * 6)
          .lineTo(x - dir * (bw + 12 + i * 5), cy - 3 + i * 6)
          .stroke({ width: 2, color: 0xffe27a, alpha: 0.8 });
      }
    }
    if (invuln) {
      gt.circle(x, cy, Math.max(bw, bh) * 0.95).stroke({ width: 1.5, color: 0xffe27a, alpha: 0.6 + 0.3 * Math.sin(this.t * 10 + phase) });
    }
    const ratio = Math.max(0, u.hp / u.max_hp);
    const hw = Math.max(18, bw * 2);
    gt.roundRect(x - hw / 2, cy - bh * 0.62 - 9, hw, 3.5, 2).fill({ color: 0x0c1524, alpha: 0.9 });
    gt.roundRect(x - hw / 2, cy - bh * 0.62 - 9, hw * ratio, 3.5, 2).fill(ratio > 0.4 ? 0x62d962 : 0xe0a545);
  }

  /** Prosedürel gövde (sprite yoksa). */
  private drawBody(
    u: UnitSnap, x: number, cy: number, _yb: number, groundY: number,
    bw: number, bh: number, scale: number, dir: number,
    haste: boolean, walking: boolean, phase: number, baseFill: number, outline: number, m: UnitMeta,
  ) {
    const g = this.g;
    const fill = m.hitFlash > 0 ? 0xffffff : baseFill;
    for (let i = 0; i < 2; i++) {
      const sway = Math.sin(this.t * (haste ? 24 : 14) + phase + i * Math.PI) * (walking ? 4 : 1) * scale;
      const lx = x + (i === 0 ? -bw * 0.45 : bw * 0.45);
      g.moveTo(lx, cy + bh * 0.3)
        .lineTo(lx + sway, groundY - 1)
        .stroke({ width: 2.5 * scale, color: darken(baseFill, 0.6) });
    }
    if (u.role === 'Tank') {
      g.ellipse(x, cy, bw, bh * 0.52).fill(fill).stroke({ width: 2.5, color: outline });
      for (const [r, oy] of [[0.72, 0.1], [0.5, 0.22]] as const) {
        const a0 = Math.PI * 1.15;
        g.moveTo(x + Math.cos(a0) * bw * r, cy + bh * oy + Math.sin(a0) * bw * r)
          .arc(x, cy + bh * oy, bw * r, a0, Math.PI * 1.85)
          .stroke({ width: 1.8, color: darken(baseFill, 0.55) });
      }
    } else if (u.role === 'Melee') {
      g.ellipse(x, cy, bw, bh * 0.55).fill(fill).stroke({ width: 2.2, color: outline });
      const cx = x + dir * bw * 1.05;
      g.poly([cx, cy - 5 * scale, cx + dir * 7 * scale, cy - 2 * scale, cx, cy + 1 * scale]).fill(outline);
      g.poly([cx, cy + 2 * scale, cx + dir * 6 * scale, cy + 5 * scale, cx, cy + 7 * scale]).fill(outline);
    } else {
      g.ellipse(x, cy, bw, bh * 0.55).fill(fill).stroke({ width: 2.2, color: outline });
      for (let i = 0; i < 3; i++) {
        const sy = cy - bh * 0.5 + i * bh * 0.3;
        g.poly([x - dir * bw * 0.7, sy, x - dir * (bw * 0.7 + 6 * scale), sy + 3, x - dir * bw * 0.7, sy + 5]).fill({ color: darken(baseFill, 0.7) });
      }
      g.moveTo(x + dir * bw * 0.7, cy - bh * 0.18)
        .lineTo(x + dir * (bw + 7 * scale), cy - bh * 0.22)
        .stroke({ width: 2.6 * scale, color: darken(baseFill, 0.8) });
    }
    const ex = x + dir * bw * 0.45;
    const ey = cy - bh * 0.18;
    g.circle(ex, ey, 3.4 * scale).fill(0xf2f7ff);
    g.circle(ex + dir * 1.2 * scale, ey, 1.6 * scale).fill(0x101820);
  }
}
