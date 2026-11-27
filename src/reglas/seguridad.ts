import type { Expr, Nodo } from '../luau/ast';
import type { Regla } from '../analisis/motor';
import { conexionDeCallback, contiene, esFuncion, nombreLlamada, recorrer, ruta } from '../analisis/recorrer';

type Funcion = Extract<Expr, { k: 'funcion' }>;

/**
 * Las funciones que responden a un evento cuyo nombre cumple `evento`: conectadas con
 * `X.Evento:Connect(function …)` o asignadas como `X.OnServerInvoke = function …`.
 */
function callbacksDe(cuerpo: Parameters<Regla['revisar']>[0]['programa']['cuerpo'], evento: RegExp, cada: (fn: Funcion, rutaEvento: string) => void) {
  recorrer(cuerpo, (n, padres) => {
    if (n.k === 'asignacion') {
      n.destinos.forEach((d, i) => {
        const r = ruta(d);
        const v = n.valores[i];
        if (r && v && esFuncion(v) && evento.test(r)) cada(v, r);
      });
      return;
    }
    if (!esFuncion(n)) return;
    const conexion = conexionDeCallback(n, padres[padres.length - 1]);
    const r = conexion && ruta(conexion.objeto);
    if (r && evento.test(r)) cada(n, r);
  });
}

const usaNombre = (nodos: readonly Nodo[], nombre: string) => contiene(nodos, (n) => n.k === 'nombre' && n.nombre === nombre, true);

/** ¿Se comprueba el tipo de este parámetro? typeof(x), type(x), tonumber(x), tostring(x)… */
function seValida(nodos: readonly Nodo[], nombre: string): boolean {
  return contiene(
    nodos,
    (n) => {
      const fn = nombreLlamada(n);
      if (!fn || !/^(typeof|type|tonumber|tostring|t\..+|assert|check\w*|validar\w*|Validar\w*|validate\w*)$/i.test(fn)) return false;
      return n.k === 'llamada' && 'args' in n && n.args.some((a) => a.k === 'nombre' && a.nombre === nombre);
    },
    true,
  );
}

export const remotoSinValidar: Regla = {
  id: 'remoto-sin-validar',
  titulo: 'RemoteEvent que confía en el cliente',
  categoria: 'seguridad',
  severidad: 'aviso',
  resumen: 'El servidor usa un valor que manda el cliente sin comprobarlo.',
  porque:
    'Todo lo que llega por un RemoteEvent lo controla el jugador: un exploiter puede mandar cualquier número, texto o tabla, las veces que quiera. Si el servidor usa ese valor directo (para dar monedas, daño o compras), cualquiera puede darse lo que quiera. Comprueba el tipo y el rango de cada valor en el servidor; el primer parámetro, el jugador, sí es confiable.',
  antes: 'Remotos.Comprar.OnServerEvent:Connect(function(jugador, precio)\n\tjugador.leaderstats.Monedas.Value -= precio\nend)',
  despues:
    'Remotos.Comprar.OnServerEvent:Connect(function(jugador, articulo)\n\tif typeof(articulo) ~= "string" then return end\n\tlocal precio = PRECIOS[articulo] -- el precio lo decide el servidor\n\tif not precio then return end\n\tjugador.leaderstats.Monedas.Value -= precio\nend)',
  revisar(ctx) {
    callbacksDe(ctx.programa.cuerpo, /\.OnServerEvent$|\.OnServerInvoke$/, (fn) => {
      // El primer parámetro es el jugador que lo envió: ese lo pone Roblox, no el cliente.
      for (const p of fn.params.slice(1)) {
        if (p.nombre.startsWith('_') || !usaNombre(fn.cuerpo.sentencias, p.nombre)) continue;
        if (!seValida(fn.cuerpo.sentencias, p.nombre))
          ctx.reportar(p, `«${p.nombre}» llega del cliente y se usa sin comprobar. Valida su tipo y su rango antes de usarlo.`);
      }
    });
  },
};

export const fireServerJugador: Regla = {
  id: 'fireserver-jugador',
  titulo: 'Enviar el jugador a :FireServer()',
  categoria: 'seguridad',
  severidad: 'sugerencia',
  resumen: 'No hace falta mandar el jugador a :FireServer(): el servidor ya lo recibe.',
  porque:
    'Roblox agrega al jugador como primer parámetro en el servidor, y ese sí es confiable. Si además lo mandas tú, llega duplicado y alguien podría confundirse y usar el que manda el cliente, que un exploiter puede cambiar por otro jugador.',
  antes: 'Remotos.Disparar:FireServer(Players.LocalPlayer, objetivo)\n-- servidor: function(jugador, jugadorFalso, objetivo)',
  despues: 'Remotos.Disparar:FireServer(objetivo)\n-- servidor: function(jugador, objetivo)',
  revisar(ctx) {
    recorrer(ctx.programa.cuerpo, (n) => {
      if (n.k !== 'metodo' || n.nombre !== 'FireServer' || !n.args[0]) return;
      const r = ruta(n.args[0]);
      if (r && /(^|\.)(LocalPlayer|jugador|player|Player|plr)$/.test(r)) ctx.reportar(n.args[0]);
    });
  },
};

export const invokeClient: Regla = {
  id: 'invoke-client',
  titulo: ':InvokeClient() desde el servidor',
  categoria: 'seguridad',
  severidad: 'aviso',
  resumen: 'El servidor espera la respuesta de un cliente que puede no contestar nunca.',
  porque:
    'Con :InvokeClient() el servidor se queda esperando a que el cliente responda. Si el jugador se desconecta, o un exploiter decide no contestar o lanzar un error, ese hilo del servidor se queda atorado para siempre. Usa un RemoteEvent en los dos sentidos.',
  antes: 'local respuesta = Remotos.Pregunta:InvokeClient(jugador)',
  despues: 'Remotos.Pregunta:FireClient(jugador)\nRemotos.Respuesta.OnServerEvent:Connect(function(jugador, respuesta)\n\tif typeof(respuesta) ~= "string" then return end\n\tprocesar(jugador, respuesta)\nend)',
  revisar(ctx) {
    recorrer(ctx.programa.cuerpo, (n) => {
      if (n.k === 'metodo' && n.nombre === 'InvokeClient') ctx.reportar(n);
    });
  },
};

export const loadstringRegla: Regla = {
  id: 'loadstring',
  titulo: 'loadstring()',
  categoria: 'seguridad',
  severidad: 'error',
  resumen: 'loadstring() ejecuta texto como código: es una puerta abierta.',
  porque:
    'loadstring() convierte un texto en código y lo ejecuta. Si ese texto viene de un jugador, de internet o de un DataStore, cualquiera podría ejecutar lo que quiera en tu servidor. Además está desactivado por defecto y es una señal típica de los backdoors de modelos gratuitos.',
  antes: 'local fn = loadstring(codigoRecibido)\nfn()',
  despues: '-- Define las acciones permitidas y elige una por nombre:\nlocal ACCIONES = { saltar = saltar, correr = correr }\nlocal accion = ACCIONES[nombreRecibido]\nif accion then accion() end',
  revisar(ctx) {
    recorrer(ctx.programa.cuerpo, (n) => {
      if (nombreLlamada(n) === 'loadstring') ctx.reportar(n);
    });
  },
};

// --- Errores comunes ---------------------------------------------------------------------------

const BUSQUEDAS = /^(FindFirstChild|FindFirstChildOfClass|FindFirstChildWhichIsA|FindFirstAncestor|FindFirstAncestorOfClass|FindFirstAncestorWhichIsA|FindFirstDescendant)$/;

export const findSinComprobar: Regla = {
  id: 'find-sin-comprobar',
  titulo: 'FindFirstChild sin comprobar',
  categoria: 'errores',
  severidad: 'aviso',
  resumen: 'Se usa el resultado de FindFirstChild sin comprobar que exista.',
  porque:
    'FindFirstChild devuelve nil si el objeto no está (todavía no cargó, se destruyó o el nombre cambió). Usar el resultado directo rompe el script con «attempt to index nil». Compruébalo con un if, o usa WaitForChild si el objeto tiene que llegar.',
  antes: 'local vida = personaje:FindFirstChild("Humanoid").Health',
  despues: 'local humanoide = personaje:FindFirstChild("Humanoid")\nif humanoide then\n\tlocal vida = humanoide.Health\nend',
  revisar(ctx) {
    recorrer(ctx.programa.cuerpo, (n) => {
      const objeto = n.k === 'miembro' || n.k === 'indice' || n.k === 'metodo' ? n.objeto : null;
      if (objeto?.k === 'metodo' && BUSQUEDAS.test(objeto.nombre))
        ctx.reportar(objeto, `El resultado de «:${objeto.nombre}()» puede ser nil y se usa directo. Guárdalo y compruébalo con un if.`);
    });
  },
};

const DATASTORE = /^(GetAsync|SetAsync|UpdateAsync|IncrementAsync|RemoveAsync|GetSortedAsync|ListKeysAsync)$/;

export const datastoreSinPcall: Regla = {
  id: 'datastore-sin-pcall',
  titulo: 'DataStore sin pcall',
  categoria: 'errores',
  severidad: 'aviso',
  resumen: 'Una llamada a DataStore puede fallar y no está dentro de pcall.',
  porque:
    'Los DataStores dependen de los servidores de Roblox: a veces fallan por límite de peticiones o por problemas de red. Sin pcall, ese error detiene el script y el jugador puede perder sus datos o quedarse sin cargar. Con pcall puedes reintentar o avisar.',
  antes: 'local datos = almacen:GetAsync(jugador.UserId)',
  despues:
    'local ok, datos = pcall(function()\n\treturn almacen:GetAsync(jugador.UserId)\nend)\nif not ok then\n\twarn("No se pudieron cargar los datos:", datos)\nend',
  revisar(ctx) {
    recorrer(ctx.programa.cuerpo, (n, padres) => {
      if (n.k !== 'metodo' || !DATASTORE.test(n.nombre)) return;
      const protegido = padres.some((p) => {
        const nombre = nombreLlamada(p);
        return nombre === 'pcall' || nombre === 'xpcall';
      });
      if (!protegido) ctx.reportar(n, `«:${n.nombre}()» puede fallar (límite de peticiones, red). Ponlo dentro de pcall.`);
    });
  },
};

export const touchedSinEnfriamiento: Regla = {
  id: 'touched-sin-enfriamiento',
  titulo: 'Touched sin enfriamiento',
  categoria: 'errores',
  severidad: 'sugerencia',
  resumen: '.Touched se dispara muchas veces seguidas y la función no lo controla.',
  porque:
    'Touched se dispara por cada parte del cuerpo que toca, y varias veces por segundo mientras el contacto sigue. Sin una comprobación (un enfriamiento o «debounce»), un solo toque puede dar diez monedas o quitar vida diez veces.',
  antes: 'moneda.Touched:Connect(function(hit)\n\tdarMoneda(hit.Parent)\nend)',
  despues:
    'local tocada = false\nmoneda.Touched:Connect(function(hit)\n\tif tocada then return end\n\ttocada = true\n\tdarMoneda(hit.Parent)\n\tmoneda:Destroy()\nend)',
  revisar(ctx) {
    callbacksDe(ctx.programa.cuerpo, /\.Touched$/, (fn) => {
      const controla = contiene(fn.cuerpo.sentencias, (n) => n.k === 'if' || n.k === 'return');
      if (!controla) ctx.reportar(fn);
    });
  },
};

export const REGLAS_SEGURIDAD = [loadstringRegla, remotoSinValidar, invokeClient, fireServerJugador];
export const REGLAS_ERRORES = [findSinComprobar, datastoreSinPcall, touchedSinEnfriamiento];
