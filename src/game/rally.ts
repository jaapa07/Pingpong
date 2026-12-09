// Regras de rebatida sem renderização: zona de alcance, timing do humano e pressão.
// Usado pela partida (match.ts) e pelo simulador de equilíbrio (scripts/balance.ts), para os dois medirem a mesma coisa.
import { FH_OFFSET, BH_OFFSET } from './ai';
import { TABLE, topspinOf, type Ball, type V3 } from './physics';

export const a01 = (v: number) => Math.max(0, Math.min(1, (v - 20) / 79));

/** Alcance lateral do braço conforme a velocidade do atleta. */
export const reachOf = (velocidade: number) => 0.62 + 0.12 * a01(velocidade);

/**
 * Zona de rebatida com o corpo em (bodyX, bodyZ). Devolve o quanto o atleta está esticado (0..1) ou null se não alcança.
 * `sign` = lado da mesa (+1 jogador 0, -1 jogador 1); `right` = direção da direita dele no eixo x.
 */
export function zoneCheck(sign: number, right: number, reach: number, bodyX: number, bodyZ: number, b: V3, v: V3): number | null {
  const za = b.z * sign, body = bodyZ * sign;
  if (za > body + 0.22) return null; // passou
  const dxl = (b.x - bodyX) * right;
  if (dxl < -(reach - 0.08) || dxl > reach + 0.22) return null;
  if (za < body - 0.9 || b.y < TABLE.H - 0.22 || b.y > TABLE.H + 1.15) return null;
  const ready = v.y < 0 || za >= body - 0.4 || b.y > TABLE.H + 0.42;
  if (!ready) return null;
  const ideal = dxl > 0.2 ? FH_OFFSET : BH_OFFSET;
  return Math.min(1, Math.abs(dxl - ideal) / (reach * 0.8));
}

/** Movimento automático do humano: bom, mas não perfeito (o manual é um pouco mais rápido). */
export const AUTO_MOVE = { speed: 0.9, react: 0.19 };
export const MANUAL_SPEED = 1.05;

/** Bola rápida rouba tempo de reação (vale para humano e CPU): + atraso por m/s acima de 10 m/s. */
export const SPEED_REACT = { from: 10, perMs: 0.015 };
export const speedDelay = (ballSpeed: number) => Math.max(0, ballSpeed - SPEED_REACT.from) * SPEED_REACT.perMs;

/** O ideal é apertar 0,15 s antes de a bola entrar na zona. */
export const IDEAL_LEAD = 0.15;

export interface TimingRead { timing: number; label: 'PERFEITO' | 'BOM' | 'ATRASADO' | 'ADIANTADO'; cls: 'q-top' | 'q-ok' | 'q-bad'; ms: number }

/**
 * Timing do humano a partir de `d` = segundos entre o aperto e o contato.
 * Janela: ±25 ms perfeito; cai até o mínimo em ~±(90..150) ms conforme o reflexo.
 */
export function humanTiming(d: number, reflexo: number): TimingRead {
  const off = d - IDEAL_LEAD;                 // + = apertou cedo, - = tarde
  const width = 0.09 + 0.06 * a01(reflexo);
  const timing = Math.max(0.2, Math.min(1, 1 - Math.max(0, Math.abs(off) - 0.025) / width));
  const label = timing > 0.85 ? 'PERFEITO' : timing > 0.6 ? 'BOM' : off < 0 ? 'ATRASADO' : 'ADIANTADO';
  const cls = timing > 0.85 ? 'q-top' : timing > 0.6 ? 'q-ok' : 'q-bad';
  return { timing, label, cls, ms: Math.round(off * 1000) };
}

/** Pressão sobre quem vai bater (0..1): bola rápida, com muito efeito, corrida até a bola, rali longo (cansaço e nervos a partir do 6º golpe)
 *  e golpe carregado do adversário (`inPower`: força 0..1 de quem bateu; só a carga acima de 0,35 pesa). */
/** Quanto a carga máxima do adversário aumenta a pressão em quem recebe. */
export const POWER_PRESS = 0.55;

export function pressureOf(ball: Ball, moved: number, shots: number, inPower = 0): number {
  const sp = Math.hypot(ball.v.x, ball.v.y, ball.v.z);
  return Math.min(1, Math.max(0, (sp - 7) / 8) * 0.45 + Math.min(1, moved / 1.1) * 0.55 + Math.min(1, Math.abs(topspinOf(ball)) / 400) * 0.3 + Math.min(0.45, Math.max(0, shots - 6) * 0.035) + Math.max(0, inPower - 0.35) * POWER_PRESS);
}

export { FH_OFFSET, BH_OFFSET };
