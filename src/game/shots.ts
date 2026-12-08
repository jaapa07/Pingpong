// Golpes: transforma a intenção (tipo, mira, timing) em velocidade e spin da bola.
import type { Attrs } from '../data/content';
import { solveServe, solveShot, spinFor, topspinOf, TABLE, type Ball, type V3 } from './physics';
import type { Pid } from './rules';

export type ShotType = 'topspin' | 'corte' | 'smash' | 'bloqueio' | 'flick';
export type ServeType = 'rapido' | 'curto' | 'lateral';

export const SHOT_LABEL: Record<ShotType, string> = {
  topspin: 'TOPSPIN', corte: 'CORTE', smash: 'SMASH', bloqueio: 'BLOQUEIO', flick: 'FLICK',
};
export const SERVE_LABEL: Record<ServeType, string> = {
  rapido: 'SAQUE RÁPIDO', curto: 'SAQUE CURTO', lateral: 'SAQUE COM EFEITO',
};

/** Último golpe calculado (diagnóstico). */
export const shotDebug: { last: unknown } = { last: null };

export interface ShotIntent {
  type: ShotType;
  aimX: number;      // -1 (esquerda de quem bate) .. 1 (direita)
  aimDepth: number;  // -1 curta .. 1 longa
  timing: number;    // 0..1 (1 = perfeito)
  stretch: number;   // 0..1 (1 = no limite do alcance)
  /** Pressão sobre quem bate (0..1): bola rápida, com muito efeito ou que obrigou a correr. */
  pressure?: number;
}

export interface ShotResult {
  v: V3;
  w: V3;
  quality: number;   // 0..1 (para a interface)
  risk: number;      // erro aplicado (para a interface)
  speedKmh: number;
}

/** Normal aproximada (Box–Muller). */
export function gauss(rand: () => number) {
  const u = Math.max(1e-9, rand()), v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const a01 = (v: number) => Math.max(0, Math.min(1, (v - 20) / 79));

interface Profile { speed: number; top: number; depth: [number, number]; err: number; clear: number }

const PROFILES: Record<ShotType, Profile> = {
  topspin: { speed: 10.5, top: 260, depth: [0.55, 0.9], err: 0.075, clear: 0.05 },
  corte: { speed: 5.2, top: -190, depth: [0.3, 0.88], err: 0.055, clear: 0.03 },
  smash: { speed: 17, top: 60, depth: [0.6, 0.9], err: 0.11, clear: 0.02 },
  bloqueio: { speed: 6.5, top: 40, depth: [0.45, 0.86], err: 0.06, clear: 0.03 },
  flick: { speed: 8.2, top: 150, depth: [0.5, 0.88], err: 0.09, clear: 0.04 },
};

/**
 * Calcula a rebatida. `hitter` define o lado: a bola vai para o lado oposto.
 * O erro cresce com timing ruim, esticada, bola difícil (spin/velocidade), golpe errado para a bola e controle baixo.
 */
export function planShot(ball: Ball, hitter: Pid, intent: ShotIntent, attrs: Attrs, rand: () => number, errMul = 1): ShotResult {
  const prof = PROFILES[intent.type];
  const fwd = hitter === 0 ? -1 : 1;           // direção para o lado do adversário
  const right = hitter === 0 ? 1 : -1;         // +x é a direita do jogador 0
  const contactH = ball.p.y - TABLE.H;
  const incomingTop = topspinOf(ball);         // spin relativo à direção da bola que chega
  const inSpeed = Math.hypot(ball.v.x, ball.v.y, ball.v.z);

  // alvo
  const depthT = (intent.aimDepth + 1) / 2;
  let tz = fwd * (TABLE.HL * (prof.depth[0] + (prof.depth[1] - prof.depth[0]) * depthT));
  let tx = right * intent.aimX * TABLE.HW * 0.82;

  // risco
  let err = prof.err;
  err += (1 - intent.timing) * 0.2;
  err += intent.stretch * intent.stretch * 0.12;
  err *= 1.25 - 0.55 * a01(attrs.controle);
  let biasDepth = 0;   // + = longa demais, - = curta / rede
  let biasLift = 0;
  const heavyTop = Math.max(0, incomingTop) / 300;
  const heavyBack = Math.max(0, -incomingTop) / 300;
  switch (intent.type) {
    case 'corte':
      err += heavyTop * 0.1;               // cortar bola com topspin: sobe
      biasLift += heavyTop * 0.6;
      break;
    case 'bloqueio':
      biasLift += heavyTop * 0.5 * (1 - intent.timing * 0.6);
      biasLift -= heavyBack * 0.8;         // bloquear backspin: cai na rede
      err += heavyBack * 0.12;
      break;
    case 'smash':
      if (contactH < 0.22) { err += (0.22 - contactH) * 1.3; biasLift -= (0.22 - contactH) * 3; }
      err += heavyBack * 0.15;
      break;
    case 'topspin':
      err += heavyBack * 0.06 * (1 - a01(attrs.efeito));
      if (contactH < 0) err += -contactH * 0.4;
      break;
    case 'flick':
      err += Math.max(0, inSpeed - 7) * 0.02;
      break;
  }
  err *= errMul;
  // a pressão vale para todos (inclusive a CPU mais forte): é o que decide os ralis longos
  err += (intent.pressure ?? 0) * 0.09 * (1.25 - 0.6 * a01(attrs.reflexo));
  tx += gauss(rand) * err * 1.1;
  tz += fwd * (gauss(rand) * err * 0.9 + biasDepth);

  // velocidade e spin
  const pace = prof.speed * (0.72 + 0.45 * a01(attrs.forca)) * (0.85 + 0.15 * intent.timing);
  const top = prof.top * (0.6 + 0.6 * a01(attrs.efeito)) * (intent.type === 'bloqueio' ? 1 : 0.8 + 0.2 * intent.timing);
  const side = intent.type === 'topspin' ? intent.aimX * 40 : 0;
  const dir = { x: tx - ball.p.x, y: 0, z: tz - ball.p.z };
  const dist = Math.hypot(dir.x, dir.z);
  let w = spinFor(dir, top, side * right);
  if (intent.type === 'bloqueio') {
    // o bloqueio devolve parte do spin que veio
    w = spinFor(dir, top - incomingTop * 0.25, 0);
  }
  const { v } = solveShot(ball.p, tx, tz, w, dist / pace, prof.clear + (1 - err) * 0.03);
  // erro vertical: pode mandar na rede ou para fora
  const lift = gauss(rand) * err * 0.5 + biasLift * 0.3;
  v.y += lift;
  v.x += gauss(rand) * err * 0.2;
  const speedKmh = Math.hypot(v.x, v.y, v.z) * 3.6;
  const quality = Math.max(0, Math.min(1, 1 - err * 3));
  shotDebug.last = { type: intent.type, timing: +intent.timing.toFixed(2), stretch: +intent.stretch.toFixed(2), err: +err.toFixed(3), from: [+ball.p.x.toFixed(2), +(ball.p.y - TABLE.H).toFixed(2), +ball.p.z.toFixed(2)], tgt: [+tx.toFixed(2), +tz.toFixed(2)], inTop: Math.round(incomingTop), lift: +lift.toFixed(2) };
  return { v, w, quality, risk: err, speedKmh };
}

/** Ponto da mesa adversária para onde a mira aponta (sem o erro do golpe). Usado pelo marcador de mira. */
export function aimPoint(hitter: Pid, type: ShotType | ServeType, aimX: number, aimDepth: number): { x: number; z: number } {
  const fwd = hitter === 0 ? -1 : 1, right = hitter === 0 ? 1 : -1;
  const t = (aimDepth + 1) / 2;
  if (type === 'rapido' || type === 'curto' || type === 'lateral') {
    const depth = type === 'rapido' ? 0.85 + 0.12 * t : type === 'curto' ? 0.42 + 0.16 * t : 0.55 + 0.35 * t;
    return { x: right * aimX * TABLE.HW * 0.75, z: fwd * TABLE.HL * depth };
  }
  const prof = PROFILES[type];
  return { x: right * aimX * TABLE.HW * 0.82, z: fwd * TABLE.HL * (prof.depth[0] + (prof.depth[1] - prof.depth[0]) * t) };
}

export interface ServeIntent { type: ServeType; aimX: number; aimDepth: number; timing: number }

export function planServe(p: V3, server: Pid, intent: ServeIntent, attrs: Attrs, rand: () => number, errMul = 1): ShotResult {
  const fwd = server === 0 ? -1 : 1;
  const right = server === 0 ? 1 : -1;
  let depth: number, top: number, side: number, speedK: number;
  switch (intent.type) {
    case 'rapido': depth = 0.85 + 0.12 * (intent.aimDepth + 1) / 2; top = 160; side = 0; speedK = 1.4; break;
    case 'curto': depth = 0.42 + 0.16 * (intent.aimDepth + 1) / 2; top = -210; side = 30; speedK = 0.85; break;
    default: depth = 0.55 + 0.35 * (intent.aimDepth + 1) / 2; top = 40; side = 220; speedK = 1.05; break;
  }
  const sp = 0.6 + 0.6 * a01(attrs.efeito);
  let err = (0.035 + (1 - intent.timing) * 0.1) * (1.2 - 0.5 * a01(attrs.controle)) * errMul;
  let tx = right * intent.aimX * TABLE.HW * 0.75 + gauss(rand) * err;
  let tz = fwd * TABLE.HL * depth + fwd * gauss(rand) * err * 1.2;
  const w = spinFor({ x: tx - p.x, y: 0, z: tz - p.z }, top * sp, side * sp * right);
  const { v } = solveServe(p, tx, tz, w, speedK * (0.85 + 0.3 * a01(attrs.forca)));
  v.y += gauss(rand) * err * 0.25;
  return { v, w, quality: 1 - err * 4, risk: err, speedKmh: Math.hypot(v.x, v.y, v.z) * 3.6 };
}
