import { beforeEach, describe, expect, it, vi } from 'vitest';

// localStorage e window mínimos para o ambiente node (antes dos imports do jogo)
const mem = vi.hoisted(() => {
  const m = new Map<string, string>();
  const g = globalThis as Record<string, unknown>;
  g.localStorage = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
  };
  g.addEventListener ??= () => {};
  return m;
});

import {
  buyGear, canEnter, closeTournament, currentMatch, loadCareer, MAX_PLAYS, me, newCareer, reportMatch, startTournament, withGear,
} from '../src/game/career';
import { RIVALS, TOURNAMENTS, type Athlete } from '../src/data/content';

const DEFAULT_ME: Athlete = { ...RIVALS[0], id: 'voce', name: 'Teste', attrs: { forca: 50, efeito: 50, controle: 50, velocidade: 50, reflexo: 50 } };

const KEY = 'mesa-de-ouro:carreira-v1';

/** Joga um torneio inteiro perdendo a primeira partida. */
function playAndLose(s: ReturnType<typeof newCareer>, id = 'copa') {
  startTournament(s, TOURNAMENTS.find((t) => t.id === id)!);
  reportMatch(s, false, [0, 2]);
  return closeTournament(s);
}

describe('carreira', () => {
  beforeEach(() => mem.clear());

  it('migra save v1 guardando backup', () => {
    const s = newCareer({ ...DEFAULT_ME }, 'pro') as unknown as Record<string, unknown>;
    for (const k of ['difficulty', 'plays', 'gear', 'stats']) delete s[k];
    s.version = 1;
    s.wins = 3; s.losses = 2;
    mem.set(KEY, JSON.stringify(s));
    const c = loadCareer()!;
    expect(c.version).toBe(2);
    expect(c.stats.matches).toBe(5);
    expect(c.plays).toEqual({});
    expect(mem.get('mesa-de-ouro:carreira-backup')).toContain('"version":1');
  });

  it('dificuldade fica salva e limita repetição de torneio', () => {
    const s = newCareer({ ...DEFAULT_ME }, 'lenda');
    expect(loadCareer()!.difficulty).toBe('lenda');
    const copa = TOURNAMENTS[0];
    for (let i = 0; i < MAX_PLAYS; i++) { expect(canEnter(s, copa)).toBe(true); playAndLose(s); }
    // nº 64 só entra na Copa: esgotou e a temporada vira
    expect(s.season).toBe(2);
    expect(canEnter(s, copa)).toBe(true);
  });

  it('estatísticas e ranking da CPU mudam com os resultados', () => {
    const s = newCareer({ ...DEFAULT_ME });
    const before = s.ranking.map((r) => r.points).join();
    startTournament(s, TOURNAMENTS[0]);
    expect(currentMatch(s)).not.toBeNull();
    reportMatch(s, true, [2, 1]);
    reportMatch(s, false, [1, 2]);
    closeTournament(s);
    expect(s.stats.matches).toBe(2);
    expect(s.stats.gamesWon).toBe(3);
    expect(s.stats.bestStreak).toBe(1);
    expect(s.stats.bestRank).toBeLessThanOrEqual(64);
    expect(s.ranking.map((r) => r.points).join()).not.toBe(before);
  });

  it('loja gasta dinheiro e o equipamento soma no atributo', () => {
    const s = newCareer({ ...DEFAULT_ME });
    expect(buyGear(s, 'tenis')).toBe(false);
    s.money = 2000;
    const base = me(s).athlete.attrs.velocidade;
    expect(buyGear(s, 'tenis')).toBe(true);
    expect(s.money).toBe(1000);
    expect(withGear(s).attrs.velocidade).toBe(Math.min(99, base + 2));
    expect(me(s).athlete.attrs.velocidade).toBe(base);
  });
});
