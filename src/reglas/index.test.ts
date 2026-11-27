import { describe, expect, it } from 'vitest';
import { revisarCodigo } from '../analisis/motor';
import { REGLAS } from './index';

describe('catálogo de reglas', () => {
  it('ids únicos y cada regla documentada', () => {
    expect(new Set(REGLAS.map((r) => r.id)).size).toBe(REGLAS.length);
    for (const r of REGLAS) {
      expect(r.titulo.length, r.id).toBeGreaterThan(5);
      expect(r.porque.length, r.id).toBeGreaterThan(80);
    }
  });

  it('cada ejemplo de «antes» activa su regla y el de «después» no', () => {
    for (const r of REGLAS) {
      const antes = revisarCodigo(r.antes, [r]);
      const despues = revisarCodigo(r.despues, [r]);
      expect(antes.sintaxis, `${r.id}: el ejemplo «antes» debe ser Luau válido`).toBeNull();
      expect(despues.sintaxis, `${r.id}: el ejemplo «después» debe ser Luau válido`).toBeNull();
      expect(antes.hallazgos.length, `${r.id}: el ejemplo «antes» debe activar la regla`).toBeGreaterThan(0);
      expect(despues.hallazgos.length, `${r.id}: el ejemplo «después» no debe activarla`).toBe(0);
    }
  });
});
