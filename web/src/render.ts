// Placeholder-geometri render katmanı. Sim'i sadece okur (GDD 13).
// Siluet dili: tank geniş, hücum kompakt, menzil ince/uzun (GDD 11).

import { Application, Container, Graphics } from 'pixi.js';
import type { SimSnap, UnitSnap, Fx } from './types';
import { LANE_LEN, SUDDEN_DEATH_TICK } from './types';

const P0_OUTLINE = 0x35e0b0;
const P1_OUTLINE = 0xff5c5c;

// dal renk aileleri: çağ ilerledikçe doygunlaşır (GDD 11)
function unitFill(age: number, branch: string | null): number {
  if (age <= 1) return 0x4a6a8f; // Sular: soluk mavi-gri
  const A: Record<number, number> = { 2: 0xb8862f, 3: 0xd49a26, 4: 0xf0a81c }; // A: amber
  const B: Record<number, number> = { 2: 0x7a5cb8, 3: 0x8a54d4, 4: 0x9a48f0 }; // B: mor
  return (branch === 'A' ? A : B)[age] ?? 0x4a6a8f;
}

interface Flash { from: number; to: number; ttl: number; color: number }

export class Renderer {
  private app = new Application();
  private world = new Container();
  private g = new Graphics();
  private flashes: Flash[] = [];
  private shake = 0;
  private redPulse = 0;
  private ready = false;

  async init(host: HTMLElement) {
    await this.app.init({ background: 0x0b1220, resizeTo: host, antialias: true });
    host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.world);
    this.world.addChild(this.g);
    this.ready = true;
  }

  /** fx listesi her tick'te bir kez işlenir (main bunun tekilliğini sağlar). */
  consumeFx(fx: Fx[]) {
    for (const f of fx) {
      if ('Aoe' in f) this.flashes.push({ from: f.Aoe.from, to: f.Aoe.to, ttl: 0.45, color: 0xffb454 });
      if ('AgeUp' in f) this.shake = 0.5;
      if ('SdPulse' in f) this.redPulse = 0.4;
      if ('Die' in f) this.flashes.push({ from: f.Die.x - 150, to: f.Die.x + 150, ttl: 0.25, color: 0xffffff });
    }
  }

  draw(s: SimSnap, dt: number) {
    if (!this.ready) return;
    const w = this.app.renderer.width / this.app.renderer.resolution;
    const h = this.app.renderer.height / this.app.renderer.resolution;
    const margin = Math.max(30, w * 0.05);
    const groundY = h * 0.66;
    const toPx = (x: number) => margin + (x / LANE_LEN) * (w - 2 * margin);

    this.shake = Math.max(0, this.shake - dt);
    this.redPulse = Math.max(0, this.redPulse - dt);
    this.world.x = this.shake > 0 ? (Math.random() - 0.5) * 14 * this.shake : 0;
    this.world.y = this.shake > 0 ? (Math.random() - 0.5) * 8 * this.shake : 0;

    const g = this.g;
    g.clear();

    // zemin
    g.moveTo(0, groundY + 1).lineTo(w, groundY + 1).stroke({ width: 2, color: 0x22344f });

    // sudden death kızıl teli
    if (s.tick >= SUDDEN_DEATH_TICK || this.redPulse > 0) {
      const a = 0.06 + this.redPulse * 0.5;
      g.rect(0, 0, w, h).fill({ color: 0xff2b2b, alpha: Math.min(0.45, a) });
    }

    // yuvalar (üsler)
    for (const p of [0, 1] as const) {
      const ps = s.players[p];
      const bx = toPx(p === 0 ? 0 : LANE_LEN);
      const morphing = ps.morph_until > s.tick;
      const t = performance.now() / 1000;
      const wobble = morphing ? 1 + 0.12 * Math.sin(t * 18) : 1 + 0.02 * Math.sin(t * 2 + p);
      const rw = (34 + ps.age * 7) * wobble;
      const rh = (52 + ps.age * 9) * wobble;
      const fill = unitFill(ps.age, ps.branch);
      const outline = p === 0 ? P0_OUTLINE : P1_OUTLINE;
      g.ellipse(bx, groundY - rh / 2, rw, rh / 2)
        .fill({ color: fill, alpha: morphing ? 0.55 : 0.95 })
        .stroke({ width: 3, color: outline });
      if (morphing) {
        // koza halkası
        const prog = 1 - Math.max(0, ps.morph_until - s.tick) / 60;
        g.arc(bx, groundY - rh / 2, rw + 10, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2)
          .stroke({ width: 4, color: 0xb18cff });
      }
      // dokunulmazlık (Kabuk Kapanışı) aurası
      if (ps.invuln_until > s.tick) {
        g.ellipse(bx, groundY - rh / 2, rw + 16, rh / 2 + 12).stroke({ width: 2, color: 0xffe27a, alpha: 0.8 });
      }
    }

    // birimler
    const stackCount = new Map<number, number>();
    for (const u of s.units) {
      const bucket = Math.round(u.x / 420);
      const n = stackCount.get(bucket) ?? 0;
      stackCount.set(bucket, n + 1);
      this.drawUnit(g, u, toPx(u.x), groundY - n * 6, s);
    }

    // alan efekti flaşları
    for (const f of this.flashes) {
      f.ttl -= dt;
      if (f.ttl <= 0) continue;
      g.rect(toPx(f.from), groundY - 90, toPx(f.to) - toPx(f.from), 90)
        .fill({ color: f.color, alpha: f.ttl * 0.7 });
    }
    this.flashes = this.flashes.filter((f) => f.ttl > 0);
  }

  private drawUnit(g: Graphics, u: UnitSnap, px: number, gy: number, s: SimSnap) {
    const scale = 1 + (u.age - 1) * 0.16;
    const outline = u.owner === 0 ? P0_OUTLINE : P1_OUTLINE;
    const fill = unitFill(u.age, u.branch);
    const dir = u.owner === 0 ? 1 : -1;
    const haste = s.players[u.owner].haste_until > s.tick;
    const invuln = s.players[u.owner].invuln_until > s.tick;

    let uw = 0;
    let uh = 0;
    if (u.role === 'Tank') { uw = 30 * scale; uh = 22 * scale; }
    else if (u.role === 'Melee') { uw = 16 * scale; uh = 18 * scale; }
    else { uw = 10 * scale; uh = 30 * scale; }

    const x0 = px - uw / 2;
    const y0 = gy - uh;
    g.roundRect(x0, y0, uw, uh, 4).fill(fill).stroke({ width: 2, color: outline });
    // yön ibresi (oyuncu/rakip ayrımı renk değil yön + outline — GDD 11)
    g.moveTo(px + (dir * uw) / 2, y0 + uh * 0.35)
      .lineTo(px + dir * (uw / 2 + 7 * scale), y0 + uh * 0.5)
      .lineTo(px + (dir * uw) / 2, y0 + uh * 0.65)
      .fill(outline);
    if (haste) {
      g.moveTo(px - dir * (uw / 2 + 4), y0 + uh * 0.5)
        .lineTo(px - dir * (uw / 2 + 12), y0 + uh * 0.5)
        .stroke({ width: 2, color: 0xffe27a });
    }
    if (invuln) {
      g.circle(px, y0 + uh / 2, Math.max(uw, uh) * 0.75).stroke({ width: 1.5, color: 0xffe27a, alpha: 0.7 });
    }
    // HP çubuğu
    const ratio = Math.max(0, u.hp / u.max_hp);
    g.rect(x0, y0 - 7, uw, 3.5).fill(0x223449);
    g.rect(x0, y0 - 7, uw * ratio, 3.5).fill(ratio > 0.4 ? 0x62d962 : 0xe0a545);
  }
}
