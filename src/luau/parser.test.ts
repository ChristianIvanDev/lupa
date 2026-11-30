import { describe, expect, it } from 'vitest';
import type { Expr, Stat } from './ast';
import { ErrorLuau } from './lexer';
import { analizar } from './parser';

const primera = (src: string): Stat => analizar(src).cuerpo.sentencias[0];
const valor = (src: string): Expr => {
  const s = primera(`local x = ${src}`);
  if (s.k !== 'local') throw new Error('no es local');
  return s.valores[0];
};

/** Expresión como texto con paréntesis, para comprobar la precedencia. */
function str(e: Expr): string {
  switch (e.k) {
    case 'binaria':
      return `(${str(e.izq)} ${e.op} ${str(e.der)})`;
    case 'unaria':
      return `(${e.op} ${str(e.expr)})`;
    case 'nombre':
      return e.nombre;
    case 'numero':
      return e.valor;
    case 'miembro':
      return `${str(e.objeto)}.${e.nombre}`;
    case 'llamada':
      return `${str(e.fn)}(${e.args.map(str).join(', ')})`;
    case 'metodo':
      return `${str(e.objeto)}:${e.nombre}(${e.args.map(str).join(', ')})`;
    case 'cadena':
      return JSON.stringify(e.valor);
    case 'conversion':
      return `(${str(e.expr)} :: T)`;
    default:
      return e.k;
  }
}

describe('expresiones', () => {
  it('precedencia y asociatividad', () => {
    expect(str(valor('1 + 2 * 3'))).toBe('(1 + (2 * 3))');
    expect(str(valor('a .. b .. c'))).toBe('(a .. (b .. c))');
    expect(str(valor('2 ^ 3 ^ 2'))).toBe('(2 ^ (3 ^ 2))');
    expect(str(valor('-x ^ 2'))).toBe('(- (x ^ 2))');
    expect(str(valor('not a == b'))).toBe('((not a) == b)');
    expect(str(valor('a or b and c'))).toBe('(a or (b and c))');
    expect(str(valor('a // b % c'))).toBe('((a // b) % c)');
  });

  it('«::» se une más fuerte que los operadores binarios', () => {
    expect(str(valor('x :: number or 0.6'))).toBe('((x :: T) or 0.6)');
    expect(str(valor('a + b :: number'))).toBe('(a + (b :: T))');
    expect(str(valor('p:GetAttribute("Espera") :: number and f(x)'))).toBe('((p:GetAttribute("Espera") :: T) and f(x))');
    expect(() => analizar('task.delay(p:GetAttribute("Espera") :: number or 0.6, fn)')).not.toThrow();
  });

  it('llamadas, métodos, miembros e índices', () => {
    expect(str(valor('game:GetService("Players").LocalPlayer'))).toBe('game:GetService("Players").LocalPlayer');
    expect(valor('t[1]').k).toBe('indice');
    expect(str(valor('print "hola"'))).toBe('print("hola")');
    expect(valor('f{1, 2}').k).toBe('llamada');
  });

  it('tablas con los tres tipos de campo', () => {
    const t = valor('{1, nombre = "Ana", ["clave"] = true; 4}');
    expect(t.k === 'tabla' && t.campos.map((c) => c.tipo)).toEqual(['lista', 'nombre', 'clave', 'lista']);
  });

  it('funciones anónimas, varargs y expresión if', () => {
    const f = valor('function(a, b, ...) return a end');
    expect(f.k === 'funcion' && [f.params.map((p) => p.nombre), f.vararg]).toEqual([['a', 'b'], true]);
    expect(valor('if x then 1 elseif y then 2 else 3').k).toBe('si');
    expect(valor('`Hola {n}`')).toMatchObject({ k: 'cadena', interpolada: true });
    const c = valor('`Hola {n}, tienes {f(x) + 1}\\{no}`');
    expect(c.k === 'cadena' && c.partes?.map(str)).toEqual(['n', '(f(x) + 1)']);
    const multilinea = analizar('local s = `a\n  {nombre}`').cuerpo.sentencias[0];
    expect(multilinea.k === 'local' && multilinea.valores[0].k === 'cadena' && multilinea.valores[0].partes?.[0]).toMatchObject({ linea: 2, col: 4 });
  });
});

describe('sentencias', () => {
  it('un script típico de Roblox', () => {
    const { cuerpo } = analizar(`
local Players = game:GetService("Players")

local function alEntrar(jugador: Player)
  local stats = Instance.new("Folder")
  stats.Name = "leaderstats"
  stats.Parent = jugador
  for i = 1, 10, 2 do
    if i % 2 == 0 then continue end
  end
  for _, parte in ipairs(workspace:GetChildren()) do
    parte.Transparency += 0.1
  end
end

Players.PlayerAdded:Connect(alEntrar)
`);
    expect(cuerpo.sentencias.map((s) => s.k)).toEqual(['local', 'funcionLocal', 'llamada']);
  });

  it('while, repeat, do, if con elseif y else, return y break', () => {
    const { cuerpo } = analizar(`
while true do break end
repeat local a = 1 until a
do end
if a then elseif b then else end
return 1, 2
`);
    expect(cuerpo.sentencias.map((s) => s.k)).toEqual(['while', 'repeat', 'do', 'if', 'return']);
  });

  it('declaraciones de función con ruta y método', () => {
    const s = primera('function Modulo.Sub:metodo(x) return self end');
    expect(s.k === 'funcion' && [s.ruta, s.metodo, s.fn.params.map((p) => p.nombre)]).toEqual([['Modulo', 'Sub'], 'metodo', ['self', 'x']]);
  });

  it('anotaciones de tipos de Luau se aceptan y se descartan', () => {
    const { cuerpo } = analizar(`
type Punto = { x: number, y: number }
export type Resultado<T> = { ok: boolean, valor: T? } | nil
local p: Punto = { x = 1, y = 2 }
local function suma(a: number, b: number): number return a + b end
local function varios(...: any): (number, string) return 1, "a" end
local f: (number) -> string = tostring
local v = algo :: any
local n: typeof(p) = p
`);
    expect(cuerpo.sentencias.map((s) => s.k)).toEqual(['tipo', 'tipo', 'local', 'funcionLocal', 'funcionLocal', 'local', 'local', 'local']);
  });

  it('continue y type también pueden ser nombres de variable', () => {
    expect(primera('continue = 1').k).toBe('asignacion');
    expect(primera('type(x)').k).toBe('llamada');
  });

  it('asignación múltiple y compuesta', () => {
    expect(primera('a, b.c, d[1] = 1, 2, 3').k).toBe('asignacion');
    expect(primera('x ..= "!"')).toMatchObject({ k: 'compuesta', op: '..=' });
  });
});

describe('errores de sintaxis', () => {
  const error = (src: string) => {
    try {
      analizar(src);
    } catch (e) {
      return e as ErrorLuau;
    }
    throw new Error('debía fallar');
  };

  it('falta un end: dice qué estructura y de qué línea', () => {
    const e = error('local function f()\n  if x then\n    print(1)\nend');
    expect(e.message).toContain('función de la línea 1');
    expect(e.linea).toBe(4);
  });

  it('una línea que no hace nada', () => {
    expect(error('x').message).toContain('no hace nada');
  });

  it('then olvidado', () => {
    expect(error('if x print(1) end').message).toContain('«then»');
  });
});
