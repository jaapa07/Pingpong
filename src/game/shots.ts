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
  /** Força carregada segurando o botão (0 = toque rápido, seguro .. 1 = carga máxima, rápida e arriscada). Sem valor = neutra. */
  power?: number;
}

/**
 * Efeito da força carregada. Um toque deixa a bola segura, mas mais lenta (o adversário ataca mais fácil).
 * A carga máxima dá velocidade e efeito; o risco extra depende do timing e da bola: em bola fácil (alta, lenta, sem pressão)
 * e bem no tempo, quase não custa; em bola difícil ou fora do tempo, custa caro.
 */
export function powerEffect(power: number | undefined, timing = 1, easy = 1) {
  if (power === undefined) return { err: 1, pace: 1, spin: 1 };
  const p = Math.max(0, Math.min(1, power));
  return {
    err: 0.93 + p * (1.0 * Math.max(0, 0.88 - timing) + 0.35 * (1 - easy) - 0.06 * easy),
    pace: 0.8 + 0.55 * p,
    spin: 0.85 + 0.4 * p,
  };
}

export interface ShotResult {
  v: V3;
  w: V3;
  quality: number;   // 0..1 (para a interface)
  risk: number;      // erro aplicado (para a interface)
  speedKmh: number;
  /** Principal causa de erro deste golpe ('timing' = o timing foi o maior fator; '' = nada relevante). */
  cause: string;
}

/** Normal aproximada (Box–Muller). */
export function gauss(rand: () => number) {
  const u = Math.max(1e-9, rand()), v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const a01 = (v: number) => Math.max(0, Math.min(1, (v - 20) / 79));

/** Backspin (rad/s, medido no contato, depois do quique) que já conta como corte pesado. */
export const BACKSPIN_HEAVY = 90;

/** Mira lateral máxima (fração da meia-largura da mesa): perto da linha, mas com margem para o erro. */
export const AIM_X = 0.76;

/** Ajustes de equilíbrio (o simulador scripts/balance.ts varre estes valores). */
export const TUNE = {
  errK: 2.8,      // multiplica o erro base de cada golpe (define o tamanho médio do rali)
  timingK: 0.35,  // erro por timing ruim (quanto o timing separa o jogador bom do casual)
  pressK: 0.15,   // erro por pressão
  easySafe: 0.4,  // atacar bola fácil reduz o erro
  easyPace: 0.45, // ... e aumenta a velocidade
  topVsBack: 0.4,  // topspin contra corte pesado: precisa de efeito e timing
  latK: 0.85,     // quanto do erro vira desvio na mesa (o resto sai na altura: rede ou bola alta)
};

interface Profile { speed: number; top: number; depth: [number, number]; err: number; clear: number }

const PROFILES: Record<ShotType, Profile> = {
  topspin: { speed: 10.5, top: 260, depth: [0.55, 0.86], err: 0.075, clear: 0.05 },
  corte: { speed: 5.2, top: -190, depth: [0.3, 0.84], err: 0.055, clear: 0.03 },
  smash: { speed: 17, top: 60, depth: [0.6, 0.86], err: 0.11, clear: 0.02 },
  bloqueio: { speed: 6.5, top: 40, depth: [0.45, 0.84], err: 0.06, clear: 0.03 },
  flick: { speed: 8.2, top: 150, depth: [0.5, 0.84], err: 0.09, clear: 0.04 },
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
  let tx = right * intent.aimX * TABLE.HW * AIM_X;

  // risco
  const za = Math.abs(ball.p.z);
  const overTable = za < TABLE.HL - 0.05;          // bola curta: contato em cima da mesa
  const longBall = za > TABLE.HL + 0.3;
  const press = intent.pressure ?? 0;
  // bola "atacável": alta, lenta e sem pressão. Quem ataca bola fácil ganha velocidade e segurança (iniciativa).
  // (sem pressão = a bola veio no corpo, sem obrigar a correr: dá para escolher o ângulo)
  const easy = Math.min(1, Math.max(0, (contactH - 0.1) / 0.3)) * 0.35 + Math.min(1, Math.max(0, (9.5 - inSpeed) / 5)) * 0.35 + (1 - press) * 0.3;
  const attacking = intent.type === 'topspin' || intent.type === 'smash' || intent.type === 'flick';
  let err = prof.err * TUNE.errK;
  // causas do erro, para explicar ao jogador por que a bola saiu
  const causes: [number, string][] = [];
  const why = (w: number, msg: string) => { if (w > 0) causes.push([w, msg]); };
  err += (1 - intent.timing) * TUNE.timingK;
  why((1 - intent.timing) * TUNE.timingK, 'timing');
  err += intent.stretch * intent.stretch * 0.12;
  why(intent.stretch * intent.stretch * 0.12, 'Chegou esticado na bola');
  err *= 1.25 - 0.55 * a01(attrs.controle);
  let biasLift = 0;
  const heavyTop = Math.max(0, incomingTop) / 300;
  // o quique tira boa parte do backspin (um corte de -200 rad/s chega com -50 a -80): escala própria
  const heavyBack = Math.min(1.2, Math.max(0, -incomingTop) / BACKSPIN_HEAVY);
  // contra-golpes: cada golpe tem a bola certa e a bola errada
  switch (intent.type) {
    case 'corte':
      {
        // cortar topspin pesado perto da mesa: a bola sobe. Longe da mesa (o jogo do defensor) a bola já caiu e perdeu força.
        const near = Math.max(0.3, Math.min(1, 1 - (za - TABLE.HL - 0.3) / 0.9));
        err += heavyTop * 0.12 * near;
        biasLift += heavyTop * 0.6 * near;
        why(heavyTop * 0.3 * near, 'Corte em topspin pesado perto da mesa: a bola sobe');
      }
      if (heavyBack > 0.3) err *= 0.85;    // corte contra corte: seguro
      break;
    case 'bloqueio':
      err *= 1 - 0.45 * Math.min(1, heavyTop) * intent.timing; // bloquear topspin com bom timing: seguro
      biasLift += heavyTop * 0.5 * (1 - intent.timing * 0.6);
      biasLift -= heavyBack * 0.8;         // bloquear backspin: cai na rede
      err += heavyBack * 0.12;
      why(heavyBack * 0.36, 'Bloqueio em bola cortada cai na rede: use topspin ou corte');
      break;
    case 'smash':
      if (contactH < 0.22) { err += (0.22 - contactH) * 1.3; biasLift -= (0.22 - contactH) * 3; why((0.22 - contactH) * 2.2, 'Smash em bola baixa: espere a bola subir'); }
      err += heavyBack * 0.15;
      why(heavyBack * 0.15, 'Smash em bola cortada é arriscado');
      break;
    case 'topspin':
      err += heavyBack * TUNE.topVsBack * (1 - 0.5 * a01(attrs.efeito)); // levantar corte pesado exige efeito
      biasLift -= heavyBack * 0.6 * (1 - intent.timing);                   // ... e timing, senão vai na rede
      why(heavyBack * TUNE.topVsBack * (1 - 0.5 * a01(attrs.efeito)) + heavyBack * 0.18 * (1 - intent.timing), 'Topspin em corte pesado: precisa de bom timing e efeito');
      if (contactH < 0) { err += -contactH * 0.4; why(-contactH * 0.4, 'Bola baixa demais para o topspin'); }
      if (overTable) { err += 0.04; why(0.04, 'Topspin em bola curta: use o flick'); } // sem espaço para o braço
      break;
    case 'flick':
      err += Math.max(0, inSpeed - 7) * 0.02;
      why(Math.max(0, inSpeed - 7) * 0.02, 'Flick em bola rápida: bloqueie ou use topspin');
      if (overTable) err *= 0.7;           // o flick é o golpe da bola curta
      else { err += heavyBack * TUNE.topVsBack * 0.6 * (1 - 0.5 * a01(attrs.efeito)); why(heavyBack * 0.2, 'Flick em bola longa com corte: use o topspin'); } // um topspin pior
      if (longBall) { err += 0.09; why(0.09, 'Flick em bola longa: use o topspin'); }
      break;
  }
  if (attacking) err *= 1 - TUNE.easySafe * easy;
  const pw = powerEffect(intent.type === 'bloqueio' ? undefined : intent.power, intent.timing, easy);
  why(err * Math.max(0, pw.err - 1) * 2.2, 'Força máxima: a bola sai rápida, mas arrisca mais (segure menos)');
  err *= pw.err;
  err *= errMul;
  // a pressão vale para todos (inclusive a CPU mais forte): bola rápida, com efeito, corrida e rali longo
  err += press * TUNE.pressK * (1.25 - 0.6 * a01(attrs.reflexo));
  why(press * TUNE.pressK * (1.25 - 0.6 * a01(attrs.reflexo)), 'Sob pressão: bola rápida, com efeito ou você correu muito');
  // efeito lateral que chegou: a bola "sai de lado" da raquete se o timing não compensar
  const driftX = ball.w.y / 250 * 0.22 * (1 - 0.6 * intent.timing) * (intent.type === 'bloqueio' ? 1.3 : 1) * (1.2 - 0.6 * a01(attrs.efeito));
  why(Math.abs(driftX) * 0.8, 'O efeito lateral desviou a bola');
  tx += gauss(rand) * err * TUNE.latK + driftX;
  tz += fwd * (gauss(rand) * err * TUNE.latK * 0.85);

  // velocidade e spin
  let pace = prof.speed * (0.72 + 0.45 * a01(attrs.forca)) * (0.85 + 0.15 * intent.timing);
  if (attacking) pace *= 1 + TUNE.easyPace * easy - 0.12 * press;          // iniciativa
  if (intent.type === 'bloqueio') pace = (2.6 + 0.4 * inSpeed) * (0.85 + 0.15 * intent.timing); // bloqueio devolve a força que veio
  if (intent.type === 'flick' && overTable) pace *= 1.12;
  pace *= pw.pace;
  const top = pw.spin * prof.top * (0.6 + 0.6 * a01(attrs.efeito)) * (intent.type === 'bloqueio' ? 1 : 0.8 + 0.2 * intent.timing);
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
  causes.sort((a, b) => b[0] - a[0]);
  const cause = causes.length && causes[0][0] > 0.025 ? causes[0][1] : '';
  return { v, w, quality, risk: err, speedKmh, cause };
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
  return { x: right * aimX * TABLE.HW * AIM_X, z: fwd * TABLE.HL * (prof.depth[0] + (prof.depth[1] - prof.depth[0]) * t) };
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
  return { v, w, quality: 1 - err * 4, risk: err, speedKmh: Math.hypot(v.x, v.y, v.z) * 3.6, cause: intent.timing < 0.6 ? 'timing' : '' };
}
