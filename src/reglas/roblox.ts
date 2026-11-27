import type { Expr, Nodo } from '../luau/ast';
import type { Regla } from '../analisis/motor';
import { conexionDeCallback, contiene, esCiclo, esFuncion, nombreLlamada, recorrer, ruta } from '../analisis/recorrer';

type Metodo = Extract<Expr, { k: 'metodo' }>;
const esMetodo = (n: Nodo, ...nombres: string[]): n is Metodo => n.k === 'metodo' && nombres.includes(n.nombre);

/** ¿Este nombre global fue redefinido por el script? (entonces no es el de Roblox) */
const redefinido = (ctx: Parameters<Regla['revisar']>[0], nombre: string) => ctx.ambitos.declaraciones.some((d) => d.nombre === nombre);

// --- API obsoleta ------------------------------------------------------------------------------

export const waitObsoleto: Regla = {
  id: 'wait-obsoleto',
  titulo: 'wait() está obsoleto',
  categoria: 'obsoleto',
  severidad: 'aviso',
  resumen: 'wait() está obsoleto: usa task.wait().',
  porque:
    'wait() espera como mínimo unos 0.03 segundos aunque le pidas menos, se retrasa cuando el servidor está ocupado y Roblox ya no lo mejora. task.wait() es más preciso, se reanuda en el siguiente ciclo del motor y devuelve el tiempo real que esperó.',
  antes: 'while true do\n\twait(1)\n\tsoltarMoneda()\nend',
  despues: 'while true do\n\ttask.wait(1)\n\tsoltarMoneda()\nend',
  revisar(ctx) {
    if (redefinido(ctx, 'wait')) return;
    recorrer(ctx.programa.cuerpo, (n) => {
      const nombre = nombreLlamada(n);
      if (nombre === 'wait' || nombre === 'Wait') ctx.reportar(n, `«${nombre}()» está obsoleto: usa «task.wait()», que es más preciso.`);
    });
  },
};

export const spawnObsoleto: Regla = {
  id: 'spawn-obsoleto',
  titulo: 'spawn() y delay() están obsoletos',
  categoria: 'obsoleto',
  severidad: 'aviso',
  resumen: 'spawn() y delay() están obsoletos: usa task.spawn() y task.delay().',
  porque:
    'spawn() no arranca la función de inmediato: espera al siguiente ciclo y puede retrasarse bastante si el servidor está cargado. task.spawn() la ejecuta al instante y task.delay() espera exactamente lo que le pides.',
  antes: 'spawn(function()\n\tanimarPuerta()\nend)\ndelay(5, cerrarPuerta)',
  despues: 'task.spawn(function()\n\tanimarPuerta()\nend)\ntask.delay(5, cerrarPuerta)',
  revisar(ctx) {
    recorrer(ctx.programa.cuerpo, (n) => {
      const nombre = nombreLlamada(n);
      if (!nombre || !/^(spawn|delay|Spawn|Delay)$/.test(nombre) || redefinido(ctx, nombre)) return;
      ctx.reportar(n, `«${nombre}()» está obsoleto: usa «task.${nombre.toLowerCase()}()».`);
    });
  },
};

/** Métodos viejos (en minúscula o retirados) y su reemplazo actual. */
const METODOS_VIEJOS: Record<string, string> = {
  connect: 'Connect',
  disconnect: 'Disconnect',
  wait: 'Wait',
  isA: 'IsA',
  findFirstChild: 'FindFirstChild',
  getChildren: 'GetChildren',
  children: 'GetChildren',
  clone: 'Clone',
  destroy: 'Destroy',
  remove: 'Destroy',
  Remove: 'Destroy',
  service: 'GetService',
  getService: 'GetService',
  isDescendantOf: 'IsDescendantOf',
  getPlayerFromCharacter: 'GetPlayerFromCharacter',
};

export const metodoViejo: Regla = {
  id: 'metodo-obsoleto',
  titulo: 'Método con nombre obsoleto',
  categoria: 'obsoleto',
  severidad: 'aviso',
  resumen: 'Se usa la versión vieja de un método de Roblox.',
  porque:
    'Las versiones en minúscula (:connect, :isA, :clone) y :Remove() son restos de las primeras versiones de Roblox. Siguen funcionando por compatibilidad, pero no reciben mejoras y pueden desaparecer. :Remove() además no destruye el objeto: solo lo saca del juego y deja sus conexiones vivas.',
  antes: 'parte.Touched:connect(alTocar)\nif hit:isA("Part") then\n\thit:Remove()\nend',
  despues: 'parte.Touched:Connect(alTocar)\nif hit:IsA("Part") then\n\thit:Destroy()\nend',
  revisar(ctx) {
    recorrer(ctx.programa.cuerpo, (n) => {
      if (n.k !== 'metodo' || !(n.nombre in METODOS_VIEJOS)) return;
      const nuevo = METODOS_VIEJOS[n.nombre];
      ctx.reportar(n, `«:${n.nombre}()» es la versión obsoleta: usa «:${nuevo}()»${n.nombre.toLowerCase() === 'remove' ? ', que sí libera el objeto y sus conexiones' : ''}.`);
    });
  },
};

// --- Rendimiento -------------------------------------------------------------------------------

/** ¿Hay algo en estos nodos que ceda el turno (espere) o salga del ciclo? */
function cedeOSale(nodos: readonly Nodo[]): boolean {
  return contiene(nodos, (n) => {
    if (n.k === 'break' || n.k === 'return') return true;
    const nombre = nombreLlamada(n);
    if (nombre && /^(task\.wait|wait|Wait|coroutine\.yield)$/.test(nombre)) return true;
    // Esperar a un evento (RunService.Heartbeat:Wait()) o a un hijo también cede.
    return n.k === 'metodo' && /^(Wait|WaitForChild|InvokeServer|InvokeClient|GetAsync|SetAsync|UpdateAsync|PlayAsync|LoadAsync)$/.test(n.nombre);
  });
}

export const cicloSinEspera: Regla = {
  id: 'ciclo-sin-espera',
  titulo: 'Ciclo infinito sin espera',
  categoria: 'rendimiento',
  severidad: 'error',
  resumen: 'Un «while true do» que nunca espera congela el juego.',
  porque:
    'Roblox ejecuta un script a la vez: un ciclo que nunca cede el turno no deja avanzar nada más. El juego se congela y, tras unos segundos, Roblox corta el script con «Script timeout: exhausted allowed execution time». Cada vuelta necesita un task.wait() o esperar a un evento.',
  antes: 'while true do\n\tparte.Orientation += Vector3.new(0, 1, 0)\nend',
  despues: 'while true do\n\tparte.Orientation += Vector3.new(0, 1, 0)\n\ttask.wait()\nend',
  revisar(ctx) {
    recorrer(ctx.programa.cuerpo, (n) => {
      if ((n.k === 'while' && n.cond.k === 'true') || (n.k === 'repeat' && n.cond.k === 'false')) {
        if (!cedeOSale(n.cuerpo.sentencias)) ctx.reportar(n);
      }
    });
  },
};

export const instanceNewPadre: Regla = {
  id: 'instance-new-padre',
  titulo: 'Instance.new con el padre como segundo argumento',
  categoria: 'rendimiento',
  severidad: 'aviso',
  resumen: 'Instance.new(clase, padre) es lento: asigna Parent al final.',
  porque:
    'Si el objeto entra al juego desde el principio, cada propiedad que le cambias después se replica a los jugadores y vuelve a calcular la física. Configurarlo primero y asignar Parent al final hace todo de una vez; Roblox lo recomienda explícitamente.',
  antes: 'local parte = Instance.new("Part", workspace)\nparte.Size = Vector3.new(4, 1, 4)\nparte.Anchored = true',
  despues: 'local parte = Instance.new("Part")\nparte.Size = Vector3.new(4, 1, 4)\nparte.Anchored = true\nparte.Parent = workspace',
  revisar(ctx) {
    recorrer(ctx.programa.cuerpo, (n) => {
      if (nombreLlamada(n) === 'Instance.new' && n.k === 'llamada' && 'args' in n && n.args.length >= 2) ctx.reportar(n);
    });
  },
};

export const conexionAcumulada: Regla = {
  id: 'conexion-acumulada',
  titulo: 'Conexión que se acumula',
  categoria: 'rendimiento',
  severidad: 'aviso',
  resumen: 'Se conecta un evento dentro de un ciclo o de otro evento sin guardar la conexión.',
  porque:
    'Cada :Connect() crea una conexión nueva que sigue viva hasta que se desconecta o se destruye el objeto. Si se conecta dentro de un ciclo o cada vez que pasa otro evento (por ejemplo, cada vez que el jugador reaparece), las conexiones se acumulan: la función corre varias veces por evento y la memoria crece sin parar.',
  antes:
    'jugador.CharacterAdded:Connect(function(personaje)\n\tRunService.Heartbeat:Connect(function()\n\t\tactualizar(personaje)\n\tend)\nend)',
  despues:
    'jugador.CharacterAdded:Connect(function(personaje)\n\tlocal conexion\n\tconexion = RunService.Heartbeat:Connect(function()\n\t\tactualizar(personaje)\n\tend)\n\tpersonaje.Destroying:Once(function()\n\t\tconexion:Disconnect()\n\tend)\nend)',
  revisar(ctx) {
    recorrer(ctx.programa.cuerpo, (n, padres) => {
      if (!esMetodo(n, 'Connect')) return;
      const padre = padres[padres.length - 1];
      // Si el resultado se guarda (local x = …:Connect, tabla[i] = …), se puede desconectar.
      if (padre?.k !== 'llamada' || 'fn' in padre) return;
      for (let i = padres.length - 1; i >= 0; i--) {
        const p = padres[i];
        if (esCiclo(p)) return ctx.reportar(n, 'Este :Connect() está dentro de un ciclo: se crea una conexión nueva en cada vuelta y nunca se desconecta.');
        if (esFuncion(p)) {
          const conexion = conexionDeCallback(p, padres[i - 1]);
          if (conexion && conexion.nombre !== 'Once')
            return ctx.reportar(n, `Este :Connect() corre cada vez que se dispara «${ruta(conexion.objeto) ?? 'otro evento'}»: las conexiones se acumulan si no se desconectan.`);
          return;
        }
      }
    });
  },
};

const EVENTOS_POR_FRAME = /\.(Heartbeat|RenderStepped|Stepped|PreRender|PreSimulation|PostSimulation)$/;

export const busquedaPorFrame: Regla = {
  id: 'busqueda-por-frame',
  titulo: 'Búsqueda repetida en cada frame',
  categoria: 'rendimiento',
  severidad: 'sugerencia',
  resumen: 'GetService, FindFirstChild o WaitForChild dentro de un evento que corre 60 veces por segundo.',
  porque:
    'Heartbeat y RenderStepped corren en cada frame. Buscar un servicio o un hijo por nombre ahí repite el mismo trabajo 60 veces por segundo. Guarda la referencia en una variable afuera, una sola vez.',
  antes: 'RunService.Heartbeat:Connect(function()\n\tlocal jugadores = game:GetService("Players")\n\tlocal parte = workspace:FindFirstChild("Lava")\n\tmover(parte)\nend)',
  despues:
    'local jugadores = game:GetService("Players")\nlocal parte = workspace:WaitForChild("Lava")\n\nRunService.Heartbeat:Connect(function()\n\tmover(parte)\nend)',
  revisar(ctx) {
    recorrer(ctx.programa.cuerpo, (n, padres) => {
      if (!esMetodo(n, 'GetService', 'FindFirstChild', 'WaitForChild', 'FindFirstChildOfClass', 'FindFirstChildWhichIsA')) return;
      for (let i = padres.length - 1; i >= 0; i--) {
        if (!esFuncion(padres[i])) continue;
        const conexion = conexionDeCallback(padres[i], padres[i - 1]);
        const evento = conexion && ruta(conexion.objeto);
        if (evento && EVENTOS_POR_FRAME.test(evento)) ctx.reportar(n, `«:${n.nombre}()» dentro de ${evento.split('.').pop()} se repite en cada frame: guarda el resultado afuera.`);
        return;
      }
    });
  },
};

export const REGLAS_OBSOLETO = [waitObsoleto, spawnObsoleto, metodoViejo];
export const REGLAS_RENDIMIENTO = [cicloSinEspera, conexionAcumulada, instanceNewPadre, busquedaPorFrame];

