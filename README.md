<img src="public/favicon.svg" width="72" height="72" alt="">

# Lupa

**Analizador de código Luau para Roblox.** Pegas tu script y Lupa encuentra errores, problemas de rendimiento y riesgos de seguridad, y te explica en español por qué importan y cómo arreglarlos.

🔗 **Probar:** https://christianivandev.github.io/lupa/

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/analizador-oscuro.png">
  <img alt="Un script de tienda con un RemoteEvent: Lupa subraya la línea 9 y explica, con un ejemplo de antes y después, por qué hay que validar lo que manda el cliente" src="docs/analizador-claro.png">
</picture>

## Qué revisa

18 reglas en cinco categorías. Cada una trae su explicación y un ejemplo de antes y después.

| Categoría | Reglas |
| --- | --- |
| **Seguridad** | RemoteEvent que confía en el cliente · enviar el jugador a `:FireServer()` · `:InvokeClient()` desde el servidor · `loadstring()` |
| **Errores** | Nombre que no existe · `FindFirstChild` sin comprobar · DataStore sin `pcall` · `Touched` sin enfriamiento |
| **Rendimiento** | Ciclo infinito sin espera · conexión que se acumula · `Instance.new` con el padre como segundo argumento · búsqueda repetida en cada frame |
| **API obsoleta** | `wait()` · `spawn()` y `delay()` · métodos con nombre obsoleto (`:connect`, `:remove`, `:findFirstChild`…) |
| **Estilo** | Variable global sin querer · variable que nunca se usa · local que tapa una global de Roblox |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/personaje-oscuro.png">
  <img alt="Un script de personaje con conexiones anidadas, una búsqueda dentro de Heartbeat y wait(): cinco hallazgos con su línea" src="docs/personaje-claro.png">
</picture>

## Cómo se usa

- Escribe o pega el código en el editor: se analiza mientras escribes, sin enviar nada a ningún servidor.
- Cada problema queda subrayado en su línea; al pasar el cursor se ve el mensaje.
- Al lado, una tarjeta por hallazgo: un clic lleva a la línea y «¿Por qué importa?» abre la explicación.
- Los filtros apagan categorías enteras. Hay scripts de ejemplo para probar.

<img alt="Lupa en el teléfono: el editor arriba y los hallazgos debajo" src="docs/movil.png" width="300">

## Cómo está hecho

- **Analizador propio de Luau.** Un tokenizador y un analizador sintáctico de descenso recursivo (`src/luau/`) que entienden la sintaxis de Luau: `continue`, operadores compuestos (`+=`), interpolación de cadenas, `if` como expresión y anotaciones de tipos, que se reconocen y se saltan. Cada nodo guarda su línea, columna y posición para subrayar el lugar exacto.
- **Ámbitos como en Luau.** `src/analisis/ambitos.ts` resuelve cada nombre a su declaración: un `local` vale desde la línea siguiente, `local x = x` lee la de afuera, la condición de `repeat … until` ve los locales del cuerpo. De ahí salen las reglas de globales, nombres inexistentes y variables sin usar.
- **Reglas como datos.** Cada regla (`src/reglas/`) declara su categoría, gravedad, explicación y ejemplos, y recibe el árbol ya analizado. Una prueba recorre el catálogo y comprueba que el «antes» de cada regla la dispara y el «después» no: los ejemplos de la documentación no pueden quedar mal.
- **Editor.** CodeMirror 6 con el modo de Lua, colores que siguen el modo claro y oscuro, y los hallazgos convertidos en diagnósticos del editor.

**Pruebas (Vitest):** tokenizador, analizador sintáctico, cada regla con casos que deben y no deben dispararla, el catálogo completo y los scripts de ejemplo.

## Desarrollo

```bash
npm install
npm run dev
npm test
npm run build
npm run screenshots   # con el servidor de desarrollo encendido
```

React 18, TypeScript estricto, Vite y CodeMirror 6. Se publica en GitHub Pages con GitHub Actions.

---

Hecho por [Christian Ivan Espinoza Gaytan](https://github.com/ChristianIvanDev). Licencia MIT.
