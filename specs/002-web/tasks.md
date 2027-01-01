# Tareas 002 — Web

- **Spec:** [spec.md](spec.md) · **Plan:** [plan.md](plan.md)
- **Estado:** Aprobado
- **Fecha:** 2026-11-26

## Cómo usar este archivo

1. **Una rama por fase (regla 8 de AGENTS.md).** Al empezar una fase se
   crea su rama desde `main` actualizado, con el nombre que indica la
   fase. Todas las tareas de la fase se hacen en esa rama.
2. **Una tarea a la vez, en orden.** Una tarea solo empieza cuando todas
   sus dependencias están marcadas `[x]` (regla 4).
3. **Tests primero.** Se escribe el test de «Tests primero:», se ejecuta y
   se comprueba que falla. Después se escribe el código mínimo que lo hace
   pasar y, al final, se refactoriza (regla 3).
4. **Hecho cuando.** La tarea está terminada cuando se cumple su línea
   «Hecho cuando:» y, además, pasa lo de la parte que se tocó:
   - **backend** (desde `backend/`): `uv run pytest --cov=finanzas
     --cov-fail-under=90` y `uv run ruff check . && uv run ruff format
     --check .`;
   - **frontend** (desde `frontend/`): `npm run lint`, `npm run typecheck`
     y `npm test`.
5. **Commit propio.** Se marca la casilla `[x]` y se hace un commit **en la
   rama de la fase** con el mensaje indicado. Después se detiene el
   trabajo para revisión.
6. **Fusión solo en verde.** La última tarea de cada fase sube la rama,
   abre un pull request y espera la CI. **Tú** revisas el PR y lo
   fusionas en GitHub solo si la CI está en verde. Nunca se hace push
   directo de código a `main`, porque `main` se publica sola.
7. **Si la tarea necesita algo que la spec o el plan no dicen**, no se
   improvisa: se propone el cambio primero (regla 5).

**Duración:** cada tarea está pensada para 20–30 minutos.

**Nombres de tests (plan §7.6).** Los casos límite de esta spec usan un
prefijo propio, para no chocar con los CL-1 a CL-39 de la 001:
- **backend:** funciones `test_s002_cl_<n>_…`;
- **web:** títulos que empiezan por `S002 CL-<n>:`;
- **revisión manual:** entradas `S002 CL-<n>` en `docs/review-002.md`.

**Datos.** Todas las pruebas usan datos sintéticos («Banco Demo»,
«Bolsillo Demo», «Billetera Demo»). Los datos reales solo entran en la
tarea T67, escritos por ti en la app publicada. **Nunca** en el repo ni
en el chat.

---

## Fase 1 — Cambios en el backend

**Rama:** `002-fase-1-backend`

- [x] **T1 · Proteger `main` en GitHub**
  - **Cubre:** regla 8 de AGENTS.md, constitución principio 5 · Plan §10.1, R-12
  - **Depende de:** —
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - en GitHub (Settings → Branches), `main` tiene una regla que exige
      pull request y que el check `backend` esté en verde antes de
      fusionar;
    - un `git push` directo a `main` de prueba es rechazado;
    - existe la rama `002-fase-1-backend`.
  - **En simple:** se pone un guardia en la puerta de `main`: solo deja
    entrar cambios que pasaron todas las pruebas.
  - **Commit:** no aplica (es una configuración de GitHub).

- [x] **T2 · `CORS_ORIGINS` en la configuración**
  - **Cubre:** RF-26 · Plan §5.1
  - **Depende de:** T1
  - **Tests primero:** `tests/unit/test_config.py`:
    - `CORS_ORIGINS="http://localhost:5173,http://localhost:4173"` da una
      lista de dos orígenes;
    - un origen con barra final, ruta o `*` hace que la app no arranque;
    - con `APP_ENV=production`: una lista vacía, un `http://` o
      `localhost` hacen que la app no arranque, y un `https://…vercel.app`
      sí arranca.
  - **Hecho cuando:** el test pasa, y `.env.example` incluye
    `CORS_ORIGINS` con los dos orígenes locales.
  - **En simple:** el núcleo aprende de memoria la lista de páginas web
    que pueden hablarle.
  - **Commit:** `feat(002): T2 lista de orígenes permitidos`

- [x] **T3 · Contraseña de 16+ caracteres en producción**
  - **Cubre:** RF-27, CL-47 · Plan §5.2
  - **Depende de:** T1
  - **Tests primero:** `tests/unit/test_config.py`:
    - `test_s002_cl_47_short_password_in_production`: 15 caracteres con
      `production` no arranca, y 16 sí;
    - con `local`, 12 caracteres siguen arrancando;
    - el error no contiene la contraseña.
  - **Hecho cuando:** el test pasa.
  - **En simple:** en internet la llave tiene que ser más larga que en tu
    computador.
  - **Commit:** `feat(002): T3 exigir contraseña de 16 caracteres en producción`

- [x] **T4 · Middleware de CORS**
  - **Cubre:** RF-26, RNF-5, CL-29, CL-40 · Plan §5.1
  - **Depende de:** T2
  - **Tests primero:** `tests/integration/test_cors_api.py`:
    - petición previa `OPTIONS` desde el origen permitido → `200` con
      `Access-Control-Allow-Origin` y `Authorization` permitido;
    - `test_s002_cl_29_unknown_origin_is_not_allowed`
      (`https://evil.example`) → sin `Access-Control-Allow-Origin`;
    - `test_s002_cl_40_vercel_preview_is_not_allowed`
      (`https://finanzas-git-rama-x.vercel.app`) → sin
      `Access-Control-Allow-Origin`;
    - las respuestas `401` y `422` al origen permitido sí llevan la
      cabecera.
  - **Hecho cuando:** el test pasa.
  - **En simple:** el navegador pregunta al núcleo «¿esta página puede
    hablarte?», y el núcleo solo dice que sí a tu web.
  - **Commit:** `feat(002): T4 cors solo para la web propia`

- [x] **T5 · IP del cliente desde `X-Forwarded-For`** (regla cambiada por la T73)
  - **Cubre:** RF-27, CL-46 · Plan §5.2 (`client_ip`), R-1
  - **Depende de:** T1
  - **Tests primero:** `tests/unit/test_client_ip.py`:
    - en producción, `"1.1.1.1, 9.9.9.9"` da `9.9.9.9`;
    - dos cabeceras repetidas se unen y se toma la última entrada;
    - una última entrada que no es IP usa la IP de la conexión;
    - en local se ignora la cabecera;
    - `test_s002_cl_46_forged_left_entries_are_ignored`.
  - **Hecho cuando:** el test pasa.
  - **En simple:** el núcleo lee la «etiqueta de remitente» que pone
    Render y no la que podría inventar quien envía la petición.
  - **Commit:** `feat(002): T5 obtener la ip real del cliente`

- [x] **T6 · Lógica pura del límite de intentos**
  - **Cubre:** RF-27 · Plan §5.2 (`domain/login_throttle.py`)
  - **Depende de:** T1
  - **Tests primero:** `tests/unit/test_login_throttle.py`, con el tiempo
    pasado como parámetro:
    - 9 fallos no bloquean y el 10.º sí;
    - un acierto reinicia el conteo;
    - un acierto durante un bloqueo no lo levanta;
    - los fallos durante un bloqueo no lo alargan;
    - a los 900 s se levanta;
    - los fallos más viejos que la ventana no cuentan;
    - la limpieza respeta `MAX_IPS`.
  - **Hecho cuando:** el test pasa y `domain/login_throttle.py` no importa
    FastAPI ni nada de red.
  - **En simple:** se programa la «alarma» por separado, para probarla
    sin servidor y adelantando el reloj.
  - **Commit:** `feat(002): T6 lógica del límite de intentos`

- [x] **T7 · Límite de intentos en la API (`429`)**
  - **Cubre:** RF-27, RNF-5, RNF-7, CL-34, CL-45 · Plan §5.2
  - **Depende de:** T5, T6
  - **Tests primero:** `tests/integration/test_login_throttle_api.py`:
    - `test_s002_cl_34_eleventh_failure_is_blocked`: 10 fallos y luego
      `429` con el formato estándar, `type: too_many_requests`, el mensaje
      en español del catálogo y `Retry-After`;
    - `test_s002_cl_45_correct_password_is_blocked_too`;
    - `/health` responde `200` durante el bloqueo;
    - una petición sin `Authorization` cuenta como fallo;
    - un acierto antes del bloqueo reinicia el conteo;
    - con `production`, el conteo sigue a la última entrada de
      `X-Forwarded-For` (CL-46).
  - **Hecho cuando:** el test pasa y las pruebas existentes de
    autenticación (`test_auth_api.py`) siguen en verde.
  - **En simple:** tras 10 llaves equivocadas desde el mismo lugar, la
    puerta se cierra 15 minutos para ese lugar, aunque luego llegue la
    llave buena.
  - **Commit:** `feat(002): T7 bloquear ip tras 10 intentos fallidos`

- [x] **T8 · Orden alfabético sin tildes (`alpha_key`)**
  - **Cubre:** RF-8, RF-28 · Plan §5.3
  - **Depende de:** T1
  - **Tests primero:** `tests/unit/test_text.py`:
    - «Educación» = «educacion»;
    - «Entretenimiento» va después de «Educación»;
    - «Nómina» va antes que «Ñapa»;
    - las mayúsculas no cambian el orden.
  - **Hecho cuando:** el test pasa.
  - **En simple:** una regla para ordenar palabras como en el diccionario,
    sin que las tildes ni las mayúsculas cambien el orden.
  - **Commit:** `feat(002): T8 clave de orden alfabético`

- [x] **T9 · Servicio de uso de categorías**
  - **Cubre:** RF-28 · Plan §5.3
  - **Depende de:** T8
  - **Tests primero:** `tests/integration/test_category_usage_service.py`:
    - orden por uso descendente;
    - empates y categorías sin uso, en orden alfabético;
    - un movimiento de hace 89 días cuenta y uno de hace 90 no
      (`FixedClock`);
    - los anulados no cuentan;
    - las archivadas no aparecen;
    - filtro por `kind`.
  - **Hecho cuando:** el test pasa.
  - **En simple:** el núcleo cuenta cuántas veces usaste cada categoría en
    los últimos 90 días, para poner primero las que más usas.
  - **Commit:** `feat(002): T9 calcular el uso de categorías`

- [x] **T10 · `GET /categories/usage` y su aislamiento**
  - **Cubre:** RF-28, RNF-10 · Plan §5.3
  - **Depende de:** T9
  - **Tests primero:**
    - `tests/integration/test_category_usage_api.py`: `200` con
      `items` en el orden esperado; `422` con un `kind` inválido; `401`
      sin contraseña; `items: []` si no hay categorías activas;
    - `tests/integration/test_isolation.py`: se añade la operación a la
      lista parametrizada. Los movimientos de B no suman en A y las
      categorías de B no aparecen.
  - **Hecho cuando:** los dos tests pasan.
  - **En simple:** la web ya puede preguntar «¿qué categorías uso más?»,
    y nadie ve las de otra persona.
  - **Commit:** `feat(002): T10 endpoint de uso de categorías`

- [x] **T11 · Configuración para Render y Neon**
  - **Cubre:** RF-26 · Plan §5.4, §7.4, R-2
  - **Depende de:** T2
  - **Tests primero:**
    - `tests/unit/test_config.py`: `MIGRATION_DATABASE_URL` es opcional
      y, si falta, Alembic usa `DATABASE_URL`;
    - `tests/integration/test_db_connection.py`: con `production`, el
      engine usa `NullPool`, y con `local`, el pool normal;
    - `tests/integration/test_health_api.py`: con un engine que falla al
      conectar, `/health` sigue respondiendo `200`.
  - **Hecho cuando:**
    - los tests pasan;
    - el `CMD` del `Dockerfile` usa `--port ${PORT:-8000}`;
    - `docker compose up --build` sigue funcionando en el puerto 8000;
    - `.env.example` incluye `MIGRATION_DATABASE_URL` vacía con un
      comentario.
  - **En simple:** se prepara el núcleo para vivir en internet: el puerto
    que pide Render, una conexión para migrar y otra para trabajar, y no
    dejar conexiones abiertas que gasten las horas gratis de Neon.
  - **Commit:** `chore(002): T11 configuración para render y neon`

- [x] **T12 · Fusionar la fase 1**
  - **Cubre:** criterio de finalización 3 · AGENTS.md regla 8
  - **Depende de:** T2 a T11
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - `git push -u origin 002-fase-1-backend`;
    - hay un PR abierto hacia `main` con la lista de tareas T2–T11;
    - la CI está en verde, con cobertura ≥ 90 %;
    - tú lo fusionaste en GitHub.
  - **En simple:** se entrega la fase: el robot prueba todo y, si está en
    verde, tú das el visto bueno para unirlo a `main`.
  - **Commit:** no aplica (la fusión la hace GitHub).

---

## Fase 2 — Base del frontend

**Rama:** `002-fase-2-frontend-base`

- [x] **T13 · Proyecto Vite + React + TypeScript estricto**
  - **Cubre:** base para todo · Plan §1.2, §2.1
  - **Depende de:** T12
  - **Tests primero:** `tests/unit/smoke.test.ts` comprueba que `1 + 1 === 2` y que Vitest corre.
  - **Hecho cuando:**
    - existen `frontend/` con `package.json` y los scripts `dev`,
      `build`, `preview`, `test`, `lint`, `typecheck` y `e2e`;
    - existen `.nvmrc` (24), `tsconfig.json` con `strict: true` y
      `biome.json`;
    - `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`
      pasan;
    - `npm run dev` muestra una página en blanco con el título «Finanzas».
  - **En simple:** se crea la carpeta de la web con sus herramientas: el
    que compila, el que revisa el estilo y el que prueba.
  - **Commit:** `chore(002): T13 crear proyecto frontend`

- [x] **T14 · Tailwind, shadcn/ui y tema claro u oscuro**
  - **Cubre:** RF-23 (tema, D-1) · Plan §2.1
  - **Depende de:** T13
  - **Tests primero:** `tests/components/theme.test.tsx` comprueba que un `Button` de prueba
    usa las variables de color del tema y que el CSS define colores para
    claro y oscuro (`prefers-color-scheme`).
  - **Hecho cuando:**
    - el test pasa;
    - están copiados `button`, `input`, `label`, `dialog`, `alert-dialog`
      y `sheet` en `components/ui/`;
    - al cambiar el tema del sistema, la página de prueba cambia de
      colores sin recargar.
  - **En simple:** se elige la «ropa» de la app: colores, botones y
    campos, en versión de día y de noche.
  - **Commit:** `feat(002): T14 estilos, componentes base y tema del sistema`

- [x] **T15 · CI del frontend**
  - **Cubre:** RNF-8, criterio de finalización 3 · Plan §7.5
  - **Depende de:** T13
  - **Tests primero:** no aplica. La CI ejecuta lo que ya existe.
  - **Hecho cuando:**
    - `ci.yml` tiene el trabajo `frontend` (lint, typecheck, test con
      cobertura y build);
    - pasa en GitHub;
    - la protección de `main` (T1) exige también el check `frontend`.
  - **En simple:** el robot de pruebas ahora revisa también la web.
  - **Commit:** `ci(002): T15 trabajo de ci para el frontend`

- [x] **T16 · Reloj y fechas en Bogotá (`lib/clock.ts`, `lib/dates.ts`)**
  - **Cubre:** RF-7, CL-16, CL-35, CL-36 · Plan §4.9
  - **Depende de:** T13
  - **Tests primero:** `tests/unit/dates.test.ts`:
    - `S002 CL-35:` a las `2026-11-27T03:30Z`, «hoy» es `2026-11-26`;
    - «ayer»;
    - rangos de «este mes» y «mes pasado» (también en enero);
    - `formatDay` da «hoy», «ayer», «lun. 23 nov.» y
      «mié. 24 dic. 2025» (otro año);
    - `S002 CL-16:` `isFuture("2026-11-27")` con hoy = 26;
    - `S002 CL-36:` el «hoy» capturado no cambia si avanza el reloj.
  - **Hecho cuando:** el test pasa y `lib/` no usa `new Date()` fuera de `clock.ts`.
  - **En simple:** la web sabe qué día es en Colombia, aunque el celular
    esté en otro país, y escribe las fechas como las decimos.
  - **Commit:** `feat(002): T16 fechas en bogotá`

- [x] **T17 · Texto → centavos (`parseAmount`)**
  - **Cubre:** RF-5, RNF-4, RNF-7, CL-1 a CL-7, CL-30 a CL-32, CL-43 · Plan §3.2, §3.5
  - **Depende de:** T13
  - **Tests primero:** `tests/unit/money-parse.test.ts` con los 31 casos
    de la tabla §3.5. Cada título lleva su CL, por ejemplo
    `S002 CL-3: «25.5» es ambiguo`. Además, cada código de error tiene un
    mensaje en español en `lib/messages.ts`.
  - **Hecho cuando:** el test pasa y `money.ts` no usa `parseFloat`,
    `Number(` sobre el texto original ni `/ 100`.
  - **En simple:** la web entiende «25.000», «1.234,56» y «25,5» igual
    que tú, y rechaza lo que sea ambiguo, sin usar decimales.
  - **Commit:** `feat(002): T17 convertir texto a centavos`

- [x] **T18 · Centavos → texto (`formatCents`) e ida y vuelta**
  - **Cubre:** RF-6, RNF-4, CL-7 · Plan §3.3, §3.5
  - **Depende de:** T17
  - **Tests primero:** `tests/unit/money-format.test.ts`:
    - la tabla de formato de §3.5, con espacio U+00A0;
    - la ida y vuelta `parseAmount(formatCents(c)) = c` con 10.000
      valores pseudoaleatorios de semilla fija y los bordes ±(2^53 − 1);
    - `formatForInput`.
  - **Hecho cuando:** el test pasa.
  - **En simple:** la web muestra `2500000` como «$ 25.000», y se
    comprueba miles de veces que ir y volver da el mismo número.
  - **Commit:** `feat(002): T18 mostrar centavos en pesos`

- [x] **T19 · Texto de búsqueda y almacenamiento (`lib/text.ts`, `lib/storage.ts`)**
  - **Cubre:** RF-2, RF-11 · Plan §4.5, §4.10
  - **Depende de:** T13
  - **Tests primero:**
    - `tests/unit/text.test.ts`: «  RAPPÍ » coincide con «rappi»;
    - `tests/unit/storage.test.ts`: `set`, `get` y `clearAll()` borran
      **todas** las claves `finanzas.*` y ninguna otra; si `localStorage`
      lanza un error, la app no se cae.
  - **Hecho cuando:** los dos tests pasan.
  - **En simple:** dos herramientas pequeñas: buscar sin importar tildes
    ni mayúsculas, y una «caja» en el celular que se vacía entera al
    cerrar sesión.
  - **Commit:** `feat(002): T19 búsqueda de texto y almacenamiento local`

- [x] **T20 · Cliente de la API y errores tipados**
  - **Cubre:** RF-24, RF-12 (sin reintentar), CL-9 · Plan §4.1, §4.2
  - **Depende de:** T13
  - **Tests primero:** `tests/components/api-client.test.ts` con MSW:
    - añade `Authorization: Bearer`;
    - el error estándar del núcleo se convierte en `ApiError("http")`
      con `field` y `message`;
    - `401` llama a `onUnauthorized` y da `unauthorized`;
    - `429` da `rate_limited` con el mensaje;
    - un corte de red en `GET` da `network`;
    - `S002 CL-9:` un corte de red en `POST` da `unknown_outcome` y se
      envía **una sola** vez;
    - a los 30 s da `timeout`;
    - una respuesta no JSON da `unexpected`.
  - **Hecho cuando:** el test pasa y `api/types.ts` tiene los tipos de
    las respuestas que usa la web (plan 001 §4 y plan 002 §5.3).
  - **En simple:** un «mensajero» único habla con el núcleo y traduce
    cualquier problema a una de pocas categorías claras.
  - **Commit:** `feat(002): T20 cliente de la api con errores tipados`

- [x] **T21 · Configuración de TanStack Query**
  - **Cubre:** RF-24 (recargar al abrir), RF-3 (recargar en primer plano) · Plan §4.3
  - **Depende de:** T20
  - **Tests primero:** `tests/components/query-client.test.tsx`:
    - un componente con una consulta vuelve a pedirla al montarse otra
      vez;
    - un `visibilitychange` a `"visible"` la recarga;
    - las mutaciones no se reintentan y las consultas se reintentan 1 vez;
    - con `enabled: false`, no pide nada.
  - **Hecho cuando:** el test pasa.
  - **En simple:** se configura la «memoria corta» de la web: siempre
    pide datos frescos al abrir una pantalla o al volver a la app.
  - **Commit:** `feat(002): T21 configuración de datos del servidor`

- [x] **T22 · Sesión y capa de login**
  - **Cubre:** RF-1, CL-25, CL-33, CL-34 · Plan §4.5
  - **Depende de:** T19, T21
  - **Tests primero:** `tests/components/login.test.tsx` con MSW:
    - sin contraseña, la capa tapa la app y no se ve ningún dato;
    - `200` en `/balances` la guarda y oculta la capa;
    - `401` muestra «Contraseña incorrecta.» y nada más;
    - `S002 CL-33:` con «ñ», MSW no recibe ninguna petición y aparece el
      mensaje;
    - `S002 CL-34:` con `429`, muestra el mensaje del núcleo y pide
      esperar;
    - `S002 CL-25:` un `401` con un campo escrito debajo muestra la capa
      y, al volver a entrar, el texto sigue ahí.
  - **Hecho cuando:** el test pasa.
  - **En simple:** la puerta de la app: pide la contraseña una vez y, si
    deja de valer, la vuelve a pedir sin borrar lo que escribías.
  - **Commit:** `feat(002): T22 sesión con contraseña recordada`

- [x] **T23 · Conexión: despertar, conectando y sin conexión**
  - **Cubre:** RF-3, RF-4, CL-10, CL-11, CL-42, CL-44 · Plan §4.4, §4.7
  - **Depende de:** T21
  - **Tests primero:** `tests/components/connection.test.tsx` con MSW y
    temporizadores falsos:
    - `S002 CL-11:` con `/health` retrasado, `puedeGuardar` es falso, se
      ve «conectando…» y un campo de prueba acepta texto;
    - `S002 CL-42:` a los 90 s aparece «No se pudo conectar con el
      servidor» y «Reintentar» vuelve a llamar a `/health`;
    - `S002 CL-10:` el evento `offline` muestra el aviso y bloquea
      guardar;
    - `S002 CL-44:` `visibilitychange` vuelve a llamar a `/health`;
    - no hay dos despertares a la vez;
    - las consultas esperan a que la conexión esté lista.
  - **Hecho cuando:** el test pasa.
  - **En simple:** la web despierta al servidor apenas abres la app y
    muestra «conectando…» hasta que contesta, sin impedirte escribir.
  - **Commit:** `feat(002): T23 despertar al núcleo y estado de conexión`

- [x] **T24 · Estructura: barra inferior, pestañas y rutas**
  - **Cubre:** RF-23, RNF-2, RNF-11 · Plan §1.3, §1.4
  - **Depende de:** T14, T22, T23
  - **Tests primero:** `tests/components/tabbar.test.tsx`:
    - 4 pestañas y un «+» central;
    - con una 5.ª pestaña de prueba a 360 px, cada pestaña mide ≥ 44 px y
      el «+» sigue centrado;
    - navegar entre pestañas cambia la ruta;
    - «atrás» del historial vuelve a la pantalla anterior;
    - las rutas de §1.3 existen y muestran pantallas provisionales.
  - **Hecho cuando:** el test pasa y la barra respeta la zona segura del
    iPhone (`env(safe-area-inset-bottom)`).
  - **En simple:** el «esqueleto» de la app: la barra de abajo y las
    pantallas vacías, con espacio para la pestaña Reportes de la 003.
  - **Commit:** `feat(002): T24 navegación con pestañas y botón central`

- [x] **T25 · Pestaña «Más» y cerrar sesión**
  - **Cubre:** RF-2, RF-23, CL-26 · Plan §4.5
  - **Depende de:** T24
  - **Tests primero:** `tests/components/more.test.tsx`:
    - muestra solo «Categorías», la versión y «Cerrar sesión»;
    - `S002 CL-26:` cerrar sesión deja `localStorage` sin claves
      `finanzas.*`, vacía la caché de datos y muestra el login.
  - **Hecho cuando:** el test pasa.
  - **En simple:** el botón de salir borra del celular todo lo tuyo.
  - **Commit:** `feat(002): T25 pestaña más y cerrar sesión`

- [x] **T26 · Fusionar la fase 2**
  - **Cubre:** criterio de finalización 3 · AGENTS.md regla 8
  - **Depende de:** T13 a T25
  - **Tests primero:** no aplica.
  - **Hecho cuando:** la rama está subida, hay un PR con T13–T25, la CI
    está en verde (`backend` y `frontend`) y tú lo fusionaste.
  - **En simple:** se entrega la base de la web.
  - **Commit:** no aplica.

---

## Fase 3 — Registro rápido

**Rama:** `002-fase-3-registro`

- [x] **T27 · Campo de monto (`AmountInput`)**
  - **Cubre:** RF-5, CL-6 · Plan §3.4
  - **Depende de:** T26
  - **Tests primero:** `tests/components/amount-input.test.tsx`:
    - es `type="text"` con `inputmode="decimal"` y letra ≥ 16 px;
    - muestra «= $ 25.000» al escribir «25000» y el error en español al
      escribir «25.5»;
    - el botón «±» solo aparece en campos de saldo;
    - `S002 CL-6:` «5.000» + «±» da `-500000`.
  - **Hecho cuando:** el test pasa.
  - **En simple:** la casilla para escribir montos, con vista previa en
    pesos y un botón para el signo menos.
  - **Commit:** `feat(002): T27 campo de monto`

- [x] **T28 · Hoja de registro y foco en el mismo toque**
  - **Cubre:** RF-8, CL-37 (historial) · Plan §1.3, §4.6
  - **Depende de:** T27
  - **Tests primero:** `tests/components/register-sheet.test.tsx`:
    - la hoja existe oculta en `AppShell`;
    - tocar «+» la muestra y el campo de monto tiene el foco **dentro del
      mismo manejador** (`flushSync`);
    - abrirla añade una entrada al historial y «atrás» la cierra;
    - el «+» se ve en las cuatro pestañas.
  - **Hecho cuando:** el test pasa.
  - **En simple:** al tocar «+», la hoja de registro aparece al instante
    con el cursor listo en el monto.
  - **Commit:** `feat(002): T28 hoja de registro con foco inmediato`

- [x] **T29 · Categorías como opciones grandes, en orden de uso**
  - **Cubre:** RF-8, RF-28 (consumo) · Plan §4.3
  - **Depende de:** T28
  - **Tests primero:** `tests/components/category-grid.test.tsx` con MSW:
    - pide `/categories/usage?kind=expense` y muestra las categorías en
      ese orden;
    - cada opción mide ≥ 44 px;
    - tocar una la marca como elegida (un toque).
  - **Hecho cuando:** el test pasa.
  - **En simple:** las categorías aparecen como botones grandes, con las
    que más usas primero.
  - **Commit:** `feat(002): T29 categorías ordenadas por uso`

- [x] **T30 · Cuenta propuesta (`AccountPicker`, `lastAccounts`)**
  - **Cubre:** RF-9, CL-12, CL-13 · Plan §4.5
  - **Depende de:** T28
  - **Tests primero:** `tests/components/account-picker.test.tsx`:
    - propone la última cuenta usada **para ese tipo**;
    - `S002 CL-12:` si esa cuenta está archivada, propone la primera
      activa en el orden del núcleo;
    - `S002 CL-13:` sin cuentas, invita a crear una;
    - cambiar de cuenta toma un toque y muestra bolsillos con su banco;
    - `lastAccounts` solo cambia tras guardar un registro **nuevo**.
  - **Hecho cuando:** el test pasa.
  - **En simple:** la app recuerda con qué cuenta pagaste la última vez y
    te la propone.
  - **Commit:** `feat(002): T30 cuenta propuesta por tipo`

- [x] **T31 · Tipos de movimiento y transferencias**
  - **Cubre:** RF-10, CL-14, CL-18 · Plan §1.2
  - **Depende de:** T29, T30
  - **Tests primero:** `tests/components/type-switch.test.tsx`:
    - `S002 CL-18:` pasar de gasto a ingreso conserva el monto y muestra
      categorías de ingreso;
    - transferencia y rendimiento no muestran categorías;
    - transferencia pide origen y destino;
    - `S002 CL-14:` con origen = destino, «Guardar» queda desactivado y
      aparece el mensaje;
    - no existe la opción «ajuste».
  - **Hecho cuando:** el test pasa.
  - **En simple:** la misma hoja sirve para gastos, ingresos,
    transferencias y rendimientos.
  - **Commit:** `feat(002): T31 cambiar de tipo de movimiento`

- [x] **T32 · Fecha: hoy, ayer y selector**
  - **Cubre:** RF-7, CL-16, CL-35, CL-36 · Plan §4.9
  - **Depende de:** T28
  - **Tests primero:** `tests/components/date-chips.test.tsx` con reloj
    fijo:
    - propone «hoy» de Bogotá (`S002 CL-35:` con el reloj en otra zona);
    - «ayer» con un toque;
    - el selector tiene `max` = hoy;
    - `S002 CL-16:` una fecha futura se rechaza al instante;
    - `S002 CL-36:` si se abre a las 23:59 y se guarda a las 00:01, se
      envía la fecha de apertura, y la próxima apertura propone el día
      nuevo.
  - **Hecho cuando:** el test pasa.
  - **En simple:** la fecha ya viene puesta en hoy, con un atajo para
    ayer.
  - **Commit:** `feat(002): T32 elegir la fecha del movimiento`

- [x] **T33 · Comercio con sugerencias y nota**
  - **Cubre:** RF-11, CL-44 (comercios) · Plan §4.10
  - **Depende de:** T28
  - **Tests primero:** `tests/components/merchant-input.test.tsx` con MSW:
    - pide `/merchants?limit=200`;
    - «rap» sugiere «Rappi» y hasta 5 coincidencias, sin distinguir
      tildes ni mayúsculas;
    - un comercio fuera de la lista no se sugiere;
    - `S002 CL-44:` un `visibilitychange` recarga la lista;
    - comercio y nota están en una sección plegable que no añade toques
      al flujo.
  - **Hecho cuando:** el test pasa.
  - **En simple:** escribes «rap» y la app te sugiere «Rappi».
  - **Commit:** `feat(002): T33 comercio con sugerencias`

- [x] **T34 · Guardar: confirmación, advertencias y doble envío**
  - **Cubre:** RF-12, RF-3 (guardar desactivado), CL-8, CL-9, CL-11, CL-15, CL-17, CL-37 · Plan §4.1, §4.2, §1.3
  - **Depende de:** T23, T31, T32, T33
  - **Tests primero:** `tests/components/register-save.test.tsx` con MSW:
    - `S002 CL-8:` dos toques rápidos generan un solo `POST`;
    - `S002 CL-9:` con un corte de red tras enviar, aparece «No sabemos si
      se guardó…» con un enlace a Movimientos, sin reintentar y con lo
      escrito intacto;
    - `S002 CL-11:` con la conexión «conectando», «Guardar» está
      desactivado;
    - `S002 CL-15:` una respuesta con `warnings` muestra la advertencia
      con la cuenta y el saldo;
    - `S002 CL-17:` un `422` con `field: "date"` muestra el mensaje junto
      a la fecha;
    - al guardar, aparece la confirmación y se vuelve a la pantalla de
      origen;
    - `S002 CL-37:` después, «atrás» no vuelve al formulario;
    - el botón dice «Guardar en ‹cuenta›» o «Transferir a ‹destino›»,
      «Guardar» si no hay cuenta y «conectando…» mientras conecta;
    - se invalidan saldos, totales, movimientos, uso y comercios.
  - **Hecho cuando:** el test pasa.
  - **En simple:** tocar «Guardar» registra una sola vez, te confirma y
    te devuelve a donde estabas. Si algo sale mal, te dice qué pasó sin
    borrar nada.
  - **Commit:** `feat(002): T34 guardar movimiento con confirmación`

- [x] **T35 · Entorno E2E y su CI**
  - **Cubre:** RNF-6, RNF-8, criterio de finalización 3 · Plan §7.3, §7.5
  - **Depende de:** T34
  - **Tests primero:** `tests/e2e/smoke.spec.ts` abre la app, entra con
    la contraseña de prueba y ve la pestaña Inicio. Falla mientras no
    exista el entorno.
  - **Hecho cuando:**
    - `playwright.config.ts` tiene los proyectos `iphone` (WebKit),
      `android` (Chromium) y `narrow` (360 px), y `webServer` arranca el
      núcleo y `vite preview`;
    - `globalSetup` reinicia `finanzas_e2e` con las migraciones y crea
      las cuentas «Demo»;
    - `npx playwright test` pasa en local;
    - `ci.yml` tiene el trabajo `e2e` en verde, y la protección de `main`
      lo exige.
  - **En simple:** se arma un «laboratorio»: un robot abre la app en un
    iPhone y un Android simulados, contra un núcleo y una base de datos
    de mentira.
  - **Commit:** `test(002): T35 entorno e2e con playwright`

- [x] **T36 · E2E del registro rápido con conteo de toques**
  - **Cubre:** RNF-1, RF-8, criterio de finalización 2 · Plan §7.3
  - **Depende de:** T35
  - **Tests primero:** `tests/e2e/quick-register.spec.ts`:
    - con `tapCounter`, toca «+», escribe «25000», toca «Alimentación» y
      toca «Guardar en Banco Demo»;
    - comprueba que hubo ≤ 3 toques, que se ve la confirmación y que se
      volvió a `/`;
    - por la API, hay un solo movimiento nuevo, con el monto, la categoría
      y la fecha de hoy;
    - por la API, el saldo de «Banco Demo» bajó exactamente `2500000`.
      (Que las pantallas lo muestren se comprueba en la T50.)
    - Además, en `tests/traceability.test.ts`: el archivo no usa
      `.click(`, `.tap(`, `.fill(` ni `.check(` directamente.
  - **Hecho cuando:** pasa en los proyectos `iphone` y `android`.
  - **En simple:** un robot hace de ti y comprueba que registrar un gasto
    toma 3 toques más escribir el monto.
  - **Commit:** `test(002): T36 e2e del registro en tres toques`

- [x] **T37 · Fusionar la fase 3**
  - **Cubre:** criterio de finalización 3 · AGENTS.md regla 8
  - **Depende de:** T27 a T36
  - **Tests primero:** no aplica.
  - **Hecho cuando:** PR con T27–T36, CI en verde (`backend`, `frontend`
    y `e2e`) y fusionado por ti.
  - **En simple:** se entrega el corazón de la app: registrar en segundos.
  - **Commit:** no aplica.

---

## Fase 4 — Pantallas de consulta y administración

**Rama:** `002-fase-4-pantallas`

- [x] **T38 · Inicio**
  - **Cubre:** RF-13 · Plan §4.3
  - **Depende de:** T37
  - **Tests primero:** `tests/components/home.test.tsx` con MSW:
    - muestra el total de `/balances`;
    - muestra gasto, ingreso y neto del mes, tal como vienen en `totals`
      de `/movements` con el rango del mes de Bogotá;
    - muestra los 10 últimos, con un enlace a Movimientos;
    - «actualizar» vuelve a pedir los datos.
  - **Hecho cuando:** el test pasa.
  - **En simple:** al abrir la app ves cuánto tienes y cuánto llevas
    gastado este mes.
  - **Commit:** `feat(002): T38 pantalla de inicio`

- [x] **T39 · Saldos (pestaña Cuentas)**
  - **Cubre:** RF-14 · Plan §1.3
  - **Depende de:** T37
  - **Tests primero:** `tests/components/accounts.test.tsx`:
    - los bolsillos aparecen bajo su banco, con el subtotal;
    - el total general;
    - las archivadas con saldo ≠ 0 aparecen marcadas;
    - tocar una cuenta lleva a `/cuentas/:id`;
    - los negativos llevan signo.
  - **Hecho cuando:** el test pasa.
  - **En simple:** la lista de tus cuentas con su dinero, Lulo y sus
    bolsillos juntos.
  - **Commit:** `feat(002): T39 pantalla de saldos`

- [x] **T40 · Lista de movimientos**
  - **Cubre:** RF-17, CL-27 · Plan §4.3
  - **Depende de:** T37
  - **Tests primero:** `tests/components/movement-list.test.tsx` con MSW:
    - agrupa por día en el orden del núcleo;
    - muestra tipo, monto, categoría o cuentas, comercio y fecha;
    - muestra los totales (ingresos con rendimientos aparte, gastos y
      neto);
    - al llegar al final pide `offset=50` sin volver a pedir la primera
      página;
    - anulados marcados y ajustes distinguidos;
    - `S002 CL-27:` sin resultados, lo dice y ofrece quitar los filtros.
  - **Hecho cuando:** el test pasa.
  - **En simple:** la lista de tus movimientos, por día, cargando más a
    medida que bajas.
  - **Commit:** `feat(002): T40 lista de movimientos`

- [x] **T41 · Filtros de Movimientos**
  - **Cubre:** RF-17, CL-48 · Plan §4.3
  - **Depende de:** T40
  - **Tests primero:** `tests/components/movement-filters.test.tsx`:
    - atajos «este mes» y «mes pasado», y rango personalizado;
    - cuentas, categorías, tipos y anulados se envían como parámetros;
    - al elegir un banco aparece «no incluye sus bolsillos»;
    - `S002 CL-48:` al salir y volver a la pestaña, los filtros siguen y
      se pide `offset=0`.
  - **Hecho cuando:** el test pasa.
  - **En simple:** filtrar por fechas, cuentas o categorías, y que los
    filtros te esperen al volver.
  - **Commit:** `feat(002): T41 filtros de movimientos`

- [x] **T42 · Pantalla de cuenta**
  - **Cubre:** RF-15, CL-38, CL-49 · Plan §1.3
  - **Depende de:** T39, T40
  - **Tests primero:** `tests/components/account-screen.test.tsx`:
    - muestra nombre, tipo, banco padre, saldo propio, saldo inicial,
      fecha de inicio y estado;
    - muestra sus movimientos;
    - `S002 CL-49:` sus filtros no cambian los de la pestaña Movimientos;
    - `S002 CL-38:` una cuenta archivada no muestra «Ajustar».
  - **Hecho cuando:** el test pasa.
  - **En simple:** todo sobre una cuenta en una sola pantalla.
  - **Commit:** `feat(002): T42 pantalla de cuenta`

- [x] **T43 · Ajustar al saldo real**
  - **Cubre:** RF-16, CL-21, CL-22 · Plan §1.5
  - **Depende de:** T42
  - **Tests primero:** `tests/components/adjust.test.tsx` con MSW:
    - muestra el saldo propio como referencia;
    - el campo es de saldo (acepta «±»);
    - **no** muestra ninguna diferencia antes de confirmar;
    - envía el saldo real y muestra el resultado del núcleo (`201`:
      monto, dirección y advertencias);
    - `S002 CL-22:` con `200 already_balanced` dice que cuadra;
    - `S002 CL-21:` en un banco con bolsillos aparece la aclaración.
  - **Hecho cuando:** el test pasa.
  - **En simple:** escribes lo que ves en el banco y la app crea el ajuste.
  - **Commit:** `feat(002): T43 ajustar saldo`

- [x] **T44 · Detalle del movimiento e historial**
  - **Cubre:** RF-18, CL-19 · Plan §1.3
  - **Depende de:** T40
  - **Tests primero:** `tests/components/movement-detail.test.tsx`:
    - todos los datos y el estado (anulado con momento y motivo);
    - el historial en orden cronológico, resaltando qué cambió;
    - `S002 CL-19:` un ajuste o un anulado no muestra «Corregir», y un
      ajuste vigente sí muestra «Anular».
  - **Hecho cuando:** el test pasa.
  - **En simple:** abres un movimiento y ves todo, incluida su historia de
    cambios.
  - **Commit:** `feat(002): T44 detalle e historial del movimiento`

- [x] **T45 · Corregir**
  - **Cubre:** RF-19, CL-20 · Plan §1.5
  - **Depende de:** T44, T34
  - **Tests primero:** `tests/components/edit-movement.test.tsx` con MSW:
    - reutiliza `MovementForm` con los datos actuales y el tipo
      bloqueado;
    - `S002 CL-20:` la categoría archivada actual aparece marcada y
      elegible, y las nuevas opciones son solo activas;
    - siempre envía el `PATCH`, aunque nada cambie, y muestra lo que
      responda el núcleo.
  - **Hecho cuando:** el test pasa.
  - **En simple:** corregir un movimiento con el mismo formulario de
    registro.
  - **Commit:** `feat(002): T45 corregir movimiento`

- [x] **T46 · Anular**
  - **Cubre:** RF-20 · Plan §1.3
  - **Depende de:** T44
  - **Tests primero:** `tests/components/void.test.tsx`:
    - pide confirmación y explica que es definitivo;
    - el motivo es opcional;
    - envía `POST /void`;
    - un anulado no ofrece anular;
    - no existe ningún botón «borrar».
  - **Hecho cuando:** el test pasa.
  - **En simple:** anular deja rastro; no hay forma de borrar.
  - **Commit:** `feat(002): T46 anular movimiento`

- [x] **T47 · Administrar cuentas**
  - **Cubre:** RF-21, CL-23 · Plan §1.3
  - **Depende de:** T42
  - **Tests primero:** `tests/components/account-admin.test.tsx` con MSW:
    - crear con nombre, tipo, saldo inicial (campo de saldo) y fecha;
    - el banco padre aparece solo para un bolsillo;
    - renombrar;
    - **no** permite editar el saldo inicial ni la fecha, y ofrece «hacer
      un ajuste»;
    - archivar, desarchivar y borrar;
    - `S002 CL-23:` el `409` del núcleo con los bolsillos se muestra en
      español;
    - lista aparte de archivadas.
  - **Hecho cuando:** el test pasa.
  - **En simple:** crear y ordenar tus cuentas desde la app, sin `/docs`.
  - **Commit:** `feat(002): T47 administrar cuentas`

- [x] **T48 · Administrar categorías**
  - **Cubre:** RF-22, CL-24 · Plan §1.3
  - **Depende de:** T37
  - **Tests primero:** `tests/components/categories.test.tsx` con MSW:
    - lista de gasto e ingreso, con las archivadas aparte;
    - crear, renombrar, archivar, desarchivar y borrar;
    - `S002 CL-24:` borrar una usada muestra el motivo y sugiere archivar.
  - **Hecho cuando:** el test pasa.
  - **En simple:** tus categorías, editables desde la app.
  - **Commit:** `feat(002): T48 administrar categorías`

- [x] **T49 · Mensajes, estados y textos largos**
  - **Cubre:** RF-24, RF-6, RNF-7, CL-39 · Plan §4.2
  - **Depende de:** T38 a T48
  - **Tests primero:** `tests/components/states.test.tsx`:
    - cada tipo de `ApiError` muestra el texto en español de §4.2;
    - los estados de carga y vacío sugieren el siguiente paso;
    - `S002 CL-39:` un nombre de 60 caracteres se corta con «…» y
      `$ 90.071.992.547.409,91` se ve entero en una tarjeta de 360 px.
  - **Hecho cuando:** el test pasa.
  - **En simple:** cuando algo falla o no hay datos, la app lo explica en
    español y nada se desborda en pantalla.
  - **Commit:** `feat(002): T49 mensajes y estados de pantalla`

- [x] **T50 · E2E de los demás flujos**
  - **Cubre:** RF-10, RF-15 a RF-22, CL-15, CL-17, CL-23, CL-24 · Plan §7.3
  - **Depende de:** T49
  - **Tests primero:** `tests/e2e/flows.spec.ts`:
    - tras un registro rápido, Movimientos muestra «$ 25.000 ·
      Alimentación · hoy» y Cuentas muestra el saldo nuevo;
    - ingreso, transferencia y rendimiento;
    - corregir y ver el historial;
    - anular;
    - ajuste «ya cuadra» y con diferencia;
    - crear, archivar y borrar cuenta y categoría;
    - 120 movimientos sintéticos con carga incremental;
    - `S002 CL-15`, `S002 CL-17`, `S002 CL-23` y `S002 CL-24` contra el
      núcleo real.
  - **Hecho cuando:** pasa en `iphone` y `android`.
  - **En simple:** el robot prueba cada pantalla de punta a punta, con un
    núcleo de verdad.
  - **Commit:** `test(002): T50 e2e de consultas y administración`

- [x] **T51 · Fusionar la fase 4**
  - **Cubre:** criterio de finalización 3 · AGENTS.md regla 8
  - **Depende de:** T38 a T50
  - **Tests primero:** no aplica.
  - **Hecho cuando:** PR con T38–T50, CI en verde y fusionado por ti.
  - **En simple:** se entrega la app completa para el uso diario.
  - **Commit:** no aplica.

---

## Fase 5 — PWA, seguridad, accesibilidad y guía

**Rama:** `002-fase-5-pwa`

- [x] **T52 · Manifiesto, íconos y service worker**
  - **Cubre:** RF-25 (instalación), RF-4 · Plan §4.8
  - **Depende de:** T51
  - **Tests primero:** `tests/unit/pwa-config.test.ts`:
    - el manifiesto tiene nombre, `display: standalone`, colores e íconos
      192, 512 y maskable;
    - `index.html` tiene `apple-touch-icon`, las metas de iOS y
      `viewport-fit=cover`;
    - la configuración de Workbox **no** tiene `runtimeCaching` y excluye
      `/api/`.
  - **Hecho cuando:** el test pasa y `npm run build` genera `sw.js` y
    `manifest.webmanifest`.
  - **En simple:** la web se vuelve instalable: tiene ícono, nombre y
    abre a pantalla completa, sin guardar datos tuyos en el celular.
  - **Commit:** `feat(002): T52 app instalable`

- [x] **T53 · Aviso de versión nueva**
  - **Cubre:** RF-25, CL-28, CL-41 · Plan §4.8
  - **Depende de:** T52
  - **Tests primero:** `tests/components/update.test.tsx`, simulando el
    registro del service worker:
    - con una versión nueva aparece «Hay una versión nueva —
      Actualizar»;
    - `S002 CL-41:` con un formulario con cambios, no se recarga sola, y
      al tocar el aviso pregunta antes de perder lo escrito;
    - `S002 CL-28:` al arrancar sin formulario abierto, se activa la
      versión nueva antes de mostrar datos (la parte del iPhone queda
      para revisión, T65).
  - **Hecho cuando:** el test pasa.
  - **En simple:** cuando publiques mejoras, la app te avisa y se
    actualiza cuando tú digas.
  - **Commit:** `feat(002): T53 aviso de versión nueva`

> **T68 a T71 (sesión con cookie, aprobadas el 2026-12-29).** Van aquí, entre
> la T53 y la T54, sin renumerar las demás. Cambian lo que hicieron T4, T7,
> T22 y T25, que se dejan como quedaron en su momento.

- [x] **T68 · Sesiones en el núcleo**
  - **Cubre:** RF-1, RF-2, RNF-5, RNF-10, CL-50, CL-51, CL-52 · Plan §5.5
  - **Depende de:** T53
  - **Tests primero:**
    - `tests/unit/test_session_token.py`: un token propio es auténtico; uno
      alterado, inventado o firmado con otra contraseña, no;
    - `tests/integration/test_sessions_api.py`: los tres endpoints, los
      atributos de la cookie en local y en producción, solo la huella en la
      base, `test_s002_cl_50_…`, `test_s002_cl_51_…`, `test_s002_cl_52_…`,
      cambiar la contraseña y registros sin secretos;
    - aislamiento: cerrar mis sesiones no toca las de otro usuario.
  - **Hecho cuando:** los tests pasan y la migración 0005 solo agrega la
    tabla `sessions`. `Authorization: Bearer` sigue valiendo hasta la T70.
  - **En simple:** el núcleo aprende a entregar «manillas» que valen 30
    días y a anularlas.
  - **Commit:** `feat(002): T68 sesiones con cookie en el núcleo`

- [x] **T69 · La web usa la cookie**
  - **Cubre:** RF-1, RF-2, RF-23, CL-25, CL-26, CL-33, CL-34, CL-53 · Plan §4.1, §4.5, §7.3
  - **Depende de:** T68
  - **Tests primero:**
    - `tests/components/login.test.tsx`: entrar con `POST /session`, nada
      secreto en `localStorage`, `S002 CL-53:` y el campo `username` oculto
      que no se envía;
    - `tests/components/more.test.tsx`: los dos cierres, la confirmación de
      «Cerrar todas las sesiones» y el aviso si el núcleo no confirma.
  - **Hecho cuando:** los tests pasan, Vite reenvía `/api` en `dev` y en
    `preview`, y desaparecen `VITE_API_URL` y `frontend/.env.example`.
  - **En simple:** la app deja de guardar tu contraseña y usa la manilla.
  - **Commit:** `feat(002): T69 la web entra con sesión y cookie`

- [x] **T70 · Cerrar la puerta anterior**
  - **Cubre:** RF-26, RF-27, RNF-5, CL-29, CL-34, CL-40, CL-45, CL-46, CL-54 · Plan §5.1, §5.2, §5.5
  - **Depende de:** T69
  - **Tests primero:**
    - `tests/integration/test_origin_api.py` (reemplaza a
      `test_cors_api.py`): `403` a orígenes ajenos, origen propio solo en
      local y `no-store` en toda respuesta;
    - `tests/integration/test_login_throttle_api.py`: el límite solo en el
      inicio de sesión y `test_s002_cl_54_…`;
    - `tests/integration/test_auth_api.py`: `Authorization: Bearer` ya no
      abre nada.
  - **Hecho cuando:** los tests pasan y no queda `Bearer` ni CORS en el
    código.
  - **En simple:** se quita la cerradura vieja, para que solo exista una
    entrada y tenga alarma.
  - **Commit:** `feat(002): T70 solo sesión, control de origen y sin caché`

- [x] **T71 · El robot prueba la sesión**
  - **Cubre:** RF-1, RF-2, RNF-5, CL-25, CL-51, CL-52, CL-53 · Plan §7.3
  - **Depende de:** T70
  - **Tests primero:** `tests/e2e/session.spec.ts`:
    - tras entrar, ni la contraseña ni el token están en `localStorage` ni
      al alcance del código de la página;
    - recargar no vuelve a pedir la contraseña;
    - `S002 CL-52:` la cookie copiada antes de cerrar sesión ya no sirve;
    - `S002 CL-51:` con dos dispositivos, «Cerrar todas» saca a los dos;
    - `S002 CL-25:` si la sesión desaparece con un formulario abierto, se
      conserva lo escrito;
    - `S002 CL-53:` `finanzas.v1.password` se borra al abrir.
  - **Hecho cuando:** pasa en `iphone`, `android` y `narrow`.
  - **En simple:** el robot intenta colarse con una manilla anulada y
    comprueba que no puede.
  - **Commit:** `test(002): T71 e2e de la sesión`

- [x] **T54 · `vercel.json`: reenvío, rutas, caché y CSP**
  - **Cubre:** RF-26, RNF-5, RF-25 (caché), R-9 · Plan §4.5, §4.8, §6.4
  - **Depende de:** T52, T71
  - **Tests primero:** `tests/unit/vercel-config.test.ts`:
    - `/api/*` se reenvía a Render y va antes de la regla de la SPA;
    - toda otra ruta se reescribe a `/index.html`;
    - `index.html`, `sw.js` y el manifiesto llevan `no-cache`;
    - `/assets/*` se guarda en caché un año;
    - la CSP tiene `script-src 'self'` y `connect-src 'self'`.
    - Además, una E2E comprueba que la app funciona con esa CSP puesta.
  - **Hecho cuando:** los tests pasan.
  - **En simple:** reglas para el servidor de la web: qué reenviar al
    núcleo, qué guardar en caché y de dónde puede venir el código.
  - **Commit:** `feat(002): T54 cabeceras de seguridad y caché`

- [x] **T55 · Accesibilidad y diseño en ambos temas**
  - **Cubre:** RNF-2, RNF-9, RF-23 (tema), CL-39 · Plan §7.4
  - **Depende de:** T51
  - **Tests primero:** `tests/e2e/a11y.spec.ts`. En cada pantalla, en
    tema claro y oscuro:
    - axe con WCAG 2 AA da 0 violaciones;
    - todo control mide ≥ 44 × 44 px;
    - a 360 px no hay desplazamiento horizontal;
    - `S002 CL-39` con datos largos;
    - los gastos llevan signo «−» en el texto.
  - **Hecho cuando:** pasa en `narrow`, `iphone` y `android`.
  - **En simple:** la app se lee bien de día y de noche, los botones son
    fáciles de tocar y nada se sale de la pantalla.
  - **Commit:** `test(002): T55 accesibilidad en tema claro y oscuro`

- [x] **T56 · Cobertura de la web y trazabilidad de casos límite**
  - **Cubre:** RNF-8, criterio de finalización 1 · Plan §7.5, §7.6, §7.7
  - **Depende de:** T53, T54, T55, T71
  - **Tests primero:** `tests/traceability.test.ts` falla si algún CL del
    1 al 54 no aparece como `test_s002_cl_<n>_` en `backend/tests/`, como
    `S002 CL-<n>:` en `frontend/tests/` o como `S002 CL-<n>` en
    `docs/review-002.md`.
  - **Hecho cuando:**
    - el test pasa;
    - Vitest exige ≥ 95 % en `src/lib/` y ≥ 80 % global, y la CI lo
      cumple;
    - existe `docs/review-002.md` con la lista P-1 a P-15 del plan §7.7
      sin llenar, incluidas `S002 CL-28` y `S002 CL-46`.
  - **En simple:** una prueba vigila que ningún caso de la spec quede sin
    probar, y queda lista la hoja de revisión para tu celular.
  - **Commit:** `test(002): T56 cobertura y trazabilidad de la web`

- [x] **T57 · Guía de publicación (`docs/deploy.md`)**
  - **Cubre:** RF-26, RF-3 (ping), D-5 · Plan §6
  - **Depende de:** T11, T54
  - **Tests primero:** no aplica (documento).
  - **Hecho cuando:** `docs/deploy.md` tiene, en español:
    - los pasos 6.1 a 6.9 del plan;
    - la tabla de variables de cada panel, **sin valores reales**;
    - las verificaciones V-1 a V-8;
    - el ping y por qué alcanzan las 750 h;
    - el riesgo aceptado de dejar una sesión abierta (D-5) y cómo cerrar
      todas las sesiones;
    - cómo publicar una versión nueva (PR → verde → fusión).
  - **En simple:** el manual para publicar la app, para que puedas
    repetirlo sin ayuda.
  - **Commit:** `docs(002): T57 guía de publicación`

- [x] **T58 · Fusionar la fase 5**
  - **Cubre:** criterio de finalización 3 · AGENTS.md regla 8
  - **Depende de:** T52 a T57 y T68 a T71
  - **Tests primero:** no aplica.
  - **Hecho cuando:** PR con T52–T57 y T68–T71, CI en verde y fusionado por ti.
  - **En simple:** el código queda terminado y listo para publicar.
  - **Commit:** no aplica.

---

## Fase 6 — Publicación

**Rama:** `002-fase-6-publicacion`, solo para la URL de Render en
`vercel.json`, los resultados en `docs/review-002.md`, la versión, los
cambios de RF-27 (T73 y T74), la clave de la cookie (T75) y las copias de
seguridad (T72). Los pasos en Neon, Render, Vercel y cron-job.org los
haces tú en sus paneles, con la guía `docs/deploy.md`. Yo te acompaño paso
a paso, pero nunca escribo la contraseña ni las cadenas de conexión.

**Regla de la fase:** hasta que T62 esté `[x]`, en producción solo se
usan contraseñas incorrectas de prueba y no se crea ninguna cuenta ni
movimiento. Única excepción: V-6 y V-8 necesitan entrar de verdad; la
contraseña real la escribes tú en la app, nunca en la terminal.

- [x] **T59 · Neon**
  - **Cubre:** RF-26 · Plan §6.2, R-13
  - **Depende de:** T58
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - existe el proyecto Free en AWS US East con PostgreSQL 16 y cómputo
      fijo de 0,25 CU;
    - las cadenas con pooler y directa están solo en Render (y, si quieres,
      en tu gestor de contraseñas), nunca en archivos. Se pueden volver a
      copiar desde Neon.
  - **En simple:** se crea la base de datos en internet.
  - **Commit:** no aplica.

- [x] **T60 · Render**
  - **Cubre:** RF-26, RF-27 (16+ caracteres), RNF-5 · Plan §6.1, §6.3, §6.6 (V-1 a V-3), R-7
  - **Depende de:** T59
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - el servicio Free con runtime Docker está desplegado;
    - las migraciones corrieron (en el log se ve `alembic upgrade head`
      sin errores);
    - V-1: `/health` responde `ok`;
    - V-2: `/docs` responde `404`;
    - V-3: `/balances` sin sesión responde `401`.
    - Si Render no ofrece Docker en el plan Free, **se detiene** (R-7).
  - **En simple:** se sube el núcleo a internet y se comprueba que está
    vivo y cerrado con llave.
  - **Commit:** no aplica.

- [x] **T61 · Vercel y origen autorizado**
  - **Cubre:** RF-26, RNF-5, CL-40 · Plan §6.4, §6.5, §6.6 (V-4, V-7, V-8)
  - **Depende de:** T60
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - `vercel.json` reenvía `/api/*` a la URL real de Render (cambio con PR
      en verde) y el proyecto de Vercel está desplegado, sin variables de
      entorno;
    - `CORS_ORIGINS` en Render tiene el dominio exacto;
    - V-4: un `POST` con un origen ajeno responde `403`;
    - V-7: `http://` redirige a `https://`;
    - V-8: por Vercel, la cookie llega con todos sus atributos y las
      respuestas no se guardan en caché. No se crean datos;
    - `S002 CL-40` anotado en `docs/review-002.md`: una *preview* no puede
      iniciar sesión.
  - **En simple:** se sube la web y se le dice al núcleo que solo acepte
    cambios que vengan de ella.
  - **Commit:** `docs(002): T61 resultados del origen y la cookie en producción`

> **T73 (identificar la conexión, aprobada el 2026-12-29).** V-5 no
> cumplió con la regla de la T5. Va aquí, antes de la T62, sin renumerar.

- [x] **T73 · Identificar la conexión con `CF-Connecting-IP`**
  - **Cubre:** RF-27, CL-46, CL-55, R-1 · Plan §5.2
  - **Depende de:** T61
  - **Tests primero:** `tests/unit/test_client_ip.py` y
    `tests/integration/test_login_throttle_api.py`:
    - en producción se usa `CF-Connecting-IP` y cada IP tiene su contador;
    - CL-46: cambiar `X-Forwarded-For` no evita el bloqueo;
    - CL-55: si `CF-Connecting-IP` falta, viene repetida o no es una IP
      válida, todas esas peticiones comparten un contador;
    - en local se ignoran las dos cabeceras.
  - **Hecho cuando:** los tests pasan y la CI está en verde.
  - **En simple:** el núcleo deja de leer el sello del mensajero interno,
    que cambia, y lee el que Cloudflare pone con el remitente.
  - **Commit:** `fix(002): T73 identificar la conexión con CF-Connecting-IP`

> **T74 (contador general, aprobada el 2026-12-29).** V-9 no se bloqueó a
> través de Vercel. Va aquí, antes de cerrar la T62.

- [x] **T74 · Contador general de intentos fallidos**
  - **Cubre:** RF-27, CL-56, D-7 · Plan §5.2, §6.1
  - **Depende de:** T73
  - **Tests primero:** `tests/unit/test_login_throttle.py` y
    `tests/integration/test_login_throttle_api.py`:
    - 29 fallos repartidos entre varias conexiones no bloquean y el 30.º
      bloquea a todas, incluso con la contraseña correcta (CL-56);
    - un acierto no reinicia el contador general;
    - los rechazos de una conexión ya bloqueada no suman al general;
    - se levanta a los 900 s, y una sesión abierta sigue funcionando.
  - **Hecho cuando:** los tests pasan, la CI está en verde y
    `docs/deploy.md` explica las dos opciones de contraseña y qué hacer si
    alguien me bloquea a propósito.
  - **En simple:** además de la libreta de cada portero, hay una libreta
    común donde se suman los fallos de todas las puertas.
  - **Commit:** `feat(002): T74 contador general de intentos fallidos`

- [x] **T62 · Experimentos V-5, V-6 y V-9 (compuerta antes de datos reales)**
  - **Cubre:** RF-27, RNF-5, CL-46, riesgo R-1 · Plan §6.6
  - **Depende de:** T73 y T74, ya fusionadas y publicadas
  - **Tests primero:** no aplica (experimento en producción).
  - **Hecho cuando:**
    - **V-5:** desde el computador y directo a Render, 11
      `POST /api/v1/session` con contraseña **incorrecta** inventada y un
      `X-Forwarded-For` falso distinto en cada uno; el 11.º responde `429`.
      Uno más con una `CF-Connecting-IP` inventada se rechaza o responde
      `429`;
    - **V-6:** durante ese bloqueo, el iPhone entra bien por Vercel y una
      sesión ya abierta sigue funcionando;
    - **V-9:** después de V-6, intentos fallidos a través de Vercel y luego
      directos a Render. Se cuentan solo los `401`: con 30, cualquier
      conexión recibe `429`, también una con menos de 10 fallos propios;
    - los tres resultados, con fecha, están en `docs/review-002.md`
      (`S002 CL-46`, P-12);
    - después se reinicia el servicio en Render, o se esperan 15 minutos,
      para limpiar los contadores.
    - **Si V-5 o V-6 fallan:** la tarea queda `[ ]`, no se carga ningún
      dato real y se propone un cambio a RF-27 con lo observado.
    - **Si V-9 no bloquea:** no se improvisa; se propone un cambio a RF-27
      y la tarea queda `[ ]` hasta que decidas.
  - **En simple:** un experimento para confirmar que la alarma reconoce
    de verdad quién está tocando la puerta, antes de guardar tu dinero
    real.
  - **Commit:** `docs(002): T62 verificación de la ip del cliente`

> **T75 (clave de la cookie, aprobada el 2026-12-29).** Resuelve el riesgo
> R-16 antes de guardar datos reales.

- [x] **T75 · Firmar la cookie con una clave aparte**
  - **Cubre:** RNF-5, RF-2, CL-57, R-16 · Plan §5.4, §5.5, §6.3
  - **Depende de:** T62
  - **Tests primero:** `tests/unit/test_session_token.py`,
    `tests/unit/test_config.py` y `tests/integration/test_sessions_api.py`:
    - la contraseña sola no reproduce la firma de la cookie;
    - cambiar `APP_PASSWORD` o `SESSION_SECRET` cierra todas las sesiones;
    - CL-57: en producción, si `SESSION_SECRET` falta, está vacía o tiene
      menos de 32 caracteres, el núcleo no arranca, y el error la nombra sin
      mostrar su valor;
    - en local es opcional.
  - **Hecho cuando:** los tests pasan, la CI está en verde y
    `docs/deploy.md` y `.env.example` explican la variable.
  - **Antes de fusionar:** `SESSION_SECRET` ya está creada en Render. Si no,
    la versión nueva no arranca.
  - **En simple:** la manilla del evento lleva un sello que solo tiene el
    organizador. Mirándola ya no se puede averiguar la contraseña de la
    entrada.
  - **Commit:** `feat(002): T75 firmar la cookie con una clave aparte`

- [x] **T63 · Ping externo**
  - **Cubre:** RF-3, D-2 · Plan §6.7
  - **Depende de:** T60
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - la tarea de cron-job.org llama a `GET /api/v1/health` cada 10 min y
      avisa por correo si falla;
    - tras 24 h, su historial muestra todas las llamadas en verde y
      Render no se durmió (P-9);
    - Neon sigue apagándose solo (P-11).
  - **En simple:** un «despertador» gratuito llama al núcleo cada 10
    minutos para que no se duerma.
  - **Commit:** `docs(002): T63 ping externo activo`

- [x] **T64 · Instalar en el iPhone y revisión sin datos reales**
  - **Cubre:** RF-1, RF-8, RF-23, RF-24, RF-25, RNF-2, RNF-11 · Plan §6.8, §7.7
  - **Depende de:** T62, T63, T75
  - **Tests primero:** no aplica (revisión manual).
  - **Hecho cuando:** en `docs/review-002.md` están anotados, con fecha y
    resultado:
    - P-1: instalación desde Safari;
    - P-2: teclado al tocar «+», **sin guardar**;
    - P-6: pantalla ancha;
    - P-7: mensajes en modo avión y con el servidor caído (simulado con
      una URL equivocada en local, nunca apagando producción);
    - P-10: selector de fecha;
    - P-13: estructura lista para Reportes;
    - P-14: navegadores;
    - P-15: el gestor de contraseñas guarda y rellena, en Safari y en la
      app instalada.
    - En este punto no se crea ninguna cuenta ni movimiento.
  - **En simple:** instalas la app y revisamos juntos que se vea y se
    comporte bien, sin tocar todavía tu dinero.
  - **Commit:** `docs(002): T64 revisión en el iphone`

- [x] **T65 · Versión de prueba para el aviso de actualización**
  - **Cubre:** RF-25, CL-28 · Plan §4.8, §7.7 (P-8)
  - **Depende de:** T64
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - en esta rama se sube la versión de `package.json` (por ejemplo,
      `0.2.1`) y se fusiona con un PR en verde;
    - con la app abierta en el iPhone, aparece el aviso;
    - al abrirla desde cero, se ve la versión nueva en «Más»;
    - el resultado está en `docs/review-002.md` (`S002 CL-28`).
  - **En simple:** se publica un cambio mínimo para ver que el celular se
    entera de las versiones nuevas.
  - **Commit:** `chore(002): T65 subir versión para probar la actualización`

> **T72 (copias de seguridad, aprobada el 2026-12-29).** Va aquí, entre la
> T65 y la T66, sin renumerar las demás.

- [x] **T72 · Copias de seguridad de la base**
  - **Cubre:** RNF-12 · Plan §6.10, §7.7 (P-16), R-15
  - **Depende de:** T62
  - **Tests primero:** `tests/integration/test_backup.py`, con una base
    sintética:
    - copiar y restaurar conserva cuentas, movimientos, versiones y
      saldos;
    - la copia no se puede leer sin la clave y no trae sesiones;
    - la cadena de conexión no aparece en la salida, en los errores ni en
      los argumentos de los programas;
    - el nombre lleva fecha y hora, y una copia existente nunca se
      sobrescribe;
    - se rechaza guardar dentro del repositorio y restaurar en una base
      que no sea `finanzas_restore` local;
    - si la copia falla, no queda un archivo a medias que parezca bueno.
  - **Hecho cuando:**
    - los tests pasan en la CI;
    - `docs/deploy.md` explica cómo copiar, probar la copia y recuperar la
      app en un proyecto nuevo de Neon;
    - la guía indica guardar una segunda copia cifrada en Google Drive o
      iCloud, con la clave en un gestor accesible también desde el
      celular;
    - copiaste la base publicada, todavía sin datos reales, y la
      restauraste en local: P-16 en `docs/review-002.md`, solo «cumple» y
      la fecha.
  - **En simple:** una caja fuerte con una copia de tus datos, y un
    simulacro para saber que abre.
  - **Commit:** `feat(002): T72 copias de seguridad de la base`

- [x] **T66 · Fusionar la fase 6**
  - **Cubre:** criterio de finalización 6 · AGENTS.md regla 8
  - **Depende de:** T61 a T65 y T72
  - **Tests primero:** no aplica.
  - **Hecho cuando:** PR con los resultados de la revisión (y la versión
    de T65), CI en verde y fusionado por ti.
  - **En simple:** quedan guardados los resultados de la publicación.
  - **Commit:** no aplica.

- [x] **T67 · Crear mis cuentas reales y primer gasto real**
  - **Cubre:** criterios de finalización 4, 5 y 6, RNF-3, RNF-6, RNF-12, RF-6, RF-12 · Plan §6.8, §6.10, §7.7 (P-3, P-4, P-5, P-16)
  - **Depende de:** T66
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - desde la app instalada en tu iPhone creas tus cuentas reales: Lulo
      Bank, sus bolsillos, Nequi y Efectivo, con su saldo inicial y su
      fecha de inicio;
    - registras tu primer gasto real en 3 toques más el monto;
    - haces y pruebas la primera copia de seguridad real, y subes la
      segunda copia cifrada (P-16; Plan §6.10);
    - mides RNF-3 (P-3: cinco intentos con datos 4G, todos dentro de los
      umbrales) y revisas P-4 y P-5 con datos reales;
    - en `docs/review-002.md` anotas **solo** «cumple» o «no cumple» y
      los tiempos, **nunca** nombres de comercios, montos ni saldos;
    - `git status` y la revisión del diff confirman que no entró ningún
      dato real (RNF-6);
    - la spec 002 pasa a «Implementada» y todas las casillas de este
      archivo están `[x]`.
    - Cambiar el estado de la spec es un cambio de `specs/`, así que se
      hace con tu petición explícita (regla 5) y va en una rama con PR.
  - **Cerrada con excepciones (2027-01-01), por decisión tuya:** P-3 no se
    midió, y el primer gasto real, P-4 y P-5 quedan sin confirmar. No se
    dan por cumplidos (spec §8.1).
  - **En simple:** el estreno: la app ya lleva tu dinero real y
    registraste tu primer gasto en segundos, desde el celular.
  - **Commit:** `chore(002): T67 spec 002 implementada`

### Mejora después del cierre

Rama: `002-boton-coma`.

- [x] **T76 · Botón «,» en los campos de dinero (versión 0.2.2)**
  - **Cubre:** RF-5, CL-58 · Plan §3.4, §3.5
  - **Depende de:** T27
  - **Tests primero:**
    - `tests/unit/money-comma.test.ts`: qué texto deja `addDecimalComma` con
      el campo vacío, con «25.000», «25.», «-» y con una coma ya escrita;
    - `tests/components/amount-input.test.tsx`: el botón está en todos los
      campos, mide 44 px y no cierra el teclado. `S002 CL-58:` «25.000» +
      «,» + «50» da `2500050`.
  - **Hecho cuando:** los tests pasan, la versión es `0.2.2` y el PR está en
    verde. Lo fusionas tú.
  - **En simple:** si tu teclado no tiene coma, la app te la presta.
  - **Commit:** `feat(002): T76 botón de coma en los montos`

---

## Verificación de cobertura

Cada requisito y caso límite de la spec aparece en al menos una tarea.

| Requisito | Tareas |
|-----------|--------|
| RF-1 | T22, T64, T68, T69, T71 |
| RF-2 | T19, T25, T68, T69, T71 |
| RF-3 | T21, T23, T34, T57, T63 |
| RF-4 | T23, T52 |
| RF-5 | T17, T27, T76 |
| RF-6 | T18, T49, T67 |
| RF-7 | T16, T32 |
| RF-8 | T8, T28, T29, T36, T64 |
| RF-9 | T30, T34 |
| RF-10 | T31, T50 |
| RF-11 | T19, T33 |
| RF-12 | T20, T34, T67 |
| RF-13 | T38 |
| RF-14 | T39 |
| RF-15 | T42, T50 |
| RF-16 | T43, T50 |
| RF-17 | T40, T41, T50 |
| RF-18 | T44, T50 |
| RF-19 | T45, T50 |
| RF-20 | T46, T50 |
| RF-21 | T47, T50 |
| RF-22 | T48, T50 |
| RF-23 | T14, T24, T25, T55, T64, T69 |
| RF-24 | T20, T21, T49, T64 |
| RF-25 | T52, T53, T54, T64, T65 |
| RF-26 | T2, T4, T11, T54, T57, T59, T60, T61, T70 |
| RF-27 | T3, T5, T6, T7, T60, T62, T70, T73, T74 |
| RF-28 | T8, T9, T10, T29 |
| RNF-1 | T36 |
| RNF-2 | T24, T55, T64 |
| RNF-3 | T67 |
| RNF-4 | T17, T18 |
| RNF-5 | T4, T7, T54, T60, T61, T62, T68, T70, T71, T75 |
| RNF-6 | T35, T67 (y revisión en cada PR) |
| RNF-7 | T7, T17, T49 |
| RNF-8 | T15, T35, T56 |
| RNF-9 | T55 |
| RNF-10 | T10, T68 |
| RNF-11 | T24, T64 |
| RNF-12 | T72, T67 |

| Casos límite | Tareas |
|--------------|--------|
| CL-1, CL-2, CL-3, CL-4, CL-5 | T17 |
| CL-6 | T17, T27 |
| CL-7 | T17, T18 |
| CL-8 | T34 |
| CL-9 | T20, T34 |
| CL-10 | T23 |
| CL-11 | T23, T34 |
| CL-12, CL-13 | T30 |
| CL-14 | T31 |
| CL-15 | T34, T50 |
| CL-16 | T16, T32 |
| CL-17 | T34, T50 |
| CL-18 | T31 |
| CL-19 | T44 |
| CL-20 | T45 |
| CL-21, CL-22 | T43 |
| CL-23 | T47, T50 |
| CL-24 | T48, T50 |
| CL-25 | T22, T69, T71 |
| CL-26 | T25, T69 |
| CL-27 | T40 |
| CL-28 | T53, T65 |
| CL-29 | T4, T70 |
| CL-30, CL-31, CL-32 | T17 |
| CL-33, CL-34 | T22, T69 (y CL-34 en T7 y T70) |
| CL-35, CL-36 | T16, T32 |
| CL-37 | T28, T34 |
| CL-38 | T42 |
| CL-39 | T49, T55 |
| CL-40 | T4, T61, T70 |
| CL-41 | T53 |
| CL-42 | T23 |
| CL-43 | T17 |
| CL-44 | T23, T33 |
| CL-45 | T7, T70 |
| CL-46 | T5, T7, T62, T70, T73 |
| CL-47 | T3 |
| CL-48 | T41 |
| CL-49 | T42 |
| CL-50 | T68 |
| CL-51, CL-52 | T68, T71 |
| CL-53 | T69, T71 |
| CL-54 | T70 |
| CL-55 | T73 |
| CL-56 | T74 |
| CL-57 | T75 |
| CL-58 | T76 |

| Criterio de finalización (spec §8) | Tareas |
|------------------------------------|--------|
| 1. Pruebas y revisiones de todos los RF y CL | T56, T67 |
| 2. E2E del registro rápido | T36 |
| 3. CI en verde con cobertura | T15, T35, y las fusiones T12, T26, T37, T51, T58 |
| 4. Publicada, instalada y primer gasto real | T59 a T61, T64, T67 |
| 5. RNF-3 medido y cumplido | T67 (sin medir: spec §8.1) |
| 6. Sin datos reales, docs apagada, guía | T57, T60, T66, T67 |

**Requisitos sin tarea:** ninguno. Los 28 RF, los 12 RNF y los 58 casos
límite están cubiertos, y la prueba de T56 lo vigila de forma automática.
