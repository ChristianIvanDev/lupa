import { describe, expect, it } from 'vitest';
import { ErrorLuau, tokenizar } from './lexer';

const valores = (src: string) => tokenizar(src).tokens.map((t) => t.valor).slice(0, -1);

describe('tokenizar', () => {
  it('nombres, palabras reservadas y símbolos', () => {
    expect(valores('local x = a.b:c(1, "dos")')).toEqual(['local', 'x', '=', 'a', '.', 'b', ':', 'c', '(', '1', ',', 'dos', ')']);
    expect(tokenizar('local x').tokens[0].tipo).toBe('palabra');
  });

  it('operadores de Luau: compuestos, división entera y varargs', () => {
    expect(valores('x += 1 y //= 2 s ..= "a" f(...)')).toEqual(['x', '+=', '1', 'y', '//=', '2', 's', '..=', 'a', 'f', '(', '...', ')']);
    expect(valores('a // b')).toEqual(['a', '//', 'b']);
  });

  it('números en varias formas', () => {
    expect(valores('1 2.5 .5 1e3 0xFF 0b1010 1_000_000')).toEqual(['1', '2.5', '.5', '1e3', '0xFF', '0b1010', '1_000_000']);
  });

  it('cadenas largas, interpoladas y con escapes', () => {
    const { tokens } = tokenizar('a = [[hola\nmundo]] b = [==[x]]y]==] c = `Hola {nombre}` d = "di \\"no\\""');
    const cadenas = tokens.filter((t) => t.tipo === 'cadena' || t.tipo === 'interpolada').map((t) => t.valor);
    expect(cadenas).toEqual(['hola\nmundo', 'x]]y', 'Hola {nombre}', 'di \\"no\\"']);
  });

  it('comentarios de una línea y largos, con su línea', () => {
    const { tokens, comentarios } = tokenizar('-- uno\nlocal a --[[ dos\ntres ]] = 1');
    expect(comentarios.map((c) => c.linea)).toEqual([1, 2]);
    expect(tokens.map((t) => t.valor).slice(0, -1)).toEqual(['local', 'a', '=', '1']);
    expect(tokens[3].linea).toBe(3);
  });

  it('línea y columna de cada token', () => {
    const { tokens } = tokenizar('local a = 1\n  print(a)');
    const print = tokens.find((t) => t.valor === 'print')!;
    expect([print.linea, print.col]).toEqual([2, 3]);
  });

  it('errores con su posición', () => {
    expect(() => tokenizar('x = "sin cerrar')).toThrow(ErrorLuau);
    try {
      tokenizar('local a = 1\nlocal b = $');
    } catch (e) {
      expect((e as ErrorLuau).linea).toBe(2);
      expect((e as ErrorLuau).message).toContain('$');
    }
  });
});
