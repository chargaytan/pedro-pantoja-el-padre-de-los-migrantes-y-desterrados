# Altar del padre Pedro Pantoja: cómo conectar el guardado de veladoras

GitHub Pages solo sirve archivos: no tiene dónde guardar lo que escribe la gente. Por eso cada visitante veía el altar vacío. Las veladoras se guardan en una hoja de Google Sheets, a través de un pequeño servidor gratuito de Google (Apps Script) que está en `servidor/Codigo.gs`. Instalarlo toma unos 10 minutos y se hace una sola vez.

## 1. Crear la hoja y el servidor

1. Entra a Google Drive con la cuenta institucional que va a administrar el altar y crea una hoja de cálculo nueva. Ponle un nombre, por ejemplo «Veladoras – Altar Pantoja».
2. En la hoja: **Extensiones → Apps Script**.
3. Borra lo que trae el editor, pega **todo** el contenido de `servidor/Codigo.gs` y guarda (ícono de disco).
4. Arriba, en la lista de funciones, elige **instalar** y presiona **Ejecutar**. Google pide permisos: acéptalos (es tu propio script). Esto crea la pestaña «velas».

## 2. Publicarlo

1. **Implementar → Nueva implementación**.
2. En «Tipo», elige **Aplicación web**.
3. «Ejecutar como»: **Yo**. «Quién tiene acceso»: **Cualquier usuario** (sin cuenta). Si no aparece la opción «sin cuenta», la cuenta de Google Workspace tiene bloqueado el acceso público: pide a sistemas que lo permitan o usa otra cuenta.
4. Presiona **Implementar** y copia la **URL de la aplicación web**. Termina en `/exec`.

## 3. Conectarlo a la página

En `index.html`, busca esta línea (está casi al final):

```js
const ALMACEN={url:'',cada:30};
```

y pega la dirección entre las comillas:

```js
const ALMACEN={url:'https://script.google.com/macros/s/XXXXXXXX/exec',cada:30};
```

Sube el `index.html` a GitHub. Listo: desde ese momento cada veladora queda guardada y todos los visitantes la ven.

**Prueba rápida:** abre la URL `/exec` agregando `?accion=velas` al final. Debe mostrar `{"ok":true,"velas":[],"ocultas":[]}`.

## Qué protege el sistema

- **Nadie puede editar ni borrar veladoras ajenas.** La página solo puede leer y agregar. Si alguien intenta reenviar una veladora con un identificador que ya existe, el servidor la rechaza.
- **El filtro de contenido corre dos veces.** En el navegador, para avisar al instante, y en el servidor, que es el que decide: aunque alguien manipule la página, el servidor vuelve a revisar. Bloquea:
  - groserías, incluso escritas con números o separadas («p3nd3j0», «pu.to», «p u t o»);
  - contenido sexual;
  - amenazas y deseos de daño;
  - odio y xenofobia;
  - acusaciones contra personas;
  - enlaces, teléfonos, correos y cuentas de redes;
  - texto repetido o con letras de relleno.

  Si alguien escribe que quiere quitarse la vida, no se publica y se le muestra la Línea de la Vida (800 911 2000).
- **Límites de uso.** Cada persona puede dejar 3 veladoras cada 10 minutos; el altar completo acepta 40 por minuto; el mismo texto no se puede repetir en 6 horas.
- **La hoja no ejecuta fórmulas.** Todo el texto se guarda como texto literal.

## Moderación manual

Ningún filtro automático es perfecto. Si algo indebido se cuela:

1. Abre la hoja, pestaña «velas».
2. En la columna **estado** de esa fila escribe `oculta`.
3. En uno o dos minutos desaparece del altar para todos. Para que vuelva, borra la palabra.

No borres filas: es mejor ocultarlas, así queda el registro.

Para afinar el filtro, edita las listas al final de `Codigo.gs` **y** las mismas listas en `index.html` (bloque «filtro de intenciones»). Las palabras van sin acentos y en minúsculas. Después de cambiar `Codigo.gs`: **Implementar → Gestionar implementaciones → Editar (lápiz) → Versión: Nueva versión → Implementar**. Así la URL no cambia.

## Capacidad

Apps Script gratuito aguanta bien el tráfico normal de una nota (cientos de visitantes simultáneos). Cada visitante consulta veladoras nuevas cada 30 segundos, y solo mientras tiene la pestaña abierta. Si se espera un pico muy fuerte (portada, redes), sube `cada` a 60 en `index.html`.

## Archivos

| Archivo | Qué es |
|---|---|
| `index.html` | La experiencia completa |
| `servidor/Codigo.gs` | El servidor de veladoras para Apps Script |
| `*.json`, `modelos/`, `audio/`, imágenes | Recursos 3D, sonido e imágenes; no se tocan |
