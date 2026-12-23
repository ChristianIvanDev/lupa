import { indentWithTab } from '@codemirror/commands';
import { HighlightStyle, indentUnit, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { lua } from '@codemirror/legacy-modes/mode/lua';
import { lintGutter, setDiagnostics, type Diagnostic } from '@codemirror/lint';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { basicSetup } from 'codemirror';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { Hallazgo } from '../analisis/motor';

export interface EditorApi {
  irA(linea: number, col?: number): void;
}

interface Props {
  valor: string;
  onCambio: (codigo: string) => void;
  hallazgos: Hallazgo[];
  sintaxis: { mensaje: string; linea: number } | null;
}

const tema = EditorView.theme({
  '&': { backgroundColor: 'var(--surface)', color: 'var(--ink)', fontSize: '14px', height: '100%' },
  '.cm-content': { fontFamily: 'var(--mono)', caretColor: 'var(--accent)', padding: '12px 0' },
  '.cm-gutters': { backgroundColor: 'var(--surface-2)', color: 'var(--muted)', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--accent-soft)' },
  '&.cm-focused': { outline: 'none' },
  '&:focus-within': { outline: '2px solid var(--accent)', outlineOffset: '-2px' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection': { backgroundColor: 'var(--accent-soft) !important' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)' },
  '.cm-tooltip': { backgroundColor: 'var(--surface)', border: '1px solid var(--line-strong)', borderRadius: '8px' },
});

// Colores con las variables de la página: se leen en modo claro y oscuro.
const colores = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.operatorKeyword], color: 'var(--codigo-palabra)', fontWeight: '600' },
  { tag: [t.string, t.special(t.string)], color: 'var(--codigo-texto)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--codigo-numero)' },
  { tag: t.comment, color: 'var(--muted)', fontStyle: 'italic' },
  { tag: [t.function(t.variableName), t.standard(t.variableName)], color: 'var(--codigo-funcion)' },
]);

const SEVERIDAD: Record<Hallazgo['severidad'], Diagnostic['severity']> = { error: 'error', aviso: 'warning', sugerencia: 'info' };

export const Editor = forwardRef<EditorApi, Props>(function Editor({ valor, onCambio, hallazgos, sintaxis }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const vista = useRef<EditorView | null>(null);
  const cambio = useRef(onCambio);
  cambio.current = onCambio;

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: valor,
        extensions: [
          basicSetup,
          StreamLanguage.define(lua),
          indentUnit.of('\t'),
          EditorState.tabSize.of(4),
          keymap.of([indentWithTab]),
          tema,
          syntaxHighlighting(colores),
          lintGutter(),
          EditorView.contentAttributes.of({ 'aria-label': 'Código Luau a analizar', tabindex: '0' }),
          EditorView.updateListener.of((u) => u.docChanged && cambio.current(u.state.doc.toString())),
        ],
      }),
    });
    vista.current = v;
    return () => v.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Si el código cambia desde fuera (un ejemplo, un enlace compartido), se reemplaza.
  useEffect(() => {
    const v = vista.current;
    if (v && v.state.doc.toString() !== valor) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: valor } });
  }, [valor]);

  // Subrayado de los hallazgos y del error de sintaxis, con su mensaje al pasar el cursor.
  useEffect(() => {
    const v = vista.current;
    if (!v) return;
    const largo = v.state.doc.length;
    const diags: Diagnostic[] = hallazgos
      .filter((h) => h.inicio < largo)
      .map((h) => {
        // Solo se subraya la primera línea: en una llamada que abarca una función entera, subrayar todo tapa el código.
        const finLinea = v.state.doc.lineAt(h.inicio).to;
        const to = Math.min(Math.max(h.final, h.inicio + 1), finLinea > h.inicio ? finLinea : h.inicio + 1, largo);
        return { from: h.inicio, to, severity: SEVERIDAD[h.severidad], message: h.mensaje };
      });
    if (sintaxis && sintaxis.linea <= v.state.doc.lines) {
      const linea = v.state.doc.line(sintaxis.linea);
      diags.push({ from: linea.from, to: Math.max(linea.to, linea.from + 1) > largo ? largo : Math.max(linea.to, linea.from), severity: 'error', message: sintaxis.mensaje });
    }
    v.dispatch(setDiagnostics(v.state, diags));
  }, [hallazgos, sintaxis, valor]);

  useImperativeHandle(ref, () => ({
    irA(linea, col = 1) {
      const v = vista.current;
      if (!v || linea > v.state.doc.lines) return;
      const l = v.state.doc.line(linea);
      const pos = Math.min(l.from + col - 1, l.to);
      v.dispatch({ selection: EditorSelection.cursor(pos), effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
      v.focus();
    },
  }));

  return <div className="editor" ref={host} />;
});
