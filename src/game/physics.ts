// Física da bola de tênis de mesa: gravidade, arrasto, efeito Magnus, quique com atrito e spin,
// rede (fita e corpo) e chão. Unidades em metros, segundos e rad/s.
// Convenção: mesa centrada na origem, comprimento no eixo Z. Jogador 0 do lado z > 0, jogador 1 do lado z < 0.

export interface V3 { x: number; y: number; z: number }
export interface Ball { p: V3; v: V3; w: V3 }

export const TABLE = { L: 2.74, W: 1.525, H: 0.76, HL: 1.37, HW: 0.7625, NET_H: 0.1525, NET_OUT: 0.1525 };
export const R = 0.02;
export const G = 9.81;
const KD = 0.11;       // arrasto: a = -KD |v| v
const KM = 0.0012;     // Magnus: a = KM (w × v)
const SPIN_DECAY = 0.15;
const E_TABLE = 0.89;
const MU_TABLE = 0.28;

export type BallEvent =
  | { type: 'table'; side: 0 | 1; x: number; z: number; speed: number }
  | { type: 'net'; cord: boolean }
  | { type: 'floor' };

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const cloneBall = (b: Ball): Ball => ({ p: { ...b.p }, v: { ...b.v }, w: { ...b.w } });
export const sideOfZ = (z: number): 0 | 1 => (z >= 0 ? 0 : 1);
/** Sinal do lado do jogador: jogador 0 → +1 (z positivo), jogador 1 → -1. */
export const sideSign = (i: 0 | 1) => (i === 0 ? 1 : -1);
export const speedOf = (v: V3) => Math.hypot(v.x, v.y, v.z);

export function onTable(x: number, z: number, margin = 0) {
  return Math.abs(x) <= TABLE.HW + margin && Math.abs(z) <= TABLE.HL + margin;
}

/** Spin para uma direção de viagem horizontal: top > 0 = topspin, top < 0 = backspin; side > 0 curva para a direita de quem bate. */
export function spinFor(dir: V3, top: number, side: number): V3 {
  const len = Math.hypot(dir.x, dir.z) || 1;
  const dx = dir.x / len, dz = dir.z / len;
  // eixo do topspin = up × d = (dz, 0, -dx)
  return { x: dz * top, y: -side, z: -dx * top };
}

/** Componente de topspin (positivo) ou backspin (negativo) relativo à direção da bola. */
export function topspinOf(b: Ball): number {
  const len = Math.hypot(b.v.x, b.v.z) || 1;
  const dx = b.v.x / len, dz = b.v.z / len;
  return b.w.x * dz - b.w.z * dx;
}

function bounceTable(b: Ball) {
  const vy = b.v.y;
  b.v.y = -E_TABLE * vy;
  const ux = b.v.x + R * b.w.z;
  const uz = b.v.z - R * b.w.x;
  const um = Math.hypot(ux, uz);
  if (um > 1e-6) {
    let k = 0.4; // fração que leva ao rolamento (casca esférica)
    const maxDv = MU_TABLE * (1 + E_TABLE) * Math.abs(vy);
    if (k * um > maxDv) k = maxDv / um;
    const dvx = -k * ux, dvz = -k * uz;
    b.v.x += dvx; b.v.z += dvz;
    b.w.x += (1.5 / R) * -dvz;
    b.w.z += (1.5 / R) * dvx;
  }
}

/** Avança a bola dt segundos. Retorna eventos de colisão em `out`. */
export function stepBall(b: Ball, dt: number, out?: BallEvent[], rand: () => number = Math.random) {
  const { p, v, w } = b;
  const sp = Math.hypot(v.x, v.y, v.z);
  const ax = -KD * sp * v.x + KM * (w.y * v.z - w.z * v.y);
  const ay = -G - KD * sp * v.y + KM * (w.z * v.x - w.x * v.z);
  const az = -KD * sp * v.z + KM * (w.x * v.y - w.y * v.x);
  v.x += ax * dt; v.y += ay * dt; v.z += az * dt;
  const decay = Math.exp(-SPIN_DECAY * dt);
  w.x *= decay; w.y *= decay; w.z *= decay;
  const pz = p.z;
  p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;

  // rede
  const crossed = (pz > 0) !== (p.z > 0) || Math.abs(p.z) < R;
  if (crossed && Math.abs(p.x) <= TABLE.HW + TABLE.NET_OUT && p.y - R < TABLE.H + TABLE.NET_H && p.y > TABLE.H - 0.02) {
    const fromSign = pz >= 0 ? 1 : -1;
    if (p.y > TABLE.H + TABLE.NET_H - R * 0.6) {
      // fita: a bola perde velocidade e pode passar ou voltar
      v.y = Math.abs(v.y) * 0.35 + 0.35;
      v.x *= 0.8;
      if (rand() < 0.55) { v.z *= 0.35; p.z = -fromSign * (R + 0.002); }
      else { v.z *= -0.25; p.z = fromSign * (R + 0.002); }
      out?.push({ type: 'net', cord: true });
    } else {
      p.z = fromSign * (R + 0.002);
      v.z = -v.z * 0.12; v.x *= 0.4; v.y *= 0.4;
      w.x *= 0.3; w.y *= 0.3; w.z *= 0.3;
      out?.push({ type: 'net', cord: false });
    }
  }

  // mesa
  if (v.y < 0 && p.y - R <= TABLE.H && p.y > TABLE.H - 0.06 && Math.abs(p.x) <= TABLE.HW + R * 0.5 && Math.abs(p.z) <= TABLE.HL + R * 0.5) {
    const speed = Math.abs(v.y);
    p.y = TABLE.H + R;
    bounceTable(b);
    out?.push({ type: 'table', side: sideOfZ(p.z), x: p.x, z: p.z, speed });
  }

  // chão
  if (p.y < R) {
    p.y = R;
    if (v.y < 0) {
      const hard = v.y < -0.4;
      v.y = -v.y * 0.6; v.x *= 0.8; v.z *= 0.8;
      if (hard) out?.push({ type: 'floor' });
    }
  }
}

const SOLVE_DT = 1 / 240;

/** Voo livre (sem mesa) até cair na altura da mesa do lado de `targetSign`. */
function flyToTableHeight(p0: V3, v0: V3, w0: V3, targetSign: number, maxT: number) {
  const b: Ball = { p: { ...p0 }, v: { ...v0 }, w: { ...w0 } };
  let t = 0, netY = Infinity, prevZ = b.p.z;
  while (t < maxT) {
    // sem colisões: só a dinâmica do ar
    const { p, v, w } = b;
    const sp = Math.hypot(v.x, v.y, v.z);
    v.x += (-KD * sp * v.x + KM * (w.y * v.z - w.z * v.y)) * SOLVE_DT;
    v.y += (-G - KD * sp * v.y + KM * (w.z * v.x - w.x * v.z)) * SOLVE_DT;
    v.z += (-KD * sp * v.z + KM * (w.x * v.y - w.y * v.x)) * SOLVE_DT;
    const d = Math.exp(-SPIN_DECAY * SOLVE_DT);
    w.x *= d; w.y *= d; w.z *= d;
    prevZ = p.z;
    p.x += v.x * SOLVE_DT; p.y += v.y * SOLVE_DT; p.z += v.z * SOLVE_DT;
    t += SOLVE_DT;
    if ((prevZ > 0) !== (p.z > 0)) netY = Math.min(netY, p.y);
    if (v.y < 0 && p.y <= TABLE.H + R && Math.sign(p.z) === targetSign) return { x: p.x, z: p.z, t, netY };
    if (p.y < 0) return null;
  }
  return null;
}

/**
 * Solver inverso: encontra a velocidade inicial que leva a bola de p0 até (tx, tz) na mesa
 * com o spin dado, em tempo próximo de T0, passando por cima da rede com folga `clear`.
 */
export function solveShot(p0: V3, tx: number, tz: number, w: V3, T0: number, clear = 0.025): { v: V3; T: number } {
  let T = Math.max(0.04, T0);
  const sign = Math.sign(tz) || 1;
  const crossesNet = Math.sign(p0.z) !== sign;
  let best: V3 = { x: 0, y: 0, z: 0 };
  for (let attempt = 0; attempt < 14; attempt++) {
    const v: V3 = { x: (tx - p0.x) / T, y: (TABLE.H + R - p0.y + 0.5 * G * T * T) / T, z: (tz - p0.z) / T };
    for (let it = 0; it < 10; it++) {
      const r = flyToTableHeight(p0, v, w, sign, T * 3 + 1);
      if (!r) { v.y += 0.5; continue; }
      const ex = tx - r.x, ez = tz - r.z;
      if (Math.abs(ex) < 0.004 && Math.abs(ez) < 0.004 && Math.abs(r.t - T) < 0.01) break;
      v.x += (ex / r.t) * 0.9;
      v.z += (ez / r.t) * 0.9;
      v.y += (T - r.t) * G * 0.45;
    }
    best = v;
    if (!crossesNet) return { v, T };
    const r = flyToTableHeight(p0, v, w, sign, T * 3 + 1);
    if (r && r.netY > TABLE.H + TABLE.NET_H + R + clear) return { v, T };
    T *= 1.09;
  }
  return { v: best, T };
}

/** Simula com colisões até o primeiro evento que satisfaz `stop`, ou até maxT. */
export function simulate(b0: Ball, maxT: number, stop: (b: Ball, ev: BallEvent[], t: number) => boolean, dt = SOLVE_DT) {
  const b = cloneBall(b0);
  const ev: BallEvent[] = [];
  let t = 0;
  const rand = () => 0.5;
  while (t < maxT) {
    ev.length = 0;
    stepBall(b, dt, ev, rand);
    t += dt;
    if (stop(b, ev, t)) return { b, t, ev: [...ev] };
  }
  return null;
}

/**
 * Saque: a bola precisa quicar primeiro do lado de quem saca e depois do outro lado.
 * Procura o ponto do primeiro quique que leva o segundo quique até (tx, tz).
 */
export function solveServe(p0: V3, tx: number, tz: number, w: V3, speedK = 1): { v: V3 } {
  const own = Math.sign(p0.z) || 1;
  const trial = (d: number, T1: number, ax: number) => {
    const s = solveShot(p0, ax, own * TABLE.HL * d, w, T1 / speedK, 0);
    const b: Ball = { p: { ...p0 }, v: { ...s.v }, w: { ...w } };
    const sides: number[] = [];
    let netHit = false, pz = b.p.z, netY = Infinity;
    const r = simulate(b, 3, (bb, ev) => {
      for (const e of ev) {
        if (e.type === 'table') sides.push(e.side);
        if (e.type === 'net') netHit = true;
      }
      if ((pz > 0) !== (bb.p.z > 0)) netY = bb.p.y;
      pz = bb.p.z;
      return sides.length >= 2 || bb.p.y < TABLE.H - 0.1;
    });
    if (netY < TABLE.H + TABLE.NET_H + R + 0.025) netHit = true;
    const ownIdx = own > 0 ? 0 : 1;
    const ok = !!r && !netHit && sides.length === 2 && sides[0] === ownIdx && sides[1] !== ownIdx;
    const err = ok ? Math.hypot(tx - r!.b.p.x, tz - r!.b.p.z) : Infinity;
    return { v: s.v, ok, err, land: r?.b.p };
  };
  const search = (tx2: number, tz2: number) => {
    let bestLocal: { d: number; T1: number; ax: number; res: ReturnType<typeof trial> } | null = null;
    for (const f of [0.15, 0.35, 0.55]) {
      const ax0 = p0.x + (tx2 - p0.x) * f;
      for (let d = 0.35; d <= 0.96; d += 0.05) {
        for (let T1 = 0.05; T1 <= 0.5; T1 += 0.03) {
          const res = trial(d, T1, ax0);
          if (!bestLocal || res.err < bestLocal.res.err) bestLocal = { d, T1, ax: ax0, res };
        }
      }
    }
    return bestLocal!;
  };
  let tgtX = tx, tgtZ = tz;
  let best = search(tgtX, tgtZ);
  for (let k = 0; k < 3 && !best.res.ok; k++) {
    // plano B: alvo mais central e mais fundo
    tgtX *= 0.6;
    tgtZ = -own * Math.min(TABLE.HL * 0.85, Math.abs(tgtZ) * 1.3);
    best = search(tgtX, tgtZ);
  }
  let ax = best.ax;
  // refino lateral e de profundidade
  for (let it = 0; it < 4 && best.res.ok && best.res.land; it++) {
    ax += (tgtX - best.res.land.x) * 0.45;
    const dz = (tgtZ - best.res.land.z) * -own; // > 0 = mais longe
    const d = Math.max(0.2, Math.min(0.97, best.d - dz * 0.25));
    const res = trial(d, best.T1, ax);
    if (res.err <= best.res.err) best = { d, T1: best.T1, ax, res };
  }
  return { v: best.res.v };
}

/** Prevê quando e onde a bola cruza o plano z = zPlane indo na direção de `dirSign`, respeitando quiques. */
export function predictCross(b0: Ball, zPlane: number, maxT = 2.5) {
  const dir = Math.sign(zPlane) || 1;
  let prevZ = b0.p.z;
  return simulate(b0, maxT, (b) => {
    const hit = (prevZ - zPlane) * dir <= 0 && (b.p.z - zPlane) * dir >= 0;
    prevZ = b.p.z;
    return hit || b.p.y < 0.05;
  }, 1 / 120);
}
