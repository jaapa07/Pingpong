import { describe, it, expect } from 'vitest';
import { solveShot, solveServe, simulate, spinFor, stepBall, topspinOf, TABLE, R, type Ball, type BallEvent } from '../src/game/physics';

function landing(b: Ball) {
  const r = simulate(b, 4, (_bb, ev) => ev.some((e) => e.type === 'table' || e.type === 'net' || e.type === 'floor'));
  return r;
}

describe('física', () => {
  it('solver acerta o alvo com topspin e backspin', () => {
    for (const top of [250, 0, -180]) {
      const p0 = { x: 0.2, y: TABLE.H + 0.25, z: 1.7 };
      const tx = -0.4, tz = -1.0;
      const w = spinFor({ x: tx - p0.x, y: 0, z: tz - p0.z }, top, 0);
      const { v } = solveShot(p0, tx, tz, w, 0.5);
      const r = landing({ p: { ...p0 }, v, w: { ...w } })!;
      const e = r.ev.find((x) => x.type === 'table') as Extract<BallEvent, { type: 'table' }>;
      expect(e).toBeTruthy();
      expect(Math.abs(e.x - tx)).toBeLessThan(0.03);
      expect(Math.abs(e.z - tz)).toBeLessThan(0.03);
    }
  });

  it('bola baixa atrás da mesa ainda passa a rede', () => {
    const p0 = { x: 0, y: TABLE.H - 0.1, z: 2.0 };
    const w = spinFor({ x: 0, y: 0, z: -1 }, 200, 0);
    const { v } = solveShot(p0, 0, -1.1, w, 0.4);
    const r = landing({ p: { ...p0 }, v, w: { ...w } })!;
    expect(r.ev[0].type).toBe('table');
  });

  it('topspin acelera e backspin freia no quique', () => {
    const mk = (top: number): Ball => ({ p: { x: 0, y: TABLE.H + 0.3, z: 0.5 }, v: { x: 0, y: -2, z: -5 }, w: spinFor({ x: 0, y: 0, z: -1 }, top, 0) });
    const after = (b: Ball) => { for (let i = 0; i < 400; i++) { const ev: BallEvent[] = []; stepBall(b, 1 / 240, ev); if (ev.length) return b.v.z; } return 0; };
    const top = after(mk(300)), back = after(mk(-300));
    expect(top).toBeLessThan(back); // vz negativo: topspin mais rápido para frente
    expect(topspinOf(mk(300))).toBeGreaterThan(0);
  });

  it('saque quica dos dois lados e cai perto do alvo', () => {
    const p0 = { x: 0.3, y: TABLE.H + 0.18, z: TABLE.HL + 0.15 };
    const tx = -0.3, tz = -0.9;
    const w = spinFor({ x: tx - p0.x, y: 0, z: tz - p0.z }, -150, 40);
    const { v } = solveServe(p0, tx, tz, w);
    const b: Ball = { p: { ...p0 }, v, w: { ...w } };
    const bounces: Extract<BallEvent, { type: 'table' }>[] = [];
    simulate(b, 3, (_bb, ev) => { for (const e of ev) if (e.type === 'table') bounces.push(e); return bounces.length >= 2; });
    expect(bounces.length).toBe(2);
    expect(bounces[0].side).toBe(0);
    expect(bounces[1].side).toBe(1);
    expect(Math.abs(bounces[1].z - tz)).toBeLessThan(0.15);
    expect(R).toBeGreaterThan(0);
  });
});
