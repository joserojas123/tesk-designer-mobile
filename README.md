# Task Designer Mobile

App Android con Expo y React Native para usar Task Designer en un teléfono. La
pantalla principal muestra el árbol completo de tareas con búsqueda, filtros
rápidos To do / Doing / Done y acciones para crear tareas raíz o hijas. Las
tareas raíz se crean con el botón flotante «+» de la esquina inferior derecha,
y las hijas con el «+» de cada fila.

La interfaz es deliberadamente mínima: fondo blanco, una sola familia de
grises para el texto, tarjetas blancas con una sombra gris muy tenue, y el
punto de estado como único color.
Las tareas permanecen en esta pantalla: tocar su nombre no abre el detalle.
Un toque en el estado lo avanza al siguiente. La secuencialidad no se expone
en la interfaz mobile por ahora; los campos compartidos se conservan para
mantener compatibilidad con el proyecto web.
Los gestos sobre una tarea son tres: un doble toque despliega u oculta sus
tareas hijas, deslizarla hacia la izquierda descubre dos acciones —editar el
nombre y eliminar—, y mantenerla presionada la engancha para arrastrarla y
cambiarla de posición. Eliminar pide confirmación e indica cuántas tareas
hijas se llevará por delante.

El arrastre reordena en vivo: la tarea no se superpone nunca a otra, va
cambiando de posición real con una animación de deslizamiento, y al soltar se
queda donde está. Una tarea padre se mueve entre las demás tareas padre y una
hija solo dentro de las hijas de su mismo padre. Si el dedo se acerca al borde
superior o inferior, la lista se desplaza sola.

La respuesta háptica (`src/haptics.ts`) usa `expo-haptics`, que **no viene
incluido en Expo Go** en el SDK 58: ahí las llamadas se descartan en silencio
y la app funciona igual, sin vibración. Para sentirla hay que usar un
development build (`npx expo run:android` o `eas build --profile development`).

El estado de cada tarea es independiente: puedes cambiar el estado de un padre
o una hija sin restricciones ni cambios automáticos en la otra.
Los filtros rápidos mantienen la lista visible aunque una tarea cambie de
estado; se recalculan al elegir otro filtro o quitar el actual.

La primera vez que abres la app en un dispositivo o navegador sin datos
guardados se cargan unas tareas de ejemplo (`src/sample-tasks.ts`) con dos
niveles, para poder probar el reordenamiento de inmediato. En cuanto guardas
cualquier cambio pasa a mandar tu propia lista; si borras todas las tareas, la
lista queda vacía y los ejemplos no vuelven.

## Probar en un Xiaomi 15T

1. Instala **Expo Go** en el teléfono y conecta el teléfono y el computador a
   la misma red Wi-Fi.
2. Desde esta carpeta ejecuta:

   ```sh
   npm install
   npx expo start
   ```

3. Escanea el código QR con Expo Go. Si la red bloquea la conexión directa,
   usa `npx expo start --tunnel`.

La app guarda los cambios en el dispositivo y funciona sin configurar el
backend. Para sincronizar con la API del proyecto original, copia
`.env.example` a `.env` y establece `EXPO_PUBLIC_API_URL` con una dirección
accesible desde el teléfono, por ejemplo `http://192.168.1.20:4000/api`.
Usa la IP local del computador en lugar de `localhost`, inicia la API en el
puerto 4000 y permite el acceso en el firewall. Expo debe reiniciarse después
de modificar `.env`.

La API actual reemplaza el grafo completo al guardar (`PUT /api/tasks`), igual
que el editor web. Cuando el servidor no está disponible, los cambios siguen
guardándose localmente y la app muestra el estado de conexión.

## Scripts

- `npm start`: inicia Expo.
- `npm run android`: abre la app en un emulador Android conectado.
- `npm run lint`: ejecuta ESLint.
- `npx tsc --noEmit`: valida los tipos TypeScript.
