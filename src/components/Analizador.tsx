import { useEffect, useMemo, useRef, useState } from 'react';
import { revisarCodigo, type Categoria, type Hallazgo, type Severidad } from '../analisis/motor';
import { EJEMPLOS } from '../ejemplos';
import { NOMBRE_CATEGORIA, porId, REGLAS } from '../reglas';
import { Editor, type EditorApi } from './Editor';

const ETIQUETA: Record<Severidad, string> = { error: 'Error', aviso: 'Aviso', sugerencia: 'Sugerencia' };

/** Espera a que se deje de escribir un momento antes de volver a analizar. */
function useRetrasado<T>(valor: T, ms: number): T {
  const [v, setV] = useState(valor);
  useEffect(() => {
    const id = setTimeout(() => setV(valor), ms);
    return () => clearTimeout(id);
  }, [valor, ms]);
  return v;
}

export function Codigo({ texto }: { texto: string }) {
  return (
    <pre className="ejemplo-codigo">
      <code>{texto}</code>
    </pre>
  );
}

function Tarjeta({ h, onIr }: { h: Hallazgo; onIr: () => void }) {
  const regla = porId(h.regla)!;
  return (
    <li className={`hallazgo hallazgo-${h.severidad}`}>
      <button className="hallazgo-cabeza" onClick={onIr} title="Ir a la línea">
        <span className={`sev sev-${h.severidad}`}>{ETIQUETA[h.severidad]}</span>
        <span className="hallazgo-linea">línea {h.linea}</span>
        <span className="hallazgo-titulo">{regla.titulo}</span>
      </button>
      <p className="hallazgo-mensaje">{h.mensaje}</p>
      <details>
        <summary>¿Por qué importa y cómo se arregla?</summary>
        <p>{regla.porque}</p>
        <div className="antes-despues">
          <div>
            <span className="etiqueta-mal">Antes</span>
            <Codigo texto={regla.antes} />
          </div>
          <div>
            <span className="etiqueta-bien">Después</span>
            <Codigo texto={regla.despues} />
          </div>
        </div>
      </details>
    </li>
  );
}

interface Props {
  codigo: string;
  onCodigo: (c: string) => void;
}

export function Analizador({ codigo, onCodigo }: Props) {
  const editor = useRef<EditorApi>(null);
  const [categorias, setCategorias] = useState<Set<Categoria>>(() => new Set(Object.keys(NOMBRE_CATEGORIA) as Categoria[]));
  const retrasado = useRetrasado(codigo, 250);
  const reglas = useMemo(() => REGLAS.filter((r) => categorias.has(r.categoria)), [categorias]);
  const resultado = useMemo(() => revisarCodigo(retrasado, reglas), [retrasado, reglas]);
  const cuenta = (s: Severidad) => resultado.hallazgos.filter((h) => h.severidad === s).length;

  const alternar = (c: Categoria) =>
    setCategorias((prev) => {
      const s = new Set(prev);
      if (s.has(c)) s.delete(c);
      else s.add(c);
      return s;
    });

  return (
    <div className="analizador">
      <section className="panel-editor" aria-label="Tu código">
        <div className="barra">
          <label className="ejemplos">
            <span className="muted small">Ejemplo:</span>
            <select
              aria-label="Ejemplo"
              value=""
              onChange={(e) => {
                const ej = EJEMPLOS.find((x) => x.id === e.target.value);
                if (ej) onCodigo(ej.codigo);
              }}
            >
              <option value="" disabled>
                Elegir un script…
              </option>
              {EJEMPLOS.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-ghost btn-sm" onClick={() => onCodigo('')}>
            Borrar
          </button>
        </div>
        <Editor ref={editor} valor={codigo} onCambio={onCodigo} hallazgos={resultado.hallazgos} sintaxis={resultado.sintaxis} />
      </section>

      <section className="panel-resultados" aria-live="polite" aria-label="Resultados">
        <div className="filtros" role="group" aria-label="Qué revisar">
          {(Object.keys(NOMBRE_CATEGORIA) as Categoria[]).map((c) => (
            <button key={c} className={`filtro ${categorias.has(c) ? 'activo' : ''}`} aria-pressed={categorias.has(c)} onClick={() => alternar(c)}>
              {NOMBRE_CATEGORIA[c]}
            </button>
          ))}
        </div>

        {resultado.sintaxis ? (
          <div className="sintaxis">
            <strong>El código tiene un error de sintaxis en la línea {resultado.sintaxis.linea}</strong>
            <p>{resultado.sintaxis.mensaje}</p>
            <button className="btn btn-sm" onClick={() => editor.current?.irA(resultado.sintaxis!.linea, resultado.sintaxis!.col)}>
              Ir a la línea
            </button>
          </div>
        ) : !codigo.trim() ? (
          <p className="vacio">Pega un script de Roblox o elige un ejemplo para empezar.</p>
        ) : resultado.hallazgos.length === 0 ? (
          <div className="limpio">
            <strong>Sin problemas</strong>
            <p className="muted">No se encontró nada con las {reglas.length} reglas activas.</p>
          </div>
        ) : (
          <>
            <p className="resumen">
              {(['error', 'aviso', 'sugerencia'] as Severidad[]).map((s) => (
                <span key={s} className={`cuenta cuenta-${s}`}>
                  <b>{cuenta(s)}</b> {cuenta(s) === 1 ? ETIQUETA[s].toLowerCase() : `${ETIQUETA[s].toLowerCase()}${s === 'error' ? 'es' : 's'}`}
                </span>
              ))}
            </p>
            <ol className="hallazgos">
              {resultado.hallazgos.map((h) => (
                <Tarjeta key={`${h.regla}-${h.inicio}`} h={h} onIr={() => editor.current?.irA(h.linea, h.col)} />
              ))}
            </ol>
          </>
        )}
      </section>
    </div>
  );
}
