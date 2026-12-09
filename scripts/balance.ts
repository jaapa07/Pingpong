// Linha de comando do simulador de equilíbrio. Uso:
//   npm run balance              relatório: dificuldades × 2 perfis de jogador, estratégias e mira
//   npm run balance -- 0 vs      estratégias contra os 3 estilos (defensor, equilibrado, atacante)
//   npm run balance -- 0 levels '[70,56,46,36]'   calibra o errMul de cada dificuldade para esses % de pontos
//   npm run balance -- 0 calib  '[[errK,pressK,easyPace],...]'   tamanho do rali para ajustes globais
//   npm run balance -- 0 power   efeito da força carregada (toque, meia carga, carga máxima)
//   npm run balance -- 0 diag    velocidade da bola, esticada, golpes da IA
declare const process: { argv: string[] }; // (sem @types/node: só precisamos dos argumentos)
import { DIAG, gameWinProb, runSim, summary, type SimConfig } from './sim';
import { TUNE } from '../src/game/shots';
import { DIFFICULTIES, RIVALS, type Attrs } from '../src/data/content';
type Strat = SimConfig['strat']; type Aim = SimConfig['aim'];

/** Acha o errMul que dá `target`% de pontos ao humano (bisseção: mais errMul = CPU erra mais). */
function calibrate(base: SimConfig, target: number, n = 240) {
  let lo = 0.2, hi = 3;
  let last = summary(runSim({ ...base, points: n }));
  for (let k = 0; k < 7; k++) {
    const mid = (lo + hi) / 2;
    last = summary(runSim({ ...base, diff: { ...base.diff, errMul: mid }, points: n }));
    if (last.pct > target) hi = mid; else lo = mid;
  }
  return { errMul: +((lo + hi) / 2).toFixed(2), ...last };
}

const MODE = process.argv[3] || 'report';
if (MODE === 'calib') {
  const human: Attrs = { forca: 60, efeito: 60, controle: 60, velocidade: 60, reflexo: 60 };
  const opp = RIVALS.find((r) => r.id === 'ana')!;
  const grid = JSON.parse(process.argv[4] || '[[1,0.09,0.22]]') as [number, number, number?][];
  for (const [errK, pressK, easyPace] of grid) {
    TUNE.errK = errK; TUNE.pressK = pressK; if (easyPace !== undefined) TUNE.easyPace = easyPace;
    const c = calibrate({ diff: DIFFICULTIES[2], opp, human, sigmaMs: 60, strat: 'mix', aim: 'rand', points: 240 }, 45);
    console.log(`errK ${errK} pressK ${pressK} easyPace ${TUNE.easyPace} → Pro a 45%: errMul ${c.errMul} · rali ${c.avg} p90 ${c.p90} máx ${c.max} · ataque ${c.attack}%`);
  }
} else if (MODE === 'diag') {
  const human: Attrs = { forca: 60, efeito: 60, controle: 60, velocidade: 60, reflexo: 60 };
  const opp = RIVALS.find((r) => r.id === 'ana')!;
  const st = runSim({ diff: DIFFICULTIES[2], opp, human, sigmaMs: 60, strat: 'mix', aim: 'rand', points: 300 });
  console.log(JSON.stringify(summary(st)), JSON.stringify(st.reasons));
  console.log('velocidade média da bola (m/s) humano', (DIAG.spd[0] / DIAG.n[0]).toFixed(1), 'IA', (DIAG.spd[1] / DIAG.n[1]).toFixed(1), '| % golpes >12 m/s', Math.round(100 * DIAG.fast[0] / DIAG.n[0]), Math.round(100 * DIAG.fast[1] / DIAG.n[1]), '| esticada média', (DIAG.st[0] / DIAG.n[0]).toFixed(2), (DIAG.st[1] / DIAG.n[1]).toFixed(2));
  console.log('golpes da IA', JSON.stringify(DIAG.aiShots), 'opp attrs', JSON.stringify(opp.attrs));
} else if (MODE === 'vs') {
  const human: Attrs = { forca: 60, efeito: 60, controle: 60, velocidade: 60, reflexo: 60 };
  for (const id of ['diego', 'lucia', 'ana']) {
    const opp = RIVALS.find((r) => r.id === id)!;
    for (const strat of ['mix', 'smart', 'topspin', 'corte', 'bloqueio', 'flick'] as Strat[]) {
      const m = summary(runSim({ diff: DIFFICULTIES[2], opp, human, sigmaMs: 60, strat, aim: 'rand', points: 300 }));
      console.log(`${opp.name.padEnd(14)} (${opp.style.padEnd(11)}) só ${strat.padEnd(8)} pontos ${m.pct}% · rali ${m.avg}`);
    }
  }
} else if (MODE === 'levels') {
  const human: Attrs = { forca: 60, efeito: 60, controle: 60, velocidade: 60, reflexo: 60 };
  const opp = RIVALS.find((r) => r.id === 'ana')!;
  const targets = JSON.parse(process.argv[4] || '[66,55,45,35]') as number[];
  DIFFICULTIES.forEach((d, i) => {
    const c = calibrate({ diff: d, opp, human, sigmaMs: 60, strat: 'mix', aim: 'rand', points: 240 }, targets[i]);
    console.log(`${d.name}: errMul ${c.errMul} para ${targets[i]}% · rali ${c.avg} máx ${c.max} · ataque ${c.attack}%`);
  });
} else {
  const N = Number(process.argv[2]) || 400;
  const human: Attrs = { forca: 60, efeito: 60, controle: 60, velocidade: 60, reflexo: 60 };
  const opp = RIVALS.find((r) => r.id === 'ana')!;
  const row = (label: string, cfg: Partial<SimConfig>) => {
    const c: SimConfig = { diff: DIFFICULTIES[2], opp, human, sigmaMs: 60, strat: 'mix', aim: 'rand', points: N, ...cfg };
    const s = runSim(c);
    const m = summary(s);
    const gw = Math.round(100 * gameWinProb(m.pct / 100));
    console.log(`${label.padEnd(34)} pontos ${String(m.pct).padStart(3)}% (game ${String(gw).padStart(3)}%) · rali ${String(m.avg).padStart(4)} p90 ${String(m.p90).padStart(2)} máx ${String(m.max).padStart(3)} · vencedores ${String(m.winners).padStart(2)}% + forçados = ${String(m.attack).padStart(2)}% · timing ${m.timing}`);
    return s;
  };
  console.log(`Humano: atributos 60, ${N} pontos por linha. Adversária: ${opp.name} (${opp.style}).`);
  if (MODE === 'power') {
    for (const d of [DIFFICULTIES[2]]) for (const pw of [undefined, 0, 0.5, 1, -1]) { const s = row(`${d.name} · força ${pw === undefined ? 'neutra' : pw === -1 ? 'escolhida' : pw}`, { diff: d, strat: 'smart', power: pw }); console.log('   motivos', JSON.stringify(s.reasons)); }
  } else {
  for (const sig of [45, 80]) for (const d of DIFFICULTIES) row(`${d.name} · σ ${sig} ms`, { diff: d, sigmaMs: sig });
  console.log('— estratégias (Profissional, σ 60 ms) —');
  for (const strat of ['mix', 'smart', 'topspin', 'corte', 'bloqueio', 'flick', 'smash'] as Strat[]) row(`só ${strat}`, { strat });
  for (const aim of ['cantos', 'centro', 'padrao'] as Aim[]) row(`mira ${aim}`, { aim });
  const s = row('detalhe (Profissional, mix)', {});
  console.log('motivos', JSON.stringify(s.reasons));
  console.log('erros do humano por golpe', JSON.stringify(s.shotErr), 'uso', JSON.stringify(s.shotUse));
  }
}
