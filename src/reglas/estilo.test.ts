import { describe, expect, it } from 'vitest';
import { revisarCodigo } from '../analisis/motor';
import { REGLAS_ESTILO } from './estilo';

const ids = (src: string) => revisarCodigo(src, REGLAS_ESTILO).hallazgos.map((h) => `${h.regla}@${h.linea}`);

describe('ámbitos y reglas de estilo', () => {
  it('variable global sin local, solo la primera vez', () => {
    expect(ids('puntos = 0\npuntos = 1\nprint(puntos)')).toEqual(['variable-global@1']);
  });

  it('función global', () => {
    const r = revisarCodigo('function saludar() end\nsaludar()', REGLAS_ESTILO);
    expect(r.hallazgos[0].mensaje).toContain('local function saludar');
  });

  it('nombre mal escrito', () => {
    expect(ids('prnit("hola")')).toEqual(['nombre-no-definido@1']);
  });

  it('los globales de Roblox existen', () => {
    expect(ids('print(game, workspace, script, Vector3.new(1, 2, 3), task.wait(), Enum.Material.Plastic)')).toEqual([]);
  });

  it('el alcance de local: un bloque no ve las variables de otro', () => {
    expect(ids('if true then\n\tlocal dentro = 1\nend\nprint(dentro)')).toEqual(['local-sin-usar@2', 'nombre-no-definido@4']);
  });

  it('las expresiones dentro de un texto con ` cuentan como uso', () => {
    expect(ids('local record = 1\nprint(`Récord {record}`)')).toEqual([]);
    expect(ids('local function nombreDe(id) return id end\nlocal id = 2\nprint(`Hola {nombreDe(id)} \\{literal}`)')).toEqual([]);
    expect(ids('local a = 1\nprint(`{ {x = a} }`)')).toEqual([]);
    expect(ids('print(`Hola {prnit}`)')).toEqual(['nombre-no-definido@1']);
  });

  it('local function permite recursión', () => {
    expect(ids('local function fact(n)\n\tif n <= 1 then return 1 end\n\treturn n * fact(n - 1)\nend\nprint(fact(5))')).toEqual([]);
  });

  it('local x = x lee la x de afuera', () => {
    expect(ids('local x = 1\ndo\n\tlocal x = x + 1\n\tprint(x)\nend')).toEqual([]);
  });

  it('repeat until ve los locales del cuerpo', () => {
    expect(ids('repeat\n\tlocal listo = true\nuntil listo')).toEqual([]);
  });

  it('variables sin usar, salvo las de guion bajo, parámetros y variables de for', () => {
    expect(ids('local a = 1\nlocal _b = 2\nlocal function f(x) end\nfor i, v in pairs({}) do end\nf()')).toEqual(['local-sin-usar@1']);
  });

  it('local que tapa una global', () => {
    expect(ids('local table = {}\nprint(table)')).toEqual(['tapa-global@1']);
  });

  it('asignar no cuenta como usar', () => {
    expect(ids('local x\nx = 5')).toEqual(['local-sin-usar@1']);
  });

  it('x += 1 sí cuenta como usar', () => {
    expect(ids('local x = 0\nx += 1')).toEqual([]);
  });

  it('un error de sintaxis se devuelve como dato, con su línea', () => {
    const r = revisarCodigo('local function f()\n\tprint(1)\n', REGLAS_ESTILO);
    expect(r.sintaxis?.linea).toBe(3);
    expect(r.hallazgos).toEqual([]);
  });
});
