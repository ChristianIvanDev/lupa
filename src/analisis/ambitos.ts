import type { Bloque, Expr, Param, Pos, Stat } from '../luau/ast';

/** Globales que existen en Roblox: leerlas o llamarlas no es un error. */
export const GLOBALES_ROBLOX = new Set([
  // Lua y Luau
  'assert', 'error', 'getmetatable', 'setmetatable', 'ipairs', 'pairs', 'next', 'pcall', 'xpcall', 'print', 'warn',
  'rawequal', 'rawget', 'rawset', 'rawlen', 'select', 'tonumber', 'tostring', 'type', 'typeof', 'unpack', 'require',
  'newproxy', 'gcinfo', 'loadstring', 'collectgarbage', '_G', '_VERSION',
  'table', 'string', 'math', 'os', 'debug', 'coroutine', 'utf8', 'bit32', 'buffer', 'task',
  // Roblox
  'game', 'workspace', 'Workspace', 'script', 'plugin', 'shared', 'settings', 'UserSettings', 'version',
  'tick', 'time', 'elapsedTime', 'wait', 'spawn', 'delay', 'Delay', 'Spawn', 'Wait', 'ypcall', 'stats', 'Stats',
  'Instance', 'Vector3', 'Vector2', 'Vector3int16', 'Vector2int16', 'CFrame', 'Color3', 'BrickColor', 'UDim', 'UDim2',
  'Enum', 'Ray', 'Region3', 'Region3int16', 'TweenInfo', 'NumberRange', 'NumberSequence', 'NumberSequenceKeypoint',
  'ColorSequence', 'ColorSequenceKeypoint', 'Rect', 'Random', 'DateTime', 'PhysicalProperties', 'Axes', 'Faces',
  'OverlapParams', 'RaycastParams', 'PathWaypoint', 'Font', 'SharedTable', 'CatalogSearchParams', 'DockWidgetPluginGuiInfo',
  'FloatCurveKey', 'RotationCurveKey', 'Content', 'Secret', 'vector',
]);

/** Globales que de verdad duele tapar (las bibliotecas y objetos principales). */
const TAPAR_IMPORTA = new Set(['table', 'string', 'math', 'task', 'game', 'workspace', 'script', 'Instance', 'Vector3', 'CFrame', 'Enum', 'print', 'pairs', 'ipairs', 'type', 'typeof', 'require', 'tostring', 'tonumber']);

export interface Declaracion extends Pos {
  nombre: string;
  tipo: 'local' | 'parametro' | 'funcion' | 'for';
  /** Cuántas veces se lee (asignarle un valor no cuenta como usarla). */
  lecturas: number;
}

export interface Ambitos {
  declaraciones: Declaracion[];
  /** Asignaciones a nombres que no son locales: crean (o cambian) una variable global. */
  globalesAsignadas: (Pos & { nombre: string; esFuncion: boolean })[];
  /** Lecturas de nombres que no son locales ni globales conocidas. */
  globalesLeidas: (Pos & { nombre: string })[];
  /** Locales que tapan una global de Lua o Roblox («local table = …»). */
  sombras: Declaracion[];
}

/**
 * Resuelve cada nombre a su declaración siguiendo las reglas de alcance de Luau: un `local` vale
 * desde la línea siguiente, los parámetros dentro de su función, la variable de un `for` dentro
 * del ciclo, y en `repeat … until` la condición ve las variables del cuerpo.
 */
export function analizarAmbitos(programa: Bloque): Ambitos {
  const res: Ambitos = { declaraciones: [], globalesAsignadas: [], globalesLeidas: [], sombras: [] };
  const pila: Map<string, Declaracion>[] = [new Map()];

  const declarar = (p: Param, tipo: Declaracion['tipo']) => {
    const d: Declaracion = { ...p, nombre: p.nombre, tipo, lecturas: 0 };
    pila[pila.length - 1].set(p.nombre, d);
    res.declaraciones.push(d);
    if (TAPAR_IMPORTA.has(p.nombre) && tipo !== 'parametro') res.sombras.push(d);
    return d;
  };
  const buscar = (nombre: string): Declaracion | undefined => {
    for (let i = pila.length - 1; i >= 0; i--) {
      const d = pila[i].get(nombre);
      if (d) return d;
    }
    return undefined;
  };
  const conAmbito = (fn: () => void) => {
    pila.push(new Map());
    fn();
    pila.pop();
  };

  const expr = (e: Expr): void => {
    switch (e.k) {
      case 'nombre': {
        const d = buscar(e.nombre);
        if (d) d.lecturas++;
        else if (!GLOBALES_ROBLOX.has(e.nombre)) res.globalesLeidas.push({ ...e, nombre: e.nombre });
        return;
      }
      case 'funcion':
        return conAmbito(() => {
          if (e.params[0]?.nombre === 'self') declarar(e.params[0], 'parametro').lecturas++; // self implícito no se reporta
          for (const p of e.params) if (p.nombre !== 'self') declarar(p, 'parametro');
          bloque(e.cuerpo, false);
        });
      case 'cadena':
        return e.partes?.forEach(expr);
      case 'miembro':
        return expr(e.objeto);
      case 'indice':
        expr(e.objeto);
        return expr(e.clave);
      case 'llamada':
        expr(e.fn);
        return e.args.forEach(expr);
      case 'metodo':
        expr(e.objeto);
        return e.args.forEach(expr);
      case 'tabla':
        return e.campos.forEach((c) => {
          if (c.tipo === 'clave') expr(c.clave);
          expr(c.valor);
        });
      case 'binaria':
        expr(e.izq);
        return expr(e.der);
      case 'unaria':
      case 'parentesis':
      case 'conversion':
        return expr(e.expr);
      case 'si':
        e.condiciones.forEach((c) => {
          expr(c.cond);
          expr(c.valor);
        });
        return expr(e.sino);
    }
  };

  /** Asignar a un nombre: si no es local, es una global. Asignar no cuenta como leer. */
  const destino = (d: Expr, esFuncion = false) => {
    if (d.k === 'nombre') {
      if (!buscar(d.nombre)) res.globalesAsignadas.push({ ...d, nombre: d.nombre, esFuncion });
    } else expr(d);
  };

  const sentencia = (s: Stat): void => {
    switch (s.k) {
      case 'local':
        s.valores.forEach(expr); // `local x = x` lee la x de afuera
        return void s.nombres.forEach((n) => declarar(n, 'local'));
      case 'funcionLocal':
        declarar(s.nombre, 'funcion'); // declarada antes del cuerpo: permite recursión
        return expr(s.fn);
      case 'funcion':
        if (s.nombre.k === 'nombre') destino(s.nombre, true);
        else expr(s.nombre);
        return expr(s.fn);
      case 'asignacion':
        s.valores.forEach(expr);
        return s.destinos.forEach((d) => destino(d));
      case 'compuesta':
        // `x += 1` lee y escribe x.
        expr(s.destino);
        return expr(s.valor);
      case 'llamada':
        return expr(s.expr);
      case 'do':
        return bloque(s.cuerpo, true);
      case 'while':
        expr(s.cond);
        return bloque(s.cuerpo, true);
      case 'repeat':
        return conAmbito(() => {
          bloque(s.cuerpo, false);
          expr(s.cond); // la condición ve los locales del cuerpo
        });
      case 'if':
        s.ramas.forEach((r) => {
          expr(r.cond);
          bloque(r.cuerpo, true);
        });
        if (s.sino) bloque(s.sino, true);
        return;
      case 'for':
        expr(s.desde);
        expr(s.hasta);
        if (s.paso) expr(s.paso);
        return conAmbito(() => {
          declarar(s.variable, 'for');
          bloque(s.cuerpo, false);
        });
      case 'forIn':
        s.exprs.forEach(expr);
        return conAmbito(() => {
          s.variables.forEach((v) => declarar(v, 'for'));
          bloque(s.cuerpo, false);
        });
      case 'return':
        return s.valores.forEach(expr);
    }
  };

  const bloque = (b: Bloque, nuevo: boolean) => {
    if (nuevo) conAmbito(() => b.sentencias.forEach(sentencia));
    else b.sentencias.forEach(sentencia);
  };

  bloque(programa, false);
  return res;
}
