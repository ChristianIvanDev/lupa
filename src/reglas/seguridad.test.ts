import { describe, expect, it } from 'vitest';
import { revisarCodigo } from '../analisis/motor';
import { REGLAS_ERRORES, REGLAS_SEGURIDAD } from './seguridad';

const REGLAS = [...REGLAS_SEGURIDAD, ...REGLAS_ERRORES];
const ids = (src: string) => revisarCodigo(src, REGLAS).hallazgos.map((h) => `${h.regla}@${h.linea}`);

describe('RemoteEvents', () => {
  it('avisa por cada valor del cliente que se usa sin comprobar', () => {
    const src = 'R.Comprar.OnServerEvent:Connect(function(jugador, precio, cantidad)\n\tjugador.leaderstats.Monedas.Value -= precio * cantidad\nend)';
    expect(ids(src)).toEqual(['remoto-sin-validar@1', 'remoto-sin-validar@1']);
  });

  it('el jugador (primer parámetro) es confiable y los valores comprobados también', () => {
    const src = 'R.Comprar.OnServerEvent:Connect(function(jugador, articulo)\n\tif typeof(articulo) ~= "string" then return end\n\tcomprar(jugador, articulo)\nend)';
    expect(ids(src)).toEqual([]);
  });

  it('parámetros que no se usan no importan', () => {
    expect(ids('R.Ping.OnServerEvent:Connect(function(jugador, _x, y) print(jugador) end)')).toEqual([]);
  });

  it('también en RemoteFunction.OnServerInvoke, que se asigna en vez de conectarse', () => {
    expect(ids('R.Precio.OnServerInvoke = function(j, id) return PRECIOS[id] * 2 end')).toEqual(['remoto-sin-validar@1']);
    expect(ids('R.Precio.OnServerInvoke = function(j, id)\n\tif type(id) ~= "string" then return end\n\treturn PRECIOS[id]\nend')).toEqual([]);
  });

  it('mandar el jugador a FireServer e InvokeClient', () => {
    expect(ids('R.Disparar:FireServer(Players.LocalPlayer, objetivo)\nR.Pregunta:InvokeClient(jugador)')).toEqual(['fireserver-jugador@1', 'invoke-client@2']);
  });

  it('loadstring siempre es un error', () => {
    expect(ids('local f = loadstring(codigo)')).toEqual(['loadstring@1']);
  });
});

describe('errores comunes', () => {
  it('FindFirstChild usado directo', () => {
    expect(ids('local vida = personaje:FindFirstChild("Humanoid").Health\npersonaje:FindFirstChild("Hum"):Destroy()')).toEqual(['find-sin-comprobar@1', 'find-sin-comprobar@2']);
  });

  it('FindFirstChild guardado en una variable está bien', () => {
    expect(ids('local h = personaje:FindFirstChild("Humanoid")\nif h then print(h.Health) end')).toEqual([]);
  });

  it('DataStore sin pcall y con pcall', () => {
    expect(ids('local d = almacen:GetAsync(id)')).toEqual(['datastore-sin-pcall@1']);
    expect(ids('local ok, d = pcall(function() return almacen:GetAsync(id) end)')).toEqual([]);
    expect(ids('local ok, d = pcall(almacen.GetAsync, almacen, id)')).toEqual([]);
  });

  it('Touched sin ninguna comprobación', () => {
    expect(ids('moneda.Touched:Connect(function(hit)\n\tdarMoneda(hit.Parent)\nend)')).toEqual(['touched-sin-enfriamiento@1']);
    expect(ids('moneda.Touched:Connect(function(hit)\n\tif tocada then return end\n\tdarMoneda(hit.Parent)\nend)')).toEqual([]);
  });
});
