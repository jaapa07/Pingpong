// Simulador de equilíbrio sem navegador (biblioteca; a linha de comando é scripts/balance.ts): joga milhares de pontos entre um "humano" modelado e a IA,
// usando a mesma física, golpes, IA e regras de rebatida do jogo. Uso: npm run balance [-- pontos]
//
// O humano tem movimento automático (como no jogo), aperta o golpe pelo anel de timing com um erro
// gaussiano de σ ms (σ=45 ≈ jogador bom, σ=80 ≈ casual) e mira conforme a estratégia.
import { AiBrain, AI_TUNE, predictContact, FH_OFFSET, BH_OFFSET } from '../src/game/ai';
import { simulate, stepBall, TABLE, topspinOf, type Ball, type BallEvent } from '../src/game/physics';
import { Referee, other, type Pid, type RallyResult } from '../src/game/rules';
import { gauss, planServe, planShot, TUNE, type ServeType, type ShotType } from '../src/game/shots';
import { a01, AUTO_MOVE, speedDelay, SPEED_REACT, humanTiming, IDEAL_LEAD, pressureOf, reachOf, zoneCheck } from '../src/game/rally';
import { clampAttr, DIFFICULTIES, RIVALS, type Attrs, type Athlete, type Difficulty } from '../src/data/content';

const STEP = 1 / 240;
export type Strat = 'mix' | 'smart' | ShotType;
export type Aim = 'rand' | 'cantos' | 'centro' | 'padrao';

interface P {
  i: Pid; sign: number; right: number; attrs: Attrs; human: boolean; ai: AiBrain | null; errMul: number;
  pos: { x: number; z: number }; vel: { x: number; z: number }; from: { x: number; z: number };
  hplan: { bodyX: number; bodyZ: number; fh: boolean; hitT: number; go: number } | null;
  press: number; // instante do aperto (humano)
}

export interface SimConfig { diff: Difficulty; opp: Athlete; human: Attrs; sigmaMs: number; strat: Strat; aim: Aim; points: number; power?: number }
export interface SimStats {
  humanPts: number; total: number; rallies: number[]; reasons: Record<string, number>; winners: number;
  shotUse: Record<string, number>; shotErr: Record<string, number>; timingAvg: number; aces: number; forced: number;
}

const rand = Math.random;
export const DIAG = { spd: [0, 0], n: [0, 0], aiShots: {} as Record<string, number>, st: [0, 0], fast: [0, 0] };

function mkPlayer(i: Pid, human: boolean, at: Attrs, diff: Difficulty, opp: Athlete): P {
  const b = human ? 0 : diff.attrBonus;
  const attrs = { forca: clampAttr(at.forca + b), efeito: clampAttr(at.efeito + b), controle: clampAttr(at.controle + b), velocidade: clampAttr(at.velocidade + b), reflexo: clampAttr(at.reflexo + b) };
  const p: P = {
    i, sign: i === 0 ? 1 : -1, right: i === 0 ? 1 : -1, attrs, human, ai: null, errMul: human ? 1 : diff.errMul,
    pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 }, from: { x: 0, z: 0 }, hplan: null, press: -1,
  };
  if (!human) p.ai = new AiBrain(i, opp.style, attrs, diff, rand);
  return p;
}

const maxSpeed = (p: P) => (p.ai ? p.ai.maxSpeed() : (1.6 + 1.9 * a01(p.attrs.velocidade)) * AUTO_MOVE.speed);

export function runSim(cfg: SimConfig): SimStats {
  const st: SimStats = { humanPts: 0, total: 0, rallies: [], reasons: {}, winners: 0, shotUse: {}, shotErr: {}, timingAvg: 0, aces: 0, forced: 0 };
  let tSum = 0, tN = 0;
  for (let n = 0; n < cfg.points; n++) {
    const H = mkPlayer(0, true, cfg.human, cfg.diff, cfg.opp);
    const A = mkPlayer(1, false, cfg.opp.attrs, cfg.diff, cfg.opp);
    const ps: [P, P] = [H, A];
    const server: Pid = (n >> 1) % 2 === 0 ? 0 : 1;
    for (const p of ps) { p.pos = { x: 0, z: p.sign * (p.ai ? p.ai.homeZ() : TABLE.HL + 0.6) }; }
    const ref = new Referee();
    let simT = 0, lastPower = 0;
    const lastType: [string, string] = ['', ''];
    const lastPress: [number, number] = [0, 0];
    const ball: Ball = { p: { x: 0, y: 1, z: 0 }, v: { x: 0, y: 0, z: 0 }, w: { x: 0, y: 0, z: 0 } };

    const planHuman = (c: P) => {
      c.hplan = null; c.press = -1;
      const best = predictContact(ball, c.i, TABLE.HL + 0.3, 0.26);
      if (!best) return;
      const fh = best.x * c.right > -0.22;
      const bodyX = best.x - c.right * (fh ? FH_OFFSET : BH_OFFSET);
      const bodyZ = Math.max(TABLE.HL + 0.16, best.za + 0.32);
      const go = simT + AUTO_MOVE.react - 0.08 * a01(c.attrs.reflexo) + speedDelay(Math.hypot(ball.v.x, ball.v.y, ball.v.z));
      const plan = { bodyX, bodyZ, fh, hitT: simT + best.t, go };
      let bounced = ref.phase === 'receive';
      simulate(ball, 2.5, (b, ev, t) => {
        for (const e of ev) if (e.type === 'table' && e.side === c.i) bounced = true;
        if (bounced && zoneCheck(c.sign, c.right, reachOf(c.attrs.velocidade), bodyX, bodyZ * c.sign, b.p, b.v) !== null) { plan.hitT = simT + t; return true; }
        return b.p.y < 0.1 || Math.abs(b.p.z) > TABLE.HL + 3.5;
      }, STEP);
      c.hplan = plan;
      c.press = plan.hitT - IDEAL_LEAD + gauss(rand) * cfg.sigmaMs / 1000;
    };
    const afterStrike = (c: P) => {
      const o = ps[other(c.i)];
      o.ai?.onOpponentHit(simT, speedDelay(Math.hypot(ball.v.x, ball.v.y, ball.v.z)));
      o.from = { ...o.pos };
      c.hplan = null;
      if (o.human) planHuman(o);
    };
    const humanAim = () => {
      if (cfg.aim === 'padrao') return { x: -Math.sign(A.pos.x * H.right || 1) * 0.55, d: 0.35 }; // sem tocar no direcional
      if (cfg.aim === 'cantos') return { x: rand() < 0.5 ? -1 : 1, d: 1 };
      if (cfg.aim === 'centro') return { x: (rand() - 0.5) * 0.4, d: 0.3 };
      return { x: rand() * 2 - 1, d: rand() * 1.6 - 0.6 };
    };
    const humanShot = (h: number, inTop: number, za: number): ShotType => {
      const s = cfg.strat;
      if (s === 'mix') return h > 0.36 ? 'smash' : rand() < 0.75 ? 'topspin' : 'corte';
      if (s === 'smart') {
        if (h > 0.34) return 'smash';
        if (inTop < -35) return za < TABLE.HL + 0.1 ? 'flick' : rand() < 0.5 ? 'corte' : 'topspin';
        if (inTop > 200) return rand() < 0.6 ? 'bloqueio' : 'topspin';
        return rand() < 0.7 ? 'topspin' : 'corte';
      }
      return s;
    };

    // saque
    const srv = ps[server];
    srv.pos = { x: (rand() - 0.5) * 0.6, z: srv.sign * (TABLE.HL + 0.35) };
    ball.p = { x: srv.pos.x - srv.right * 0.22, y: TABLE.H + 0.2, z: srv.sign * (TABLE.HL + 0.12) };
    ball.v = { x: 0, y: -0.5, z: 0 }; ball.w = { x: 0, y: 0, z: 0 };
    let intent: { type: ServeType; aimX: number; aimDepth: number; timing: number };
    if (srv.ai) intent = srv.ai.serve(); // (serve() já anota o tipo do saque na memória da IA)
    else { const a = humanAim(); intent = { type: (['rapido', 'curto', 'lateral'] as ServeType[])[(rand() * 3) | 0], aimX: a.x, aimDepth: a.d, timing: Math.max(0.3, 1 - Math.abs(gauss(rand)) * cfg.sigmaMs / 600) }; }
    const sv = planServe(ball.p, srv.i, intent, srv.attrs, rand, srv.errMul);
    ball.v = sv.v; ball.w = sv.w;
    ref.serve(srv.i);
    lastType[srv.i] = 'saque';
    afterStrike(srv);

    let res: RallyResult = null;
    const evs: BallEvent[] = [];
    while (!res && simT < 25) {
      simT += STEP;
      for (const c of ps) {
        let tx = c.pos.x, tz = c.pos.z;
        if (c.human) {
          if (c.hplan) { if (simT >= c.hplan.go) { tx = c.hplan.bodyX; tz = c.sign * c.hplan.bodyZ; } }
          else if (ref.hitter === c.i) { tx = ps[other(c.i)].pos.x * -0.2; tz = c.sign * (TABLE.HL + 0.6); }
        } else {
          const plan = c.ai!.think(ball, simT, ps[other(c.i)].pos.x, c.pos.x);
          if (plan) { tx = plan.bodyX; tz = c.sign * plan.bodyZ; }
          else if (ref.hitter === c.i) { tx = ps[other(c.i)].pos.x * -0.2; tz = c.sign * c.ai!.homeZ(); }
        }
        const max = maxSpeed(c);
        const dx = tx - c.pos.x, dz = tz - c.pos.z, d = Math.hypot(dx, dz);
        const want = Math.min(max, d * 7);
        const vx = d > 1e-4 ? (dx / d) * want : 0, vz = d > 1e-4 ? (dz / d) * want : 0;
        c.vel.x += (vx - c.vel.x) * Math.min(1, STEP * 12);
        c.vel.z += (vz - c.vel.z) * Math.min(1, STEP * 12);
        c.pos.x += c.vel.x * STEP; c.pos.z += c.vel.z * STEP;
        c.pos.x = Math.max(-2.6, Math.min(2.6, c.pos.x));
        c.pos.z = Math.max(TABLE.HL + 0.14, Math.min(TABLE.HL + 2.8, c.pos.z * c.sign)) * c.sign;
      }
      evs.length = 0;
      stepBall(ball, STEP, evs, rand);
      for (const e of evs) {
        if (e.type === 'table') res = ref.table(e.side);
        else if (e.type === 'net') {
          ref.net();
          const recv = ps[other(ref.hitter)];
          if (recv.human) planHuman(recv); else recv.ai?.reread(simT);
        } else res = ref.dead();
        if (res) break;
      }
      const p = ball.p;
      if (!res && (Math.abs(p.z) > 4.5 || Math.abs(p.x) > 3.6 || p.y < 0.03)) res = ref.dead();
      if (res) break;
      for (const c of ps) {
        if (!ref.canHit(c.i)) continue;
        const stretch = zoneCheck(c.sign, c.right, reachOf(c.attrs.velocidade), c.pos.x, c.pos.z, ball.p, ball.v);
        if (stretch === null) continue;
        let type: ShotType, timing: number, aimX: number, aimDepth: number;
        if (c.ai) {
          const pl = c.ai.plan;
          type = pl?.shot ?? 'bloqueio'; timing = pl?.timing ?? 0.3; aimX = pl?.aimX ?? (rand() * 2 - 1) * 0.5; aimDepth = pl?.aimDepth ?? 0.3;
        } else {
          const a = humanAim(); aimX = a.x; aimDepth = a.d;
          if (c.press >= 0 && simT >= c.press) {
            type = humanShot(ball.p.y - TABLE.H, topspinOf(ball), Math.abs(ball.p.z));
            timing = humanTiming(simT - c.press, c.attrs.reflexo).timing;
          } else { type = 'bloqueio'; timing = 0.5; }
          tSum += timing; tN++;
        }
        const moved = Math.hypot(c.pos.x - c.from.x, c.pos.z - c.from.z);
        const pressure = pressureOf(ball, moved, ref.shots, lastPower);
        const shotPower = c.ai || type === 'bloqueio' ? undefined : cfg.power === -1 ? (ball.p.y - TABLE.H > 0.17 && Math.hypot(ball.v.x, ball.v.y, ball.v.z) < 9 ? 1 : 0.15) : cfg.power;
        const r = planShot(ball, c.i, { type, aimX, aimDepth, timing, stretch, pressure, power: shotPower }, c.attrs, rand, c.errMul);
        ball.v = r.v; ball.w = r.w; lastPower = shotPower ?? 0;
        { const sp = Math.hypot(r.v.x, r.v.y, r.v.z); DIAG.spd[c.i] += sp; DIAG.n[c.i]++; DIAG.st[c.i] += stretch; if (sp > 12) DIAG.fast[c.i]++; if (c.ai) DIAG.aiShots[type] = (DIAG.aiShots[type] ?? 0) + 1; }
        ref.hit(c.i);
        lastType[c.i] = type; lastPress[c.i] = pressure;
        if (c.human) st.shotUse[type] = (st.shotUse[type] ?? 0) + 1;
        afterStrike(c);
        break;
      }
    }
    if (!res) { n--; continue; }
    if (res.kind === 'let') { n--; continue; }
    st.total++;
    if (res.winner === 0) st.humanPts++;
    const key = `${res.winner === 0 ? 'H' : 'A'}:${res.reason}`;
    st.reasons[key] = (st.reasons[key] ?? 0) + 1;
    const err = /Fora|rede|Saque/i.test(res.reason);
    if (!err) st.winners++;
    else if (lastPress[other(res.winner)] > 0.45) st.forced++;
    if (res.reason === 'Ace') st.aces++;
    if (err && res.winner === 1) { const t = lastType[0]; st.shotErr[t] = (st.shotErr[t] ?? 0) + 1; }
    st.rallies.push(ref.shots);
    A.ai!.notePoint(res.winner === 1, ref.shots);
  }
  st.timingAvg = tN ? tSum / tN : 0;
  return st;
}

export function summary(s: SimStats) {
  const r = [...s.rallies].sort((a, b) => a - b);
  const avg = r.reduce((a, b) => a + b, 0) / r.length;
  return { pct: Math.round((100 * s.humanPts) / s.total), avg: +avg.toFixed(1), p90: r[Math.floor(r.length * 0.9)], max: r[r.length - 1], winners: Math.round((100 * s.winners) / s.total), attack: Math.round((100 * (s.winners + s.forced)) / s.total), timing: +s.timingAvg.toFixed(2) };
}

/** Probabilidade de vencer um game até 11 dado p = chance de ganhar cada ponto (aprox. sem vantagem de saque). */
export function gameWinProb(p: number) {
  const memo = new Map<string, number>();
  const f = (a: number, b: number): number => {
    if (a >= 11 && a - b >= 2) return 1;
    if (b >= 11 && b - a >= 2) return 0;
    if (a >= 10 && b >= 10 && a === b) return (p * p) / (p * p + (1 - p) * (1 - p));
    const k = a + ',' + b;
    if (!memo.has(k)) memo.set(k, p * f(a + 1, b) + (1 - p) * f(a, b + 1));
    return memo.get(k)!;
  };
  return f(0, 0);
}

// ---------------------------------------------------------------- CLI
