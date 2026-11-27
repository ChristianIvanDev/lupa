import { describe, expect, it } from 'vitest';
import { revisarCodigo } from '../analisis/motor';
import { REGLAS_OBSOLETO, REGLAS_RENDIMIENTO } from './roblox';

const REGLAS = [...REGLAS_OBSOLETO, ...REGLAS_RENDIMIENTO];
const ids = (src: string) => revisarCodigo(src, REGLAS).hallazgos.map((h) => `${h.regla}@${h.linea}`);

describe('API obsoleta', () => {
  it('wait, spawn y delay', () => {
    expect(ids('wait(1)\nspawn(f)\ndelay(2, f)\ntask.wait(1)\ntask.spawn(f)')).toEqual(['wait-obsoleto@1', 'spawn-obsoleto@2', 'spawn-obsoleto@3']);
  });

  it('si el script define su propio wait, no es el de Roblox', () => {
    expect(ids('local function wait(n) end\nwait(1)')).toEqual([]);
  });

  it('métodos viejos y :Remove()', () => {
    const r = revisarCodigo('parte.Touched:connect(f)\nhit:Remove()\nparte.Touched:Connect(f)', REGLAS);
    expect(r.hallazgos.map((h) => h.linea)).toEqual([1, 2]);
    expect(r.hallazgos[1].mensaje).toContain(':Destroy()');
  });
});

describe('ciclo sin espera', () => {
  it('while true sin task.wait congela el juego', () => {
    expect(ids('while true do\n\tx += 1\nend')).toEqual(['ciclo-sin-espera@1']);
  });

  it('no avisa si espera, si espera un evento o si sale del ciclo', () => {
    expect(ids('while true do task.wait() end')).toEqual([]);
    expect(ids('while true do RunService.Heartbeat:Wait() end')).toEqual([]);
    expect(ids('while true do if listo then break end end')).toEqual([]);
    expect(ids('while condicion do x += 1 end')).toEqual([]); // la condición puede cambiar
  });

  it('una espera dentro de una función que no se llama no cuenta', () => {
    expect(ids('while true do\n\tlocal f = function() task.wait() end\nend')).toEqual(['ciclo-sin-espera@1']);
  });

  it('repeat … until false también es infinito', () => {
    expect(ids('repeat x += 1 until false')).toEqual(['ciclo-sin-espera@1']);
  });
});

describe('Instance.new con padre', () => {
  it('avisa con dos argumentos', () => {
    expect(ids('local p = Instance.new("Part", workspace)\nlocal q = Instance.new("Part")')).toEqual(['instance-new-padre@1']);
  });
});

describe('conexiones que se acumulan', () => {
  it('dentro de otro evento', () => {
    const src = 'jugador.CharacterAdded:Connect(function(c)\n\tRunService.Heartbeat:Connect(function() end)\nend)';
    expect(ids(src)).toEqual(['conexion-acumulada@2']);
  });

  it('dentro de un ciclo', () => {
    expect(ids('for _, p in pairs(partes) do\n\tp.Touched:Connect(f)\nend')).toEqual(['conexion-acumulada@2']);
  });

  it('no avisa si la conexión se guarda o si el evento externo es :Once', () => {
    expect(ids('jugador.CharacterAdded:Connect(function(c)\n\tlocal con = RunService.Heartbeat:Connect(f)\nend)')).toEqual([]);
    expect(ids('jugador.CharacterAdded:Once(function(c)\n\tRunService.Heartbeat:Connect(f)\nend)')).toEqual([]);
  });

  it('una conexión normal al nivel del script está bien', () => {
    expect(ids('Players.PlayerAdded:Connect(alEntrar)')).toEqual([]);
  });
});

describe('búsquedas en cada frame', () => {
  it('GetService y FindFirstChild dentro de Heartbeat', () => {
    const src = 'RunService.Heartbeat:Connect(function()\n\tlocal p = game:GetService("Players")\n\tlocal l = workspace:FindFirstChild("Lava")\nend)';
    expect(ids(src)).toEqual(['busqueda-por-frame@2', 'busqueda-por-frame@3']);
  });

  it('en otros eventos no avisa', () => {
    expect(ids('Players.PlayerAdded:Connect(function(j)\n\tlocal s = j:WaitForChild("leaderstats")\nend)')).toEqual([]);
  });
});
