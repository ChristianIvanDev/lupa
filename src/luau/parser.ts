import type { Bloque, Campo, Expr, FuncionExpr, Param, Pos, Stat } from './ast';
import { ErrorLuau, tokenizar, type Comentario, type Token } from './lexer';

/**
 * Analizador sintáctico de Luau por descenso recursivo. Entiende el lenguaje completo que usa
 * Roblox; las anotaciones de tipos (`: number`, `type X = ...`, `:: any`) se leen y se descartan,
 * porque las reglas trabajan sobre lo que el código hace, no sobre sus tipos.
 */

// Precedencia de operadores binarios (izquierda, derecha). Igual que en el manual de Luau.
const BINARIOS: Record<string, [number, number]> = {
  or: [1, 1],
  and: [2, 2],
  '<': [3, 3], '>': [3, 3], '<=': [3, 3], '>=': [3, 3], '~=': [3, 3], '==': [3, 3],
  '..': [5, 4], // concatenación: asociativa a la derecha
  '+': [6, 6], '-': [6, 6],
  '*': [7, 7], '/': [7, 7], '//': [7, 7], '%': [7, 7],
  '^': [10, 9], // potencia: asociativa a la derecha y por encima de los unarios
};
const UNARIO = 8;
const COMPUESTOS = new Set(['+=', '-=', '*=', '/=', '//=', '%=', '^=', '..=']);
const FIN_BLOQUE = new Set(['end', 'else', 'elseif', 'until', '']);

export interface Programa {
  cuerpo: Bloque;
  comentarios: Comentario[];
  fuente: string;
}

export function analizar(fuente: string): Programa {
  const { tokens, comentarios } = tokenizar(fuente);
  const p = new Parser(tokens);
  const cuerpo = p.bloque();
  if (p.actual.tipo !== 'fin') p.fallar(`Sobra «${p.actual.valor}»: no se esperaba aquí.`);
  return { cuerpo, comentarios, fuente };
}

class Parser {
  private i = 0;
  constructor(private readonly t: Token[]) {}

  get actual(): Token {
    return this.t[this.i];
  }
  private ver(n = 1): Token {
    return this.t[Math.min(this.i + n, this.t.length - 1)];
  }
  private es(valor: string, tok = this.actual): boolean {
    return (tok.tipo === 'simbolo' || tok.tipo === 'palabra') && tok.valor === valor;
  }
  private tomar(): Token {
    const tok = this.actual;
    if (tok.tipo !== 'fin') this.i++;
    return tok;
  }
  private acepta(valor: string): boolean {
    if (this.es(valor)) {
      this.tomar();
      return true;
    }
    return false;
  }
  fallar(msg: string, tok = this.actual): never {
    throw new ErrorLuau(msg, tok.linea, tok.col);
  }
  private espera(valor: string, contexto: string): Token {
    if (!this.es(valor)) {
      const visto = this.actual.tipo === 'fin' ? 'el final del archivo' : `«${this.actual.valor}»`;
      this.fallar(`Falta «${valor}» ${contexto}; se encontró ${visto}.`);
    }
    return this.tomar();
  }
  private nombre(contexto: string): Token {
    if (this.actual.tipo !== 'nombre') this.fallar(`Se esperaba un nombre ${contexto}.`);
    return this.tomar();
  }
  private pos(tok: Token): Pos {
    return { linea: tok.linea, col: tok.col, inicio: tok.inicio, final: tok.final };
  }
  private cerrar<T extends Pos>(nodo: T): T {
    nodo.final = this.t[Math.max(0, this.i - 1)].final;
    return nodo;
  }

  bloque(): Bloque {
    const sentencias: Stat[] = [];
    while (!(this.actual.tipo === 'fin' || (this.actual.tipo === 'palabra' && FIN_BLOQUE.has(this.actual.valor)))) {
      if (this.acepta(';')) continue;
      const s = this.sentencia();
      sentencias.push(s);
      if (s.k === 'return') {
        this.acepta(';');
        break;
      }
    }
    return { sentencias };
  }

  private sentencia(): Stat {
    const tok = this.actual;
    const p = this.pos(tok);
    if (tok.tipo === 'palabra') {
      switch (tok.valor) {
        case 'local': {
          this.tomar();
          if (this.acepta('function')) {
            const n = this.nombre('después de «local function»');
            const fn = this.cuerpoFuncion(tok, false);
            return this.cerrar({ k: 'funcionLocal', nombre: { nombre: n.valor, ...this.pos(n) }, fn, ...p });
          }
          const nombres: Param[] = [];
          do {
            const n = this.nombre('después de «local»');
            nombres.push({ nombre: n.valor, ...this.pos(n) });
            if (this.acepta('<')) {
              this.nombre('como atributo (<const> o <close>)');
              this.espera('>', 'para cerrar el atributo');
            }
            if (this.acepta(':')) this.tipo();
          } while (this.acepta(','));
          const valores = this.acepta('=') ? this.listaExpr() : [];
          return this.cerrar({ k: 'local', nombres, valores, ...p });
        }
        case 'function': {
          this.tomar();
          const primero = this.nombre('después de «function»');
          const ruta = [primero.valor];
          let nombre: Expr = { k: 'nombre', nombre: primero.valor, ...this.pos(primero) };
          let metodo: string | null = null;
          while (this.es('.') || this.es(':')) {
            const sep = this.tomar().valor;
            const n = this.nombre('en el nombre de la función');
            if (sep === ':') {
              metodo = n.valor;
              break;
            }
            ruta.push(n.valor);
            nombre = { k: 'miembro', objeto: nombre, nombre: n.valor, ...this.pos(n) };
          }
          const fn = this.cuerpoFuncion(tok, metodo !== null);
          return this.cerrar({ k: 'funcion', ruta, metodo, fn, nombre, ...p });
        }
        case 'if': {
          this.tomar();
          const ramas: { cond: Expr; cuerpo: Bloque }[] = [];
          const cond = this.expr();
          this.espera('then', 'después de la condición del «if»');
          ramas.push({ cond, cuerpo: this.bloque() });
          let sino: Bloque | null = null;
          for (;;) {
            if (this.acepta('elseif')) {
              const c = this.expr();
              this.espera('then', 'después de la condición del «elseif»');
              ramas.push({ cond: c, cuerpo: this.bloque() });
            } else if (this.acepta('else')) {
              sino = this.bloque();
              break;
            } else break;
          }
          this.espera('end', `para cerrar el «if» de la línea ${tok.linea}`);
          return this.cerrar({ k: 'if', ramas, sino, ...p });
        }
        case 'while': {
          this.tomar();
          const cond = this.expr();
          this.espera('do', 'después de la condición del «while»');
          const cuerpo = this.bloque();
          this.espera('end', `para cerrar el «while» de la línea ${tok.linea}`);
          return this.cerrar({ k: 'while', cond, cuerpo, ...p });
        }
        case 'repeat': {
          this.tomar();
          const cuerpo = this.bloque();
          this.espera('until', `para cerrar el «repeat» de la línea ${tok.linea}`);
          return this.cerrar({ k: 'repeat', cuerpo, cond: this.expr(), ...p });
        }
        case 'for': {
          this.tomar();
          const n = this.nombre('después de «for»');
          if (this.acepta(':')) this.tipo();
          if (this.acepta('=')) {
            const desde = this.expr();
            this.espera(',', 'entre el inicio y el final del «for»');
            const hasta = this.expr();
            const paso = this.acepta(',') ? this.expr() : null;
            this.espera('do', 'en el «for»');
            const cuerpo = this.bloque();
            this.espera('end', `para cerrar el «for» de la línea ${tok.linea}`);
            return this.cerrar({ k: 'for', variable: { nombre: n.valor, ...this.pos(n) }, desde, hasta, paso, cuerpo, ...p });
          }
          const variables: Param[] = [{ nombre: n.valor, ...this.pos(n) }];
          while (this.acepta(',')) {
            const v = this.nombre('en la lista de variables del «for»');
            if (this.acepta(':')) this.tipo();
            variables.push({ nombre: v.valor, ...this.pos(v) });
          }
          this.espera('in', 'en el «for» (o «=» para un for numérico)');
          const exprs = this.listaExpr();
          this.espera('do', 'en el «for»');
          const cuerpo = this.bloque();
          this.espera('end', `para cerrar el «for» de la línea ${tok.linea}`);
          return this.cerrar({ k: 'forIn', variables, exprs, cuerpo, ...p });
        }
        case 'do': {
          this.tomar();
          const cuerpo = this.bloque();
          this.espera('end', `para cerrar el «do» de la línea ${tok.linea}`);
          return this.cerrar({ k: 'do', cuerpo, ...p });
        }
        case 'return': {
          this.tomar();
          const fin = this.actual.tipo === 'fin' || this.es(';') || (this.actual.tipo === 'palabra' && FIN_BLOQUE.has(this.actual.valor));
          return this.cerrar({ k: 'return', valores: fin ? [] : this.listaExpr(), ...p });
        }
        case 'break':
          this.tomar();
          return this.cerrar({ k: 'break', ...p });
      }
    }
    // Palabras de Luau que no son reservadas: continue, type, export type.
    if (tok.tipo === 'nombre') {
      if (tok.valor === 'continue' && !this.continuaExpresion(this.ver())) {
        this.tomar();
        return this.cerrar({ k: 'continue', ...p });
      }
      const esTipo = (tok.valor === 'type' && this.ver().tipo === 'nombre') || (tok.valor === 'export' && this.ver().valor === 'type');
      if (esTipo) {
        if (tok.valor === 'export') this.tomar();
        this.tomar();
        const n = this.nombre('después de «type»');
        if (this.acepta('<')) this.saltarHasta('>');
        this.espera('=', 'en la definición del tipo');
        this.tipo();
        return this.cerrar({ k: 'tipo', nombre: n.valor, ...p });
      }
    }
    const expr = this.sufijos(this.primaria());
    if (this.es('=') || this.es(',')) {
      const destinos = [expr];
      while (this.acepta(',')) destinos.push(this.sufijos(this.primaria()));
      this.espera('=', 'en la asignación');
      for (const d of destinos) if (d.k !== 'nombre' && d.k !== 'miembro' && d.k !== 'indice') this.fallar('No se puede asignar a esto.', tok);
      return this.cerrar({ k: 'asignacion', destinos, valores: this.listaExpr(), ...p });
    }
    if (this.actual.tipo === 'simbolo' && COMPUESTOS.has(this.actual.valor)) {
      const op = this.tomar().valor;
      return this.cerrar({ k: 'compuesta', op, destino: expr, valor: this.expr(), ...p });
    }
    if (expr.k !== 'llamada' && expr.k !== 'metodo') {
      this.fallar('Esta línea no hace nada: se esperaba una llamada a función o una asignación.', tok);
    }
    return this.cerrar({ k: 'llamada', expr, ...p });
  }

  /** ¿El siguiente token hace que «continue» sea una variable y no la sentencia? */
  private continuaExpresion(tok: Token): boolean {
    return tok.tipo === 'simbolo' && ['=', '.', ':', '(', '[', ',', '+=', '-='].includes(tok.valor);
  }

  private cuerpoFuncion(tok: Token, esMetodo: boolean): FuncionExpr {
    const p = this.pos(tok);
    if (this.acepta('<')) this.saltarHasta('>'); // genéricos: function f<T>(x: T)
    this.espera('(', 'para abrir los parámetros de la función');
    const params: Param[] = esMetodo ? [{ nombre: 'self', ...p }] : [];
    let vararg = false;
    if (!this.es(')')) {
      do {
        if (this.acepta('...')) {
          vararg = true;
          if (this.acepta(':')) this.tipo();
          break;
        }
        const n = this.nombre('como parámetro');
        params.push({ nombre: n.valor, ...this.pos(n) });
        if (this.acepta(':')) this.tipo();
      } while (this.acepta(','));
    }
    this.espera(')', 'para cerrar los parámetros de la función');
    if (this.acepta(':')) this.tipo(true);
    const cuerpo = this.bloque();
    this.espera('end', `para cerrar la función de la línea ${tok.linea}`);
    return this.cerrar({ k: 'funcion', params, vararg, cuerpo, ...p });
  }

  private listaExpr(): Expr[] {
    const lista = [this.expr()];
    while (this.acepta(',')) lista.push(this.expr());
    return lista;
  }

  expr(limite = 0): Expr {
    const tok = this.actual;
    let izq: Expr;
    if (this.es('not') || this.es('-') || this.es('#')) {
      const op = this.tomar().valor;
      izq = this.cerrar({ k: 'unaria', op, expr: this.expr(UNARIO), ...this.pos(tok) });
    } else {
      izq = this.simple();
      // «::» se une al operando, más fuerte que cualquier operador binario: x :: number or 0 = (x :: number) or 0.
      while (this.acepta('::')) {
        this.tipo();
        izq = this.cerrar({ k: 'conversion', expr: izq, ...this.pos(tok) });
      }
    }
    for (;;) {
      const op = this.actual.valor;
      const prec = (this.actual.tipo === 'simbolo' || this.actual.tipo === 'palabra') && BINARIOS[op];
      if (!prec || prec[0] <= limite) break;
      this.tomar();
      const der = this.expr(prec[1]);
      izq = this.cerrar({ k: 'binaria', op, izq, der, ...this.pos(tok) });
    }
    return izq;
  }

  private simple(): Expr {
    const tok = this.actual;
    const p = this.pos(tok);
    if (tok.tipo === 'numero') {
      this.tomar();
      return { k: 'numero', valor: tok.valor, ...p };
    }
    if (tok.tipo === 'cadena' || tok.tipo === 'interpolada') {
      this.tomar();
      return this.cadena(tok);
    }
    if (tok.tipo === 'palabra') {
      if (tok.valor === 'nil' || tok.valor === 'true' || tok.valor === 'false') {
        this.tomar();
        return { k: tok.valor, ...p };
      }
      if (tok.valor === 'function') {
        this.tomar();
        return this.cuerpoFuncion(tok, false);
      }
      if (tok.valor === 'if') {
        // Expresión if: if c then a elseif d then b else e
        this.tomar();
        const condiciones: { cond: Expr; valor: Expr }[] = [];
        const cond = this.expr();
        this.espera('then', 'en la expresión «if»');
        condiciones.push({ cond, valor: this.expr() });
        while (this.acepta('elseif')) {
          const c = this.expr();
          this.espera('then', 'en la expresión «if»');
          condiciones.push({ cond: c, valor: this.expr() });
        }
        this.espera('else', 'en la expresión «if» (siempre necesita «else»)');
        return this.cerrar({ k: 'si', condiciones, sino: this.expr(), ...p });
      }
    }
    if (this.es('...')) {
      this.tomar();
      return { k: 'vararg', ...p };
    }
    if (this.es('{')) return this.tabla();
    return this.sufijos(this.primaria());
  }

  private primaria(): Expr {
    const tok = this.actual;
    if (tok.tipo === 'nombre') {
      this.tomar();
      return { k: 'nombre', nombre: tok.valor, ...this.pos(tok) };
    }
    if (this.acepta('(')) {
      const e = this.expr();
      this.espera(')', `para cerrar el paréntesis de la línea ${tok.linea}`);
      return this.cerrar({ k: 'parentesis', expr: e, ...this.pos(tok) });
    }
    const visto = tok.tipo === 'fin' ? 'el final del archivo' : `«${tok.valor}»`;
    return this.fallar(`Se esperaba un valor o una expresión y se encontró ${visto}.`);
  }

  private sufijos(e: Expr): Expr {
    for (;;) {
      const tok = this.actual;
      const p = { linea: e.linea, col: e.col, inicio: e.inicio, final: e.final };
      if (this.acepta('.')) {
        const n = this.nombre('después del punto');
        e = this.cerrar({ k: 'miembro', objeto: e, nombre: n.valor, ...p });
      } else if (this.es('[') ) {
        this.tomar();
        const clave = this.expr();
        this.espera(']', 'para cerrar el índice');
        e = this.cerrar({ k: 'indice', objeto: e, clave, ...p });
      } else if (this.es(':') && this.ver().tipo === 'nombre' && this.argumentosSiguen(this.ver(2))) {
        this.tomar();
        const n = this.tomar();
        e = this.cerrar({ k: 'metodo', objeto: e, nombre: n.valor, args: this.argumentos(), ...p });
      } else if (this.argumentosSiguen(tok) && tok.linea === this.t[this.i - 1].linea) {
        e = this.cerrar({ k: 'llamada', fn: e, args: this.argumentos(), ...p });
      } else return e;
    }
  }

  private argumentosSiguen(tok: Token): boolean {
    return (tok.tipo === 'simbolo' && (tok.valor === '(' || tok.valor === '{')) || tok.tipo === 'cadena' || tok.tipo === 'interpolada';
  }

  private argumentos(): Expr[] {
    const tok = this.actual;
    if (tok.tipo === 'cadena' || tok.tipo === 'interpolada') {
      this.tomar();
      return [this.cadena(tok)];
    }
    if (this.es('{')) return [this.tabla()];
    this.espera('(', 'para los argumentos');
    if (this.acepta(')')) return [];
    const args = this.listaExpr();
    this.espera(')', `para cerrar los argumentos de la línea ${tok.linea}`);
    return args;
  }

  private tabla(): Expr {
    const tok = this.espera('{', 'para abrir la tabla');
    const campos: Campo[] = [];
    while (!this.es('}')) {
      if (this.es('[')) {
        this.tomar();
        const clave = this.expr();
        this.espera(']', 'en la clave de la tabla');
        this.espera('=', 'después de la clave de la tabla');
        campos.push({ tipo: 'clave', clave, valor: this.expr() });
      } else if (this.actual.tipo === 'nombre' && this.es('=', this.ver())) {
        const n = this.tomar();
        this.tomar();
        campos.push({ tipo: 'nombre', nombre: n.valor, valor: this.expr() });
      } else campos.push({ tipo: 'lista', valor: this.expr() });
      if (!this.acepta(',') && !this.acepta(';')) break;
    }
    this.espera('}', `para cerrar la tabla de la línea ${tok.linea}`);
    return this.cerrar({ k: 'tabla', campos, ...this.pos(tok) });
  }

  // --- Tipos: se leen para avanzar sobre ellos, sin construir nada -------------------------

  private saltarHasta(cierre: '>' | ')' | '}' | ']') {
    const abre: Record<string, string> = { '>': '<', ')': '(', '}': '{', ']': '[' };
    let nivel = 1;
    while (nivel > 0) {
      if (this.actual.tipo === 'fin') this.fallar(`Falta «${cierre}» en una anotación de tipo.`);
      const v = this.tomar().valor;
      if (v === abre[cierre]) nivel++;
      else if (v === cierre) nivel--;
    }
  }

  private cadena(tok: Token): Expr {
    if (tok.tipo !== 'interpolada') return { k: 'cadena', valor: tok.valor, ...this.pos(tok) };
    return { k: 'cadena', valor: tok.valor, interpolada: true, partes: partesInterpoladas(tok), ...this.pos(tok) };
  }

  /** Lee un tipo: number, string?, {x: number}, (a: T) -> U, A | B, typeof(x), Modulo.Tipo<T>… */
  tipo(permitirLista = false) {
    const uno = () => {
      if (this.acepta('(')) {
        this.saltarHasta(')');
        if (this.acepta('->')) this.tipo(true);
      } else if (this.acepta('{')) this.saltarHasta('}');
      else if (this.actual.tipo === 'nombre' && this.actual.valor === 'typeof') {
        this.tomar();
        this.espera('(', 'después de typeof');
        this.saltarHasta(')');
      } else if (this.acepta('...')) uno();
      else if (this.actual.tipo === 'cadena' || this.es('nil') || this.es('true') || this.es('false')) this.tomar();
      else {
        this.nombre('como tipo');
        while (this.acepta('.')) this.nombre('como tipo');
        if (this.acepta('<')) this.saltarHasta('>');
      }
      while (this.acepta('?'));
    };
    if (this.es('|') || this.es('&')) this.tomar();
    uno();
    while (this.acepta('|') || this.acepta('&')) uno();
    if (permitirLista) while (this.acepta(',')) uno();
  }
}

/**
 * Las expresiones entre llaves de un texto con ` (`Récord {record}`), ya analizadas y con su
 * posición real en el archivo, para que cuenten como usos de las variables.
 */
function partesInterpoladas(tok: Token): Expr[] {
  const texto = tok.valor;
  const partes: Expr[] = [];
  for (let i = 0; i < texto.length; i++) {
    if (texto[i] === '\\') {
      i++;
      continue;
    }
    if (texto[i] !== '{') continue;
    // Busca la llave que cierra, saltando tablas anidadas y textos entre comillas.
    let nivel = 1;
    let j = i + 1;
    for (; j < texto.length && nivel > 0; j++) {
      const c = texto[j];
      if (c === '{') nivel++;
      else if (c === '}') nivel--;
      else if (c === '"' || c === "'") for (j++; j < texto.length && texto[j] !== c; j++) if (texto[j] === '\\') j++;
    }
    if (nivel > 0) throw new ErrorLuau('Una llave «{» dentro de un texto con ` nunca se cierra.', tok.linea, tok.col);
    partes.push(exprEn(tok, i + 1, j - 1));
    i = j - 1;
  }
  return partes;
}

/** Analiza `tok.valor[desde, hasta)` como una expresión, con las posiciones del archivo original. */
function exprEn(tok: Token, desde: number, hasta: number): Expr {
  // Línea y columna donde empieza el trozo (el texto empieza justo después de la `).
  let linea = tok.linea;
  let col = tok.col + 1;
  for (let k = 0; k < desde; k++) {
    if (tok.valor[k] === '\n') {
      linea++;
      col = 1;
    } else col++;
  }
  const base = tok.inicio + 1 + desde;
  const mover = <T extends { linea: number; col: number }>(x: T): T => ({
    ...x,
    col: x.linea === 1 ? x.col + col - 1 : x.col,
    linea: x.linea + linea - 1,
  });
  try {
    const tokens = tokenizar(tok.valor.slice(desde, hasta)).tokens.map((t) => ({ ...mover(t), inicio: t.inicio + base, final: t.final + base }));
    const p = new Parser(tokens);
    const e = p.expr();
    if (p.actual.tipo !== 'fin') p.fallar(`Sobra «${p.actual.valor}» dentro de las llaves del texto.`);
    return e;
  } catch (err) {
    if (err instanceof ErrorLuau && !(err as { movido?: boolean }).movido) {
      const m = mover({ linea: err.linea, col: err.col });
      throw Object.assign(new ErrorLuau(err.message, m.linea, m.col), { movido: true });
    }
    throw err;
  }
}
