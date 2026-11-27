/** Scripts de ejemplo con los errores típicos de quien empieza en Roblox (y uno limpio). */
export const EJEMPLOS: { id: string; nombre: string; codigo: string }[] = [
  {
    id: 'tienda',
    nombre: 'Tienda con RemoteEvent (servidor)',
    codigo: `-- ServerScriptService/Tienda
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local DataStoreService = game:GetService("DataStoreService")

local almacen = DataStoreService:GetDataStore("Monedas")
local comprar = ReplicatedStorage.Remotos.Comprar

comprar.OnServerEvent:Connect(function(jugador, precio, articulo)
	local monedas = jugador:FindFirstChild("leaderstats").Monedas
	if monedas.Value >= precio then
		monedas.Value -= precio
		darArticulo(jugador, articulo)
	end
end)

Players.PlayerRemoving:Connect(function(jugador)
	almacen:SetAsync(jugador.UserId, jugador.leaderstats.Monedas.Value)
end)
`,
  },
  {
    id: 'moneda',
    nombre: 'Moneda que gira (script de parte)',
    codigo: `local moneda = script.Parent
local valor = 5

spawn(function()
	while true do
		moneda.CFrame = moneda.CFrame * CFrame.Angles(0, math.rad(2), 0)
	end
end)

moneda.Touched:connect(function(hit)
	local jugador = game.Players:GetPlayerFromCharacter(hit.Parent)
	jugador.leaderstats.Monedas.Value += valor
	moneda:Remove()
end)
`,
  },
  {
    id: 'personaje',
    nombre: 'Efecto al aparecer (servidor)',
    codigo: `local Players = game:GetService("Players")
local RunService = game:GetService("RunService")

Players.PlayerAdded:Connect(function(jugador)
	jugador.CharacterAdded:Connect(function(personaje)
		local brillo = Instance.new("PointLight", personaje.Head)
		brillo.Brightness = 2

		RunService.Heartbeat:Connect(function()
			local raiz = personaje:FindFirstChild("HumanoidRootPart")
			if raiz then
				brillo.Range = 8 + math.sin(tick()) * 2
			end
		end)
	end)
end)

wait(5)
print("Listo")
`,
  },
  {
    id: 'limpio',
    nombre: 'Script sin problemas',
    codigo: `local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local PRECIOS = { espada = 100, escudo = 75 }
local comprar = ReplicatedStorage:WaitForChild("Comprar")

comprar.OnServerEvent:Connect(function(jugador, articulo)
	if typeof(articulo) ~= "string" then return end
	local precio = PRECIOS[articulo]
	local stats = jugador:FindFirstChild("leaderstats")
	if not precio or not stats then return end

	local monedas = stats:FindFirstChild("Monedas")
	if monedas and monedas.Value >= precio then
		monedas.Value -= precio
	end
end)

Players.PlayerAdded:Connect(function(jugador)
	local stats = Instance.new("Folder")
	stats.Name = "leaderstats"
	stats.Parent = jugador
end)
`,
  },
];
