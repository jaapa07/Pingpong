import { describe, it, expect } from 'vitest';
import { MatchScore, Referee } from '../src/game/rules';

describe('placar', () => {
  it('game até 11 com 2 de vantagem', () => {
    const m = new MatchScore(3, 0);
    for (let i = 0; i < 10; i++) { m.point(0); m.point(1); }
    expect(m.points).toEqual([10, 10]);
    expect(m.isDeuce()).toBe(true);
    m.point(0);
    expect(m.gamePoint()).toBe(0);
    expect(m.point(0).gameWon).toBe(true);
    expect(m.games).toEqual([1, 0]);
    expect(m.history[0]).toEqual([12, 10]);
  });

  it('saque: 2 para cada, alterna a cada ponto no 10-10 e troca o primeiro sacador por game', () => {
    const m = new MatchScore(5, 1);
    const seq: number[] = [];
    for (let i = 0; i < 6; i++) { seq.push(m.server()); m.point(i % 2 === 0 ? 0 : 1); }
    expect(seq).toEqual([1, 1, 0, 0, 1, 1]);
    const d = new MatchScore(5, 0);
    for (let i = 0; i < 10; i++) { d.point(0); d.point(1); }
    const s1 = d.server(); d.point(0);
    const s2 = d.server(); d.point(1);
    const s3 = d.server();
    expect(s1).not.toBe(s2);
    expect(s2).not.toBe(s3);
    const g = new MatchScore(5, 0);
    for (let i = 0; i < 11; i++) g.point(0);
    expect(g.server()).toBe(1);
  });

  it('melhor de 5 termina com 3 games e anuncia match point', () => {
    const m = new MatchScore(5, 0);
    for (let g = 0; g < 2; g++) for (let i = 0; i < 11; i++) m.point(0);
    for (let i = 0; i < 10; i++) m.point(0);
    expect(m.matchPoint()).toBe(0);
    expect(m.point(0).matchWon).toBe(true);
    expect(m.winner).toBe(0);
  });

  it('troca de lado aos 5 pontos do game decisivo', () => {
    const m = new MatchScore(3, 0);
    for (let i = 0; i < 11; i++) m.point(0);
    for (let i = 0; i < 11; i++) m.point(1);
    let changed = false;
    for (let i = 0; i < 5; i++) changed = m.point(1).changeEnds || changed;
    expect(changed).toBe(true);
  });
});

describe('árbitro', () => {
  it('saque válido e rali até dois quiques', () => {
    const r = new Referee();
    r.serve(0);
    expect(r.table(0)).toBeNull();
    expect(r.table(1)).toBeNull();
    expect(r.canHit(1)).toBe(true);
    r.hit(1);
    expect(r.table(0)).toBeNull();
    expect(r.table(0)).toEqual({ kind: 'point', winner: 1, reason: 'Dois quiques' });
  });

  it('saque curto que quica duas vezes sem devolução é ace', () => {
    const r = new Referee();
    r.serve(0);
    expect(r.table(0)).toBeNull();
    expect(r.table(1)).toBeNull();
    expect(r.table(1)).toEqual({ kind: 'point', winner: 0, reason: 'Ace' });
  });

  it('saque que não quica do próprio lado é falta', () => {
    const r = new Referee();
    r.serve(1);
    expect(r.table(0)).toMatchObject({ kind: 'point', winner: 0 });
  });

  it('saque que toca a rede e cai certo é let', () => {
    const r = new Referee();
    r.serve(0);
    r.table(0);
    r.net();
    expect(r.table(1)).toEqual({ kind: 'let' });
  });

  it('bola fora perde o ponto e bola não devolvida ganha', () => {
    const r = new Referee();
    r.serve(0); r.table(0); r.table(1); r.hit(1);
    expect(r.dead()).toMatchObject({ winner: 0, reason: 'Fora' });
    const s = new Referee();
    s.serve(0); s.table(0); s.table(1);
    expect(s.dead()).toMatchObject({ winner: 0, reason: 'Ace' });
  });
});
