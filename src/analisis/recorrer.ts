import type { Bloque, Expr, Nodo, Stat } from '../luau/ast';

/** Los nodos hijos de un nodo, en orden de lectura. */
export function hijos(n: Nodo): Nodo[] {
  switch (n.k) {
    case 'cadena':
      return n.partes ?? [];
    case 'miembro':
      return [n.objeto];
    case 'indice':
      return [n.objeto, n.clave];
    case 'llamada':
      return 'fn' in n ? [n.fn, ...n.args] : [n.expr];
    case 'metodo':
      return [n.objeto, ...n.args];
    case 'funcion':
      return 'cuerpo' in n ? n.cuerpo.sentencias : [n.nombre, n.fn];
    case 'tabla':
      return n.campos.flatMap((c) => (c.tipo === 'clave' ? [c.clave, c.valor] : [c.valor]));
    case 'binaria':
      return [n.izq, n.der];
    case 'unaria':
    case 'parentesis':
    case 'conversion':
      return [n.expr];
    case 'si':
      return [...n.condiciones.flatMap((c) => [c.cond, c.valor]), n.sino];
    case 'local':
      return n.valores;
    case 'asignacion':
      return [...n.destinos, ...n.valores];
    case 'compuesta':
      return [n.destino, n.valor];
    case 'do':
      return n.cuerpo.sentencias;
    case 'while':
      return [n.cond, ...n.cuerpo.sentencias];
    case 'repeat':
      return [...n.cuerpo.sentencias, n.cond];
    case 'if':
      return [...n.ramas.flatMap((r) => [r.cond, ...r.cuerpo.sentencias]), ...(n.sino?.sentencias ?? [])];
    case 'for':
      return [n.desde, n.hasta, ...(n.paso ? [n.paso] : []), ...n.cuerpo.sentencias];
    case 'forIn':
      return [...n.exprs, ...n.cuerpo.sentencias];
    case 'funcionLocal':
      return [n.fn];
    case 'return':
      return n.valores;
    default:
      return [];
  }
}

/**
 * Recorre el árbol en profundidad. `visitar` recibe cada nodo y la cadena de sus ancestros
 * (el más cercano al final), para que las reglas sepan, por ejemplo, si están dentro de un ciclo.
 */
export function recorrer(bloque: Bloque, visitar: (n: Nodo, padres: readonly Nodo[]) => void): void {
  const padres: Nodo[] = [];
  const ir = (n: Nodo) => {
    visitar(n, padres);
    padres.push(n);
    for (const h of hijos(n)) ir(h);
    padres.pop();
  };
  for (const s of bloque.sentencias) ir(s);
}

// --- Ayudas para las reglas -----------------------------------------------------------------

/** «game.Players.LocalPlayer» → "game.Players.LocalPlayer"; null si no es una ruta simple. */
export function ruta(e: Expr): string | null {
  if (e.k === 'nombre') return e.nombre;
  if (e.k === 'miembro') {
    const base = ruta(e.objeto);
    return base === null ? null : `${base}.${e.nombre}`;
  }
  if (e.k === 'parentesis') return ruta(e.expr);
  return null;
}

/** El nombre de la función llamada: «print», «task.wait», «Instance.new». */
export function nombreLlamada(n: Nodo): string | null {
  return n.k === 'llamada' && 'fn' in n ? ruta(n.fn) : null;
}

export const esCiclo = (n: Nodo) => n.k === 'while' || n.k === 'repeat' || n.k === 'for' || n.k === 'forIn';

export const esFuncion = (n: Nodo): n is Extract<Expr, { k: 'funcion' }> => n.k === 'funcion' && 'cuerpo' in n;

/** La llamada `algo:Connect(fn)` cuyo callback es esta función, si lo es. */
export function conexionDeCallback(fn: Nodo, padre: Nodo | undefined): Extract<Expr, { k: 'metodo' }> | null {
  if (!padre || padre.k !== 'metodo' || !/^(Connect|connect|Once|ConnectParallel)$/.test(padre.nombre)) return null;
  return padre.args.includes(fn as Expr) ? padre : null;
}

/** ¿Contiene el bloque, en cualquier nivel y sin entrar en otras funciones, un nodo que cumpla? */
export function contiene(nodos: readonly Nodo[], cumple: (n: Nodo) => boolean, entrarEnFunciones = false): boolean {
  for (const n of nodos) {
    if (cumple(n)) return true;
    if (!entrarEnFunciones && esFuncion(n)) continue;
    if (contiene(hijos(n), cumple, entrarEnFunciones)) return true;
  }
  return false;
}

export type { Stat };
