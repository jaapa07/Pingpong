// IA: prevê a trajetória, se posiciona, escolhe golpe e mira conforme estilo, atributos e dificuldade.
import type { Attrs, Difficulty, Style } from '../data/content';
import { simulate, topspinOf, TABLE, type Ball } from './physics';
import type { Pid } from './rules';
import { gauss, type ServeType, type ShotType } from './shots';

const a01 = (v: number) => Math.max(0, Math.min(1, (v - 20) / 79));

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

export class AiBrain {
  plan: AiPlan | null = null;
  private pending: { at: number } | null = null;
  constructor(public idx: Pid, public style: Style, public attrs: Attrs, public diff: Difficulty, private rand: () => number) {}

  get sign() { return this.idx === 0 ? 1 : -1; }
  get right() { return this.idx === 0 ? 1 : -1; }

  /** Profundidade preferida do corpo (|z|) conforme estilo. */
  homeZ() {
    return TABLE.HL + (this.style === 'atacante' ? 0.45 : this.style === 'equilibrado' ? 0.75 : 1.35);
  }

  maxSpeed() { return 1.5 + 2.1 * a01(this.attrs.velocidade); }

  /** Chamado quando o adversário bate: agenda a leitura depois do tempo de reação. */
  onOpponentHit(simT: number) {
    const react = this.diff.reaction * (1.3 - 0.6 * a01(this.attrs.reflexo)) + this.rand() * 0.06;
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
  think(ball: Ball, simT: number, oppX: number): AiPlan | null {
    if (this.pending && simT >= this.pending.at) {
      this.pending = null;
      this.plan = this.read(ball, simT, oppX);
    }
    return this.plan;
  }

  private read(ball: Ball, simT: number, oppX: number): AiPlan | null {
    const best = predictContact(ball, this.idx, this.homeZ() - 0.3, this.style === 'defensor' ? 0.12 : 0.28);
    if (!best) return null;
    // lado: forehand se der
    const fh = best.x * this.right > -0.3 || this.rand() < 0.35;
    // leitura imperfeita: bolas rápidas e com muito efeito confundem mais
    const inSpeed = Math.hypot(ball.v.x, ball.v.z);
    const misread = gauss(this.rand) * (0.04 + Math.max(0, inSpeed - 5) * 0.022 + Math.abs(best.top) / 3000) * (1.35 - 0.7 * a01(this.attrs.reflexo)) * this.diff.errMul;
    const bodyX = best.x + misread - this.right * (fh ? FH_OFFSET : BH_OFFSET);
    const bodyZ = Math.max(TABLE.HL + 0.18, best.za + 0.3);
    const shot = this.chooseShot(best.y - TABLE.H, best.top, best.za, best.b);
    // timing: mais preciso com reflexo alto e dificuldade alta
    const timing = Math.max(0.15, Math.min(1, 1 - Math.abs(gauss(this.rand)) * 0.32 * (1.3 - 0.7 * a01(this.attrs.reflexo)) * this.diff.errMul));
    // mira: longe do adversário, às vezes no corpo
    let tx: number;
    const r = this.rand();
    if (r < 0.15) tx = oppX + this.right * 0.1;
    else tx = -Math.sign(oppX || (this.rand() - 0.5)) * (0.35 + this.rand() * 0.45) * TABLE.HW;
    tx = Math.max(-TABLE.HW * 0.85, Math.min(TABLE.HW * 0.85, tx));
    const aimX = Math.max(-1, Math.min(1, (tx / (TABLE.HW * 0.82)) * this.right));
    let aimDepth = 0.2 + this.rand() * 0.8;
    if (shot === 'corte' && this.style !== 'defensor' && this.rand() < 0.55) aimDepth = -0.8;
    return { bodyX, bodyZ, contactT: simT + best.t, contactY: best.y, shot, timing, aimX, aimDepth, swingStarted: false, fh };
  }

  private chooseShot(h: number, top: number, za: number, _b: Ball): ShotType {
    const r = this.rand();
    const aggr = this.style === 'atacante' ? 0.85 : this.style === 'equilibrado' ? 0.6 : 0.35;
    if (h > 0.34 && r < aggr) return 'smash';
    if (top < -60) {
      const short = za < TABLE.HL + 0.05;
      if (short) return this.style === 'atacante' && r < 0.45 ? 'flick' : 'corte';
      if (this.style === 'defensor') return r < 0.65 ? 'corte' : 'topspin';
      return r < aggr ? 'topspin' : 'corte';
    }
    if (this.style === 'defensor') return r < 0.65 ? 'corte' : r < 0.85 ? 'bloqueio' : 'topspin';
    if (this.style === 'atacante') return r < 0.72 ? 'topspin' : 'bloqueio';
    return r < 0.5 ? 'topspin' : r < 0.8 ? 'bloqueio' : 'corte';
  }

  /** Saque da CPU. */
  serve(): { type: ServeType; aimX: number; aimDepth: number; timing: number } {
    const r = this.rand();
    const type: ServeType = r < 0.45 ? 'curto' : r < 0.75 ? 'rapido' : 'lateral';
    const timing = Math.max(0.3, Math.min(1, 1 - Math.abs(gauss(this.rand)) * 0.18 * this.diff.errMul * (1.3 - 0.6 * a01(this.attrs.controle))));
    return { type, aimX: (this.rand() * 2 - 1) * 0.85, aimDepth: this.rand() * 2 - 1, timing };
  }
}
