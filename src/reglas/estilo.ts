import type { Regla } from '../analisis/motor';

export const globalNueva: Regla = {
  id: 'variable-global',
  titulo: 'Variable global sin querer',
  categoria: 'estilo',
  severidad: 'aviso',
  resumen: 'Se asigna una variable que no fue declarada con «local»: queda global.',
  porque:
    'Sin «local», la variable es visible desde cualquier parte del script y es más lenta de leer. Si otro script o función usa el mismo nombre, se pisan entre sí y aparecen errores difíciles de encontrar.',
  antes: 'puntos = 0\nfunction sumar()\n\tpuntos += 1\nend',
  despues: 'local puntos = 0\nlocal function sumar()\n\tpuntos += 1\nend',
  revisar({ ambitos, reportar }) {
    // Solo la primera asignación de cada nombre: la que la crea.
    const vistos = new Set<string>();
    for (const g of ambitos.globalesAsignadas) {
      if (vistos.has(g.nombre)) continue;
      vistos.add(g.nombre);
      reportar(
        g,
        g.esFuncion
          ? `La función «${g.nombre}» es global. Usa «local function ${g.nombre}» si solo se usa en este script.`
          : `«${g.nombre}» es una variable global. Declárala con «local ${g.nombre}».`,
      );
    }
  },
};

export const nombreNoDefinido: Regla = {
  id: 'nombre-no-definido',
  titulo: 'Nombre que no existe',
  categoria: 'errores',
  severidad: 'error',
  resumen: 'Se usa un nombre que no se declaró en ningún lado.',
  porque:
    'Leer una variable que no existe da nil, y llamarla rompe el script con «attempt to call a nil value». Casi siempre es un error de escritura (prnit en vez de print) o una variable declarada dentro de otro bloque.',
  antes: 'local jugadores = game:GetService("Players")\nprint(jugador.Name)',
  despues: 'local jugadores = game:GetService("Players")\nprint(jugadores.LocalPlayer.Name)',
  revisar({ ambitos, reportar }) {
    const asignadas = new Set(ambitos.globalesAsignadas.map((g) => g.nombre));
    for (const g of ambitos.globalesLeidas) {
      if (asignadas.has(g.nombre)) continue; // es global, pero existe: ya la señala otra regla
      reportar(g, `«${g.nombre}» no está definido. ¿Está bien escrito o se declaró dentro de otro bloque?`);
    }
  },
};

export const localSinUsar: Regla = {
  id: 'local-sin-usar',
  titulo: 'Variable que nunca se usa',
  categoria: 'estilo',
  severidad: 'sugerencia',
  resumen: 'Se declara una variable local que nunca se lee.',
  porque:
    'Una variable que no se usa suele ser un resto de una versión anterior o una señal de que algo no quedó conectado. Si es a propósito (por ejemplo, un valor que se ignora), nómbrala con guion bajo: «_».',
  antes: 'local Players = game:GetService("Players")\nlocal TweenService = game:GetService("TweenService")\nprint(Players.MaxPlayers)',
  despues: 'local Players = game:GetService("Players")\nprint(Players.MaxPlayers)',
  revisar({ ambitos, reportar }) {
    for (const d of ambitos.declaraciones) {
      if (d.lecturas > 0 || d.nombre.startsWith('_') || d.tipo === 'parametro' || d.tipo === 'for') continue;
      reportar(d, d.tipo === 'funcion' ? `La función «${d.nombre}» nunca se llama.` : `«${d.nombre}» se declara pero nunca se usa.`);
    }
  },
};

export const sombraGlobal: Regla = {
  id: 'tapa-global',
  titulo: 'Local que tapa una global de Roblox',
  categoria: 'estilo',
  severidad: 'aviso',
  resumen: 'Una variable local usa el nombre de una global de Lua o Roblox.',
  porque:
    'Al llamar «table», «string» o «game» a una variable propia, desde ahí ya no puedes usar la biblioteca original en ese bloque: «table.insert» deja de funcionar y el error parece no tener sentido.',
  antes: 'local table = workspace.Mesa\ntable.insert(lista, 1) -- ya no es la biblioteca table',
  despues: 'local mesa = workspace.Mesa\ntable.insert(lista, 1)',
  revisar({ ambitos, reportar }) {
    for (const d of ambitos.sombras) reportar(d, `«${d.nombre}» tapa la global del mismo nombre en este bloque. Usa otro nombre.`);
  },
};

export const REGLAS_ESTILO = [nombreNoDefinido, globalNueva, sombraGlobal, localSinUsar];
