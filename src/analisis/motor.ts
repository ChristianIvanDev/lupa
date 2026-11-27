import type { Nodo, Pos } from '../luau/ast';
import { ErrorLuau } from '../luau/lexer';
import { analizar, type Programa } from '../luau/parser';
import { analizarAmbitos, type Ambitos } from './ambitos';

export type Severidad = 'error' | 'aviso' | 'sugerencia';
export type Categoria = 'errores' | 'seguridad' | 'rendimiento' | 'obsoleto' | 'estilo';

export interface Hallazgo extends Pos {
  regla: string;
  severidad: Severidad;
  mensaje: string;
}

export interface Contexto {
  programa: Programa;
  ambitos: Ambitos;
  /** Reporta un problema en la posición de un nodo. El mensaje concreto es opcional. */
  reportar(pos: Pos, mensaje?: string): void;
}

export interface Regla {
  id: string;
  titulo: string;
  categoria: Categoria;
  severidad: Severidad;
  /** Qué detecta, en una frase. */
  resumen: string;
  /** Por qué es un problema, explicado para quien está aprendiendo. */
  porque: string;
  antes: string;
  despues: string;
  revisar(ctx: Contexto): void;
}

export interface Resultado {
  hallazgos: Hallazgo[];
  /** Error de sintaxis: si existe, el código no se pudo analizar. */
  sintaxis: { mensaje: string; linea: number; col: number } | null;
}

const ORDEN: Record<Severidad, number> = { error: 0, aviso: 1, sugerencia: 2 };

/** Analiza un script con las reglas dadas. Nunca lanza: un error de sintaxis se devuelve como dato. */
export function revisarCodigo(fuente: string, reglas: readonly Regla[]): Resultado {
  let programa: Programa;
  try {
    programa = analizar(fuente);
  } catch (e) {
    if (e instanceof ErrorLuau) return { hallazgos: [], sintaxis: { mensaje: e.message, linea: e.linea, col: e.col } };
    throw e;
  }
  const ambitos = analizarAmbitos(programa.cuerpo);
  const hallazgos: Hallazgo[] = [];
  const vistos = new Set<string>();
  for (const regla of reglas) {
    regla.revisar({
      programa,
      ambitos,
      reportar(pos, mensaje) {
        // La misma regla no se reporta dos veces en el mismo lugar.
        const clave = `${regla.id}:${pos.inicio}`;
        if (vistos.has(clave)) return;
        vistos.add(clave);
        hallazgos.push({ regla: regla.id, severidad: regla.severidad, mensaje: mensaje ?? regla.resumen, linea: pos.linea, col: pos.col, inicio: pos.inicio, final: pos.final });
      },
    });
  }
  hallazgos.sort((a, b) => a.linea - b.linea || a.col - b.col || ORDEN[a.severidad] - ORDEN[b.severidad]);
  return { hallazgos, sintaxis: null };
}

export type { Nodo };
