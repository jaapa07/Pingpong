// IA: prevê a trajetória, se posiciona, escolhe golpe e mira conforme estilo, atributos e dificuldade.
import type { Attrs, Difficulty, Style } from '../data/content';
import { simulate, topspinOf, TABLE, type Ball } from './physics';
import type { Pid } from './rules';
import { AIM_X, BACKSPIN_HEAVY, gauss, type ServeType, type ShotType } from './shots';

const a01 = (v: number) => Math.max(0, Math.min(1, (v - 20) / 79));

/** Ajustes da IA (varridos por scripts/balance.ts). */
export const AI_TUNE = { timingSd: 0.2, misread: 1 };

export interface AiPlan {
  bodyX: number;
  bodyZ: number;      // |z| do corpo
  contactT: number;   // tempo de simulação previsto do contato
  contactY: number;
  shot: ShotType;
  timing: number;
  aimX: number;       // relativo a quem bate (-1..1)
  aimDepth: number;
  swingStarted: boolean;
  fh: boolean;
}

/** Distância lateral ideal entre o corpo e a bola no contato (no referencial de quem bate). */
export const FH_OFFSET = 0.45;
export const BH_OFFSET = -0.05;

export interface ContactSample { t: number; x: number; y: number; za: number; top: number; b: Ball }

/** Prevê onde a bola pode ser rebatida por `idx` (depois de quicar do lado dele) e escolhe o melhor ponto. */
export function predictContact(ball: Ball, idx: Pid, prefZ: number, prefH: number): ContactSample | null {
  const s = idx === 0 ? 1 : -1;
  const samples: ContactSample[] = [];
  let bounced = 0;
  simulate(ball, 2.5, (b, ev, t) => {
    for (const e of ev) if (e.type === 'table') { if (e.side === idx) bounced++; else if (bounced) bounced = 99; }
    if (bounced === 1 && Math.sign(b.p.z) === s) samples.push({ t, x: b.p.x, y: b.p.y, za: Math.abs(b.p.z), top: topspinOf(b), b: { p: { ...b.p }, v: { ...b.v }, w: { ...b.w } } });
    return bounced > 1 || b.p.y < 0.1 || Math.abs(b.p.z) > TABLE.HL + 3.5;
  }, 1 / 120);
  if (!samples.length) return null;
  let best = samples[0], bestScore = -Infinity;
  for (const smp of samples) {
    if (smp.za < TABLE.HL - 0.55) continue;
    const sc = -Math.abs(smp.y - (TABLE.H + prefH)) * 2 - Math.abs(smp.za - prefZ) * 0.8;
    if (sc > bestScore) { bestScore = sc; best = smp; }
  }
  return best;
}

/** O que a IA aprende do adversário durante a partida (onde ele erra, que saque ele não devolve). */
interface Memory { sideErr: [number, number]; sideTot: [number, number]; serveLost: Record<ServeType, number>; serveTot: Record<ServeType, number> }

export class AiBrain {
  plan: AiPlan | null = null;
  private pending: { at: number } | null = null;
  private mem: Memory = { sideErr: [1, 1], sideTot: [2, 2], serveLost: { curto: 1, rapido: 1, lateral: 1 }, serveTot: { curto: 2, rapido: 2, lateral: 2 } };
  /** Lado (0 = forehand, 1 = backhand do adversário) para onde foi a última bola da IA. */
  private lastTargetSide: 0 | 1 = 0;
  lastServe: ServeType | null = null;
  constructor(public idx: Pid, public style: Style, public attrs: Attrs, public diff: Difficulty, private rand: () => number) {}

  get sign() { return this.idx === 0 ? 1 : -1; }
  get right() { return this.idx === 0 ? 1 : -1; }

  /** Profundidade preferida do corpo (|z|) conforme estilo. */
  homeZ() {
    return TABLE.HL + (this.style === 'atacante' ? 0.45 : this.style === 'equilibrado' ? 0.75 : 1.35);
  }

  maxSpeed() { return 1.5 + 2.1 * a01(this.attrs.velocidade); }

  /** Chamado quando o adversário bate: agenda a leitura depois do tempo de reação. */
  onOpponentHit(simT: number, extraDelay = 0) {
    const react = this.diff.reaction * (1.3 - 0.6 * a01(this.attrs.reflexo)) + this.rand() * 0.06 + extraDelay;
    this.pending = { at: simT + react };
    this.plan = null;
  }

  reset() { this.plan = null; this.pending = null; }

  /** A bola mudou de trajetória (fita): relê rápido, sem largar o plano atual enquanto isso. */
  reread(simT: number) {
    const react = 0.6 * this.diff.reaction * (1.3 - 0.6 * a01(this.attrs.reflexo));
    this.pending = { at: simT + react };
  }

  /** Lê a trajetória (se for a hora) e devolve o plano atual. */
  think(ball: Ball, simT: number, oppX: number, selfX = 0): AiPlan | null {
    if (this.pending && simT >= this.pending.at) {
      this.pending = null;
      this.plan = this.read(ball, simT, oppX, selfX);
    }
    return this.plan;
  }

  /** Fim do ponto: a IA anota se o adversário errou no lado em que ela atacou e se o saque funcionou. */
  notePoint(aiWon: boolean, rallyShots: number) {
    const k = this.lastTargetSide;
    this.mem.sideTot[k]++;
    if (aiWon) this.mem.sideErr[k]++;
    if (this.lastServe && rallyShots <= 3) {
      this.mem.serveTot[this.lastServe]++;
      if (aiWon) this.mem.serveLost[this.lastServe]++;
    }
    this.lastServe = null;
  }

  /** Quanto a IA aproveita o que aprendeu (0 no Iniciante, ~1 na Lenda). */
  private get smarts() { return Math.max(0, Math.min(1, (0.95 - this.diff.errMul) / 0.37)); }

  private read(ball: Ball, simT: number, oppX: number, selfX: number): AiPlan | null {
    const best = predictContact(ball, this.idx, this.homeZ() - 0.3, this.style === 'defensor' ? 0.12 : 0.28);
    if (!best) return null;
    // lado: forehand se der
    const fh = best.x * this.right > -0.3 || this.rand() < 0.35;
    // leitura imperfeita: bolas rápidas e com muito efeito confundem mais
    const inSpeed = Math.hypot(ball.v.x, ball.v.z);
    const misread = AI_TUNE.misread * gauss(this.rand) * (0.04 + Math.max(0, inSpeed - 5) * 0.022 + Math.abs(best.top) / 3000) * (1.35 - 0.7 * a01(this.attrs.reflexo)) * this.diff.errMul;
    const bodyX = best.x + misread - this.right * (fh ? FH_OFFSET : BH_OFFSET);
    const bodyZ = Math.max(TABLE.HL + 0.18, best.za + 0.3);
    // o efeito também é lido com erro: spin pesado engana mais os níveis baixos
    const topSeen = best.top + gauss(this.rand) * (40 + Math.abs(best.top) * 0.35) * (1.3 - 0.7 * a01(this.attrs.reflexo)) * this.diff.errMul;
    const inSpd = Math.hypot(best.b.v.x, best.b.v.y, best.b.v.z);
    // bola "de graça": veio perto, sem precisar correr, e não está baixa → ataca com ângulo
    const free = Math.abs(bodyX - selfX) < 0.4 && best.y - TABLE.H > 0.08 && inSpd < 9.5 && this.rand() < (this.style === 'defensor' ? 0.45 : 0.9) * (0.5 + 0.5 * this.smarts);
    const shot = free ? (best.y - TABLE.H > 0.3 ? 'smash' : 'topspin') : this.chooseShot(best.y - TABLE.H, topSeen, best.za, inSpd);
    // timing: mais preciso com reflexo alto e dificuldade alta
    const timing = Math.max(0.15, Math.min(1, 1 - Math.abs(gauss(this.rand)) * AI_TUNE.timingSd * (1.3 - 0.7 * a01(this.attrs.reflexo)) * this.diff.errMul));
    // mira: longe do adversário, no lado em que ele mais erra, às vezes no corpo
    let tx: number;
    const r = this.rand();
    const oppRight = -this.right;                       // direita do adversário no eixo x
    const rate = (k: 0 | 1) => this.mem.sideErr[k] / this.mem.sideTot[k];
    const weak: 0 | 1 = rate(0) > rate(1) ? 0 : 1;      // lado fraco (0 = forehand)
    const width = 0.3 + 0.5 * this.smarts + (free ? 0.3 : 0); // níveis altos (e bola de graça) miram mais perto da linha
    if (r < 0.12) tx = oppX + this.right * 0.1;          // no corpo
    else if (r < 0.12 + 0.35 * this.smarts) tx = (weak === 0 ? 1 : -1) * oppRight * (width + this.rand() * 0.25) * TABLE.HW;
    else tx = -Math.sign(oppX || (this.rand() - 0.5)) * (width + this.rand() * 0.3) * TABLE.HW;
    tx = Math.max(-TABLE.HW * 0.88, Math.min(TABLE.HW * 0.88, tx));
    this.lastTargetSide = (tx - oppX) * oppRight > 0 ? 0 : 1;
    const aimX = Math.max(-1, Math.min(1, (tx / (TABLE.HW * AIM_X)) * this.right));
    // profundidade: fundo na maior parte; curta de vez em quando para tirar o adversário de posição
    let aimDepth = this.rand() < 0.25 * this.smarts ? -0.5 + this.rand() * 0.4 : 0.3 + this.rand() * 0.7;
    if (shot === 'corte' && this.style !== 'defensor' && this.rand() < 0.55) aimDepth = -0.8;
    return { bodyX, bodyZ, contactT: simT + best.t, contactY: best.y, shot, timing, aimX, aimDepth, swingStarted: false, fh };
  }

  private chooseShot(h: number, top: number, za: number, inSpeed: number): ShotType {
    const r = this.rand();
    const aggr = this.style === 'atacante' ? 0.85 : this.style === 'equilibrado' ? 0.6 : 0.35;
    if (h > 0.34 && r < aggr) return 'smash';
    // bola fácil (lenta e alta): ataca
    if (h > 0.22 && inSpeed < 6.5 && r < aggr * (0.5 + 0.5 * this.smarts)) return h > 0.3 ? 'smash' : 'topspin';
    if (top < -BACKSPIN_HEAVY * 0.35) {
      const short = za < TABLE.HL - 0.05;
      if (short) return r < (this.style === 'atacante' ? 0.6 : 0.3) + 0.2 * this.smarts ? 'flick' : 'corte';
      if (this.style === 'defensor') return r < 0.65 ? 'corte' : 'topspin';
      return r < aggr ? 'topspin' : 'corte';
    }
    // topspin pesado chegando: defensor e equilibrado bloqueiam às vezes; atacante contra-ataca
    if (top > 220 && this.style !== 'atacante' && r < 0.2 + 0.25 * this.smarts) return 'bloqueio';
    if (this.style === 'defensor') return r < 0.65 ? 'corte' : r < 0.85 ? 'bloqueio' : 'topspin';
    if (this.style === 'atacante') return r < 0.85 ? 'topspin' : 'bloqueio';
    return r < 0.5 ? 'topspin' : r < 0.8 ? 'bloqueio' : 'corte';
  }

  /** Saque da CPU. */
  serve(): { type: ServeType; aimX: number; aimDepth: number; timing: number } {
    // varia o saque e, nos níveis altos, repete o que o adversário não devolve bem
    const base: Record<ServeType, number> = { curto: 0.45, rapido: 0.3, lateral: 0.25 };
    const w = (t: ServeType) => base[t] * (1 + 2 * this.smarts * (this.mem.serveLost[t] / this.mem.serveTot[t] - 0.4));
    const tot = w('curto') + w('rapido') + w('lateral');
    const r = this.rand() * tot;
    const type: ServeType = r < w('curto') ? 'curto' : r < w('curto') + w('rapido') ? 'rapido' : 'lateral';
    this.lastServe = type;
    const timing = Math.max(0.3, Math.min(1, 1 - Math.abs(gauss(this.rand)) * 0.18 * this.diff.errMul * (1.3 - 0.6 * a01(this.attrs.controle))));
    return { type, aimX: (this.rand() * 2 - 1) * 0.85, aimDepth: this.rand() * 2 - 1, timing };
  }
}
