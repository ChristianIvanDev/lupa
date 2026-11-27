/**
 * Tokenizador de Luau (el Lua de Roblox): convierte el texto en piezas con su línea y columna.
 *
 * Además del Lua 5.1 incluye lo que agrega Luau: operadores compuestos (+=, ..=, //=), división
 * entera (//), cadenas con interpolación (`Hola {nombre}`), `continue` y anotaciones de tipos.
 */

export type TipoToken = 'nombre' | 'palabra' | 'numero' | 'cadena' | 'interpolada' | 'simbolo' | 'fin';

export interface Token {
  tipo: TipoToken;
  valor: string;
  linea: number;
  col: number;
  /** Posición en el texto (para subrayar en el editor). */
  inicio: number;
  final: number;
}

export interface Comentario {
  texto: string;
  linea: number;
}

export class ErrorLuau extends Error {
  constructor(
    mensaje: string,
    readonly linea: number,
    readonly col: number,
  ) {
    super(mensaje);
  }
}

export const PALABRAS = new Set([
  'and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'if', 'in',
  'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while',
]);

// Del más largo al más corto: así «...» no se lee como «..» seguido de «.».
const SIMBOLOS = [
  '...', '//=', '..=',
  '==', '~=', '<=', '>=', '..', '::', '->', '+=', '-=', '*=', '/=', '%=', '^=', '//',
  '+', '-', '*', '/', '%', '^', '#', '<', '>', '=', '(', ')', '{', '}', '[', ']', ';', ':', ',', '.', '?', '|', '&',
];

export function tokenizar(fuente: string): { tokens: Token[]; comentarios: Comentario[] } {
  const tokens: Token[] = [];
  const comentarios: Comentario[] = [];
  let i = 0;
  let linea = 1;
  let inicioLinea = 0;

  const col = (pos: number) => pos - inicioLinea + 1;
  const avanzarHasta = (fin: number) => {
    for (; i < fin; i++) {
      if (fuente[i] === '\n') {
        linea++;
        inicioLinea = i + 1;
      }
    }
  };
  const fallar = (msg: string): never => {
    throw new ErrorLuau(msg, linea, col(i));
  };

  /** Corchetes largos: [[...]], [==[...]==]. Devuelve la posición final o -1 si no lo son. */
  const corcheteLargo = (desde: number): number => {
    const m = /^\[(=*)\[/.exec(fuente.slice(desde, desde + 64));
    if (!m) return -1;
    const cierre = `]${m[1]}]`;
    const fin = fuente.indexOf(cierre, desde + m[0].length);
    if (fin < 0) fallar('Un texto o comentario largo con [[ nunca se cierra.');
    return fin + cierre.length;
  };

  while (i < fuente.length) {
    const c = fuente[i];
    if (c === '\n' || c === ' ' || c === '\t' || c === '\r') {
      avanzarHasta(i + 1);
      continue;
    }
    // Comentarios: -- hasta el fin de línea, o --[[ ... ]] de varias líneas.
    if (c === '-' && fuente[i + 1] === '-') {
      const l = linea;
      const largo = fuente[i + 2] === '[' ? corcheteLargo(i + 2) : -1;
      const fin = largo >= 0 ? largo : (fuente.indexOf('\n', i) + 1 || fuente.length);
      comentarios.push({ texto: fuente.slice(i, fin), linea: l });
      avanzarHasta(fin);
      continue;
    }
    const inicio = i;
    const l = linea;
    const cl = col(i);
    const empujar = (tipo: TipoToken, valor: string) => tokens.push({ tipo, valor, linea: l, col: cl, inicio, final: i });

    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(fuente.slice(i))!;
      avanzarHasta(i + m[0].length);
      empujar(PALABRAS.has(m[0]) ? 'palabra' : 'nombre', m[0]);
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(fuente[i + 1] ?? ''))) {
      const m = /^(0[xX][0-9a-fA-F_]+|0[bB][01_]+|(\d[\d_]*)?\.?[\d_]*([eE][+-]?\d+)?)/.exec(fuente.slice(i))!;
      avanzarHasta(i + m[0].length);
      empujar('numero', m[0]);
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      for (; j < fuente.length && fuente[j] !== c; j++) {
        if (fuente[j] === '\\') j++;
        else if (fuente[j] === '\n') fallar('Un texto entre comillas no se cierra en la misma línea.');
      }
      if (j >= fuente.length) fallar('Un texto entre comillas nunca se cierra.');
      avanzarHasta(j + 1);
      empujar('cadena', fuente.slice(inicio + 1, j));
      continue;
    }
    if (c === '`') {
      // Interpolación: el contenido se guarda entero; las expresiones entre llaves no se analizan.
      let j = i + 1;
      for (; j < fuente.length && fuente[j] !== '`'; j++) if (fuente[j] === '\\') j++;
      if (j >= fuente.length) fallar('Un texto con ` nunca se cierra.');
      avanzarHasta(j + 1);
      empujar('interpolada', fuente.slice(inicio + 1, j));
      continue;
    }
    if (c === '[') {
      const fin = corcheteLargo(i);
      if (fin >= 0) {
        const texto = fuente.slice(i, fin).replace(/^\[=*\[\n?/, '').replace(/\]=*\]$/, '');
        avanzarHasta(fin);
        empujar('cadena', texto);
        continue;
      }
    }
    const simbolo = SIMBOLOS.find((s) => fuente.startsWith(s, i));
    if (!simbolo) fallar(`No se reconoce el carácter «${c}».`);
    avanzarHasta(i + simbolo!.length);
    empujar('simbolo', simbolo!);
  }
  tokens.push({ tipo: 'fin', valor: '', linea, col: col(i), inicio: i, final: i });
  return { tokens, comentarios };
}
