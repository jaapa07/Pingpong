// Guarda a curva de dificuldade: mesmo jogador, IA mais forte → menos pontos. (simulação rápida, sem navegador)
import { describe, expect, it } from 'vitest';
import { runSim, summary } from '../scripts/sim';
import { DIFFICULTIES, RIVALS } from '../src/data/content';

const human = { forca: 60, efeito: 60, controle: 60, velocidade: 60, reflexo: 60 };
const opp = RIVALS.find((r) => r.id === 'ana')!;
const pct = (i: number) => summary(runSim({ diff: DIFFICULTIES[i], opp, human, sigmaMs: 60, strat: 'smart', aim: 'rand', points: 220 }));

describe('equilíbrio', () => {
  it('a curva de dificuldade cai do Iniciante à Lenda, com ralis de tamanho realista', () => {
    const ini = pct(0), lenda = pct(3);
    expect(ini.pct).toBeGreaterThan(lenda.pct + 15);
    expect(ini.pct).toBeGreaterThan(55);
    expect(lenda.pct).toBeLessThan(50);
    for (const m of [ini, lenda]) { expect(m.avg).toBeGreaterThan(3); expect(m.avg).toBeLessThan(13); }
  }, 60000);
});
