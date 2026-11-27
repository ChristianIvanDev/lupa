import { describe, expect, it } from 'vitest';
import { revisarCodigo } from './analisis/motor';
import { EJEMPLOS } from './ejemplos';
import { REGLAS } from './reglas';

const reglasDe = (id: string) => new Set(revisarCodigo(EJEMPLOS.find((e) => e.id === id)!.codigo, REGLAS).hallazgos.map((h) => h.regla));

describe('ejemplos', () => {
  it('todos son Luau válido', () => {
    for (const e of EJEMPLOS) expect(revisarCodigo(e.codigo, REGLAS).sintaxis, e.id).toBeNull();
  });

  it('la tienda: valores del cliente sin validar, FindFirstChild directo y DataStore sin pcall', () => {
    const r = reglasDe('tienda');
    for (const id of ['remoto-sin-validar', 'find-sin-comprobar', 'datastore-sin-pcall', 'nombre-no-definido']) expect(r.has(id), id).toBe(true);
  });

  it('la moneda: spawn, ciclo que congela, :connect, :Remove y Touched sin enfriamiento', () => {
    const r = reglasDe('moneda');
    for (const id of ['spawn-obsoleto', 'ciclo-sin-espera', 'metodo-obsoleto', 'touched-sin-enfriamiento']) expect(r.has(id), id).toBe(true);
  });

  it('el personaje: conexión acumulada, búsqueda por frame, Instance.new con padre y wait', () => {
    const r = reglasDe('personaje');
    for (const id of ['conexion-acumulada', 'busqueda-por-frame', 'instance-new-padre', 'wait-obsoleto']) expect(r.has(id), id).toBe(true);
  });

  it('el script limpio no tiene ningún hallazgo', () => {
    expect(revisarCodigo(EJEMPLOS.find((e) => e.id === 'limpio')!.codigo, REGLAS).hallazgos).toEqual([]);
  });
});
