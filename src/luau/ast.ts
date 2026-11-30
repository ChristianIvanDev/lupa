/** Árbol de sintaxis de Luau. Cada nodo sabe en qué línea empieza para poder señalarla. */

export interface Pos {
  linea: number;
  col: number;
  inicio: number;
  final: number;
}

export type Expr =
  | ({ k: 'nil' | 'true' | 'false' | 'vararg' } & Pos)
  | ({ k: 'numero'; valor: string } & Pos)
  /** En los textos con ` (`Hola {nombre}`), `partes` son las expresiones entre llaves. */
  | ({ k: 'cadena'; valor: string; interpolada?: boolean; partes?: Expr[] } & Pos)
  | ({ k: 'nombre'; nombre: string } & Pos)
  | ({ k: 'miembro'; objeto: Expr; nombre: string } & Pos)
  | ({ k: 'indice'; objeto: Expr; clave: Expr } & Pos)
  | ({ k: 'llamada'; fn: Expr; args: Expr[] } & Pos)
  | ({ k: 'metodo'; objeto: Expr; nombre: string; args: Expr[] } & Pos)
  | ({ k: 'funcion'; params: Param[]; vararg: boolean; cuerpo: Bloque } & Pos)
  | ({ k: 'tabla'; campos: Campo[] } & Pos)
  | ({ k: 'binaria'; op: string; izq: Expr; der: Expr } & Pos)
  | ({ k: 'unaria'; op: string; expr: Expr } & Pos)
  | ({ k: 'parentesis'; expr: Expr } & Pos)
  | ({ k: 'si'; condiciones: { cond: Expr; valor: Expr }[]; sino: Expr } & Pos)
  | ({ k: 'conversion'; expr: Expr } & Pos);

export interface Param extends Pos {
  nombre: string;
}

export type Campo = { tipo: 'lista'; valor: Expr } | { tipo: 'nombre'; nombre: string; valor: Expr } | { tipo: 'clave'; clave: Expr; valor: Expr };

export type Stat =
  | ({ k: 'local'; nombres: Param[]; valores: Expr[] } & Pos)
  | ({ k: 'asignacion'; destinos: Expr[]; valores: Expr[] } & Pos)
  | ({ k: 'compuesta'; op: string; destino: Expr; valor: Expr } & Pos)
  | ({ k: 'llamada'; expr: Expr } & Pos)
  | ({ k: 'do'; cuerpo: Bloque } & Pos)
  | ({ k: 'while'; cond: Expr; cuerpo: Bloque } & Pos)
  | ({ k: 'repeat'; cuerpo: Bloque; cond: Expr } & Pos)
  | ({ k: 'if'; ramas: { cond: Expr; cuerpo: Bloque }[]; sino: Bloque | null } & Pos)
  | ({ k: 'for'; variable: Param; desde: Expr; hasta: Expr; paso: Expr | null; cuerpo: Bloque } & Pos)
  | ({ k: 'forIn'; variables: Param[]; exprs: Expr[]; cuerpo: Bloque } & Pos)
  | ({ k: 'funcion'; ruta: string[]; metodo: string | null; fn: Extract<Expr, { k: 'funcion' }>; nombre: Expr } & Pos)
  | ({ k: 'funcionLocal'; nombre: Param; fn: Extract<Expr, { k: 'funcion' }> } & Pos)
  | ({ k: 'return'; valores: Expr[] } & Pos)
  | ({ k: 'break' | 'continue' } & Pos)
  | ({ k: 'tipo'; nombre: string } & Pos);

export interface Bloque {
  sentencias: Stat[];
}

export type Nodo = Expr | Stat;
export type FuncionExpr = Extract<Expr, { k: 'funcion' }>;
