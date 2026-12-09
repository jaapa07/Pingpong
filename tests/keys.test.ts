import { describe, expect, it } from 'vitest';
import { assignKey, DEFAULT_KEYS, keyLabel, sanitizeKeys } from '../src/core/input';

describe('troca de teclas', () => {
  it('atribuir uma tecla já usada troca as duas ações', () => {
    const m = assignKey(DEFAULT_KEYS, 'topspin', 'KeyK');
    expect(m.topspin).toBe('KeyK');
    expect(m.corte).toBe('KeyJ');
    expect(new Set(Object.values(m)).size).toBe(8);
  });
  it('save inválido, reservado ou repetido volta ao padrão', () => {
    expect(sanitizeKeys(null)).toEqual(DEFAULT_KEYS);
    expect(sanitizeKeys({ topspin: 'Escape' }).topspin).toBe('KeyJ');
    expect(sanitizeKeys({ topspin: '<script>' }).topspin).toBe('KeyJ');
    expect(sanitizeKeys({ topspin: 'KeyU', smash: 'KeyU' })).toEqual({ ...DEFAULT_KEYS, topspin: 'KeyU' });
    // flick vira KeyJ e topspin (inválido) voltaria a KeyJ: o mapa inteiro volta ao padrão
    expect(sanitizeKeys({ topspin: 'Escape', flick: 'KeyJ' })).toEqual(DEFAULT_KEYS);
  });
  it('nomes legíveis', () => {
    expect(keyLabel('KeyJ')).toBe('J');
    expect(keyLabel('ArrowUp')).toBe('↑');
    expect(keyLabel('Space')).toBe('Espaço');
    expect(keyLabel('Numpad3')).toBe('Num 3');
  });
});
