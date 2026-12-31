# Cotizador Solar — Monorepo

App de escritorio **offline-first** para cotizar venta e instalación de paneles
solares en campo. Todo corre en local: Electron embebe un backend Hono con
Prisma/SQLite, sin necesidad de internet ni de un servidor externo.

## Estructura

```
apps/
  desktop/            # Electron
    electron/         # proceso principal (main.ts, preload.ts, db/)
    renderer/         # Next.js (static export → renderer/out)
    electron-builder.yml
  backend/            # API REST local (Hono + Prisma/SQLite)
packages/
  shared/             # tipos, schemas Zod, cálculos y catálogos por defecto compartidos
  cfe-scraper/        # obtiene las tarifas domésticas de CFE (app.cfe.mx)
tsconfig.base.json
```

## Requisitos

- [Bun](https://bun.sh) — gestor de paquetes y runtime del monorepo.
- **Windows únicamente, solo para `bun run dist`**: Visual Studio Build Tools con el
  workload **"Desktop development with C++"**. `bun run dist` recompila
  `better-sqlite3` (módulo nativo) contra el ABI de Electron vía `node-gyp`, que
  necesita el compilador MSVC. Sin esto falla con
  `Could not find any Visual Studio installation to use`. `bun run dev:backend` y
  `bun run start` no lo necesitan (usan el binario ya compilado para Node/Bun).

  Instalación rápida con winget:
  ```powershell
  winget install --id Microsoft.VisualStudio.2022.BuildTools --exact --silent `
    --accept-package-agreements --accept-source-agreements `
    --override "--wait --quiet --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
  ```
  O manualmente desde el
  [instalador de Visual Studio Build Tools 2022](https://visualstudio.microsoft.com/downloads/#build-tools-for-visual-studio-2022),
  marcando el workload "Desktop development with C++".

- **NixOS**: el CLI de Prisma resuelve sus engines antes de cualquier comando e
  intenta descargar el binario del target `linux-nixos`, que no existe (404).

  **`db:generate` ya está resuelto y no hace falta hacer nada.** Lo envuelve
  `apps/backend/scripts/prisma-generate.mjs`, que detecta NixOS y evita la
  descarga: `generate` sólo comprueba que la ruta del `schema-engine` exista,
  nunca lo ejecuta, así que apuntarla a un archivo cualquiera basta. Sin red y
  sin binarios de 20 MB.

  **`db:migrate` sí lo necesita de verdad** —`prisma migrate` ejecuta el
  schema-engine— y para eso hay que darle el binario estático, que no depende
  de FHS:

  ```bash
  curl -sL "https://binaries.prisma.sh/all_commits/$(bunx prisma --version \
    | grep -oP 'engine=\K[0-9a-f]+')/linux-static-x64/schema-engine.gz" \
    | gunzip > /tmp/prisma-schema-engine && chmod +x /tmp/prisma-schema-engine
  export PRISMA_SCHEMA_ENGINE_BINARY=/tmp/prisma-schema-engine
  bun run --filter @cotizador/backend db:migrate
  ```

  (`/tmp` se borra al reiniciar; si creas migraciones a menudo, guárdalo en otro
  sitio y exporta la variable desde tu perfil.)

  Los avisos `Prisma failed to detect the libssl/openssl version` son ruido
  inofensivo del CLI en NixOS. Nada de esto afecta a la app: en tiempo de
  ejecución el backend usa el driver adapter de `better-sqlite3` y no necesita
  ningún engine de Prisma.

## Primer arranque

```bash
bun install
```

`bun install` genera automáticamente el Prisma Client (`postinstall` → `db:generate`).
No hace falta crear un `.env`: `apps/backend/prisma.config.ts` usa `file:./dev.db`
como valor por defecto si `DATABASE_URL` no está definida. Solo copia
`apps/backend/.env.example` a `.env` si quieres apuntar el dev a otra ruta/archivo.

Las migraciones y el seed de catálogos (paneles, inversores, estructuras, tarifas,
factores de cálculo) corren automáticamente al iniciar el backend — no hace falta
ningún paso manual de base de datos.

En la app empaquetada (Electron) el `.db` no usa `DATABASE_URL` ni el `dev.db` local:
`apps/desktop/electron/main.ts` fija la ruta en tiempo de ejecución con
`app.getPath("userData")` (p. ej. `%APPDATA%\Cotizador\cotizador.db` en Windows),
fuera de la carpeta de instalación — así el instalador/desinstalador nunca la toca.

## Comandos (Bun)

```bash
bun install                # instala todo el monorepo desde la raíz
bun run test               # tests de packages/shared, apps/desktop/renderer (bun) +
                            # apps/backend (node) + packages/cfe-scraper (bun)

bun run dev:backend        # API local en http://127.0.0.1:28914 (Hono + Prisma/SQLite)
bun run dev:renderer       # next dev en http://localhost:3000

bun run build:renderer     # export estático → apps/desktop/renderer/out
bun run start              # compila electron/ y lanza `electron .` (requiere out/ generado)
bun run dist               # instalador completo: frontend + bundle + electron-builder
```

## Generar el instalador para el cliente

En **Windows**, con [Visual Studio Build Tools](#requisitos) ya instalado:

```bash
bun install
bun run dist
```

`bun run dist` hace los cuatro pasos en orden —export del frontend, bundle del
proceso principal, verificación previa y `electron-builder`— y deja el
instalador en `apps/desktop/release/`. Antes de empaquetar, una comprobación
automática (`apps/desktop/scripts/verificar-empaquetado.mjs`) aborta con un
mensaje claro si falta algo que rompería la app ya instalada: el frontend sin
exportar, el bundle sin el scraper o sin el certificado de CFE, o las
migraciones ausentes. Son fallos que de otro modo solo se verían cuando el
cliente ya tiene el instalador.

El instalador es un asistente NSIS por usuario (`perMachine: false`), así que
**no pide permisos de administrador**, deja elegir carpeta y crea los accesos
directos de escritorio y menú inicio. El icono sale de
`apps/desktop/build/icon.ico`, generado desde el logo con ImageMagick:

```bash
cd apps/desktop
magick renderer/public/logo.jpeg -resize 256x256^ -gravity center -extent 256x256 \
  -define icon:auto-resize=256,128,64,48,32,16 build/icon.ico
```

Ya está versionado; solo hay que repetirlo si cambia el logo.

### Qué vive el cliente al instalar

No necesita saber nada de programación ni inicializar nada:

1. Ejecuta el instalador y abre el Cotizador.
2. En el primer arranque la app crea su base de datos en
   `%APPDATA%\Cotizador\cotizador.db`, aplica las migraciones y siembra los
   catálogos (paneles, inversores, estructuras, conceptos, tarifas y
   localidades).
3. Como no hay ninguna cuenta, la pantalla de inicio muestra **"Crear cuenta de
   administrador"**. Al enviarla queda como `rol=admin` y la sesión se inicia
   sola.
4. A partir de ahí ese formulario no vuelve a aparecer: `POST
   /api/auth/primer-admin` responde `409 YA_INICIALIZADO` si ya existe algún
   usuario. Las demás cuentas se crean desde el CRM.

## PDFs

"Descargar cotización" siempre acaba en un archivo guardado, nunca en el
diálogo de impresión. El render lo hace **el servidor**, porque un navegador no
puede producir un PDF por su cuenta: lo único que ofrece es `window.print()`,
que obliga al usuario a elegir "Guardar como PDF" a mano.

Quién renderiza depende del entorno, y en ningún caso hace falta una
dependencia nueva:

- **App instalada (Electron)**: el Chromium que Electron ya trae.
  `electron/main.ts` inyecta `renderizarUrlAPdf` al crear la app del backend
  (`crearApp(prisma, { pdf })`), así que `GET /api/documentos/pdf/:tipo/:id`
  funciona offline. Los botones del escritorio siguen pasando por el canal IPC
  `generar-pdf`, que usa el mismo renderizador y además pregunta dónde guardar.
- **Desarrollo (`dev:backend` + `dev:renderer`)**: el Chromium del sistema en
  modo headless (`chromium`, `google-chrome`, `brave`…, o `CHROMIUM_BIN` con la
  ruta). Si no hay ninguno, el endpoint responde 503 con el mensaje de qué
  instalar en vez de fallar en silencio. El renderer se asume en
  `http://localhost:3000`; se cambia con `RENDERER_URL`.

El render carga `/documentos/imprimir/`, que es una página normal del renderer
y pide sus datos a la API como cualquier otra. En un navegador headless no hay
`localStorage` que compartir, así que el endpoint mintea una **sesión de 60
segundos**, la pasa en la URL (`&render=<token>`) y la revoca al terminar,
incluso si el render falla. Es una sesión de verdad —misma tabla, mismo hash,
misma validación—, así que no hay un camino de autenticación paralelo que
mantener.

Para revisar el documento sin generar un PDF, basta abrir
`/documentos/imprimir/?tipo=cotizacion&proyectoId=<id>` con la sesión abierta:
la vista previa de impresión del navegador respeta `@page` y los cortes de
página igual que el PDF final.

## Recuperar acceso de administrador

La app siempre mantiene al menos un administrador activo: no se puede
desactivar, borrar ni degradar al último que quede. Aun así, si se pierde la
contraseña, el acceso se recupera desde la terminal del equipo donde corre el
backend:

```bash
cd apps/backend

# Listar los usuarios y cuántos admins activos hay
bun run admin:recover

# Crear el usuario como admin, o promoverlo y reactivarlo si ya existe
bun run admin:recover -- --email correo@ejemplo.com --password nuevaClave123
```

Por defecto escribe en `apps/backend/dev.db`; para la base de la app instalada
hay que apuntarla con `DATABASE_URL`:

```bash
DATABASE_URL="file:%APPDATA%\Cotizador\cotizador.db" bun run admin:recover -- --email … --password …
```

Es seguro que esto sea un script de consola y no un endpoint: requiere acceso al
sistema de archivos del equipo, que es la frontera de confianza real en una app
de escritorio —quien puede ejecutarlo ya podría copiar el `.db` o reinstalar la
app. Nada de esto se expone por HTTP.

## Dev con Electron + Next con HMR

1. `bun run dev:backend` (API en <http://127.0.0.1:28914>)
2. `bun run dev:renderer` (Next en <http://localhost:3000>)
3. En otra terminal: `ELECTRON_RENDERER_URL="http://localhost:3000" bun run start`

## Notas de empaquetado

- `better-sqlite3` es un módulo nativo: `bun run dist` lo recompila contra el ABI
  de Electron (`npmRebuild`), lo que requiere Visual Studio Build Tools instalado
  (ver [Requisitos](#requisitos)). Tras empaquetar, hay que volver a correr
  `bun install` antes de continuar en modo desarrollo, porque el binario
  recompilado para Electron no sirve para `bun run dev:backend`.
- El resto del backend (rutas, cálculos, Prisma Client generado) se compila con
  `bun build` en un único `electron/dist/main.js` — no requiere Node/TS en el
  equipo del cliente final.
- Los tres externos del bundle (`better-sqlite3`, `@prisma/client` y
  `@prisma/adapter-better-sqlite3`) están declarados como dependencias de
  `apps/desktop/package.json`. Con eso basta: electron-builder resuelve el árbol
  de producción y los copia, incluso estando izados en el `node_modules` de la
  raíz del monorepo por Bun. **No** hay que añadirlos a `files` en
  `electron-builder.yml` con patrones `node_modules/...`: esas rutas no existen
  dentro de `apps/desktop` y el patrón no apuntaría a nada.
- El certificado intermedio de la cadena TLS de CFE va embebido como constante
  en `packages/cfe-scraper/src/certificado.ts`, no como archivo. Tras `bun build`
  el bundle no tiene junto a sí ninguna carpeta `certs/`, así que leerlo del
  disco fallaba con ENOENT en la app instalada. Caduca en diciembre de 2027; las
  instrucciones para rotarlo están en el comentario de ese archivo.
