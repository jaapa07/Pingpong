import { describe, expect, it } from 'vitest';
import { powerEffect } from '../src/game/shots';
import { pressureOf } from '../src/game/rally';

describe('segurar e soltar', () => {
  it('sem força definida é neutro (CPU)', () => {
    expect(powerEffect(undefined)).toEqual({ err: 1, pace: 1, spin: 1 });
  });
  it('toque é seguro e lento; carga máxima é rápida', () => {
    const tap = powerEffect(0, 0.8, 0.5), full = powerEffect(1, 0.8, 0.5);
    expect(tap.err).toBeLessThan(full.err);
    expect(tap.pace).toBeLessThan(full.pace);
  });
  it('carga máxima custa pouco em bola fácil no tempo e caro em bola difícil fora do tempo', () => {
    expect(powerEffect(1, 1, 1).err).toBeLessThan(0.95);
    expect(powerEffect(1, 0.5, 0).err).toBeGreaterThan(1.5);
  });
  it('golpe carregado aumenta a pressão de quem recebe', () => {
    const ball = { p: { x: 0, y: 1, z: 1.5 }, v: { x: 0, y: 0, z: 8 }, w: { x: 0, y: 0, z: 0 } };
    expect(pressureOf(ball as never, 0, 0, 1)).toBeGreaterThan(pressureOf(ball as never, 0, 0, 0));
  });
});
