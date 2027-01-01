# Plan 002 — Web

- **Spec:** [spec.md](spec.md) (aprobada)
- **Estado:** Aprobado
- **Fecha:** 2026-11-26

Este documento describe **cómo** se construye la spec 002. Si algo de
aquí contradice la spec, manda la spec, y se corrige primero allí (regla 5
de AGENTS.md).

- Secciones 1 a 7: los siete temas pedidos.
- Sección 8: trazabilidad.
- Sección 9: riesgos.
- Sección 10: cambios que este plan propone a otros documentos.
- Sección 11: el plan en lenguaje no técnico.

Este plan añade **una sola tabla**, `sessions` (migración 0005, §5.5). No
cambia las que ya existen.

**Cambio aprobado el 2026-12-29:** la contraseña ya no se guarda en el
celular ni va en cada petición. Abre una sesión con cookie (§4.5, §5.5).

**Agregado el 2026-12-29:** copias de seguridad de la base (§6.10).

**Cambio aprobado el 2026-12-29:** el límite de intentos identifica la
conexión con `CF-Connecting-IP`, porque V-5 no cumplió (§5.2, R-1).

**Cambio aprobado el 2026-12-29:** contador general de intentos, porque V-9
no se bloqueó a través de Vercel, y la contraseña puede ser una frase (§5.2,
§6.1).

**Cambio aprobado el 2026-12-29:** la cookie de sesión se firma con una clave
aparte, `SESSION_SECRET` (§5.5, R-16).

---

## 1. Arquitectura del frontend

### 1.1 Vista general

```
iPhone (PWA instalada)            Vercel (Hobby, free)        Render (free)            Neon (free)
┌──────────────────────────┐     ┌────────────────────┐     ┌──────────────────┐     ┌────────────┐
│ React (pantallas)        │     │ archivos estáticos │     │ FastAPI (núcleo) │ SQL │ PostgreSQL │
│ TanStack Query (caché)   │ ──▶ │                    │     │ control de origen│ ──▶ │ (pooler)   │
│ api/client.ts (fetch)    │ JSON│ reenvía /api/*     │ ──▶ │ sesión (cookie)  │     └────────────┘
│ service worker           │  +  └────────────────────┘     │ límite del login │
│   (solo estáticos)       │ cookie                         └──────────────────┘
└──────────────────────────┘                                         ▲ GET /health cada 10 min
                                                              cron-job.org (free)
```

- **La web es estática.** Vercel solo sirve archivos (HTML, JS, CSS e
  íconos). Toda la lógica de negocio sigue en el núcleo.
- **La web y la API comparten dirección.** Vercel reenvía `/api/` al
  núcleo (spec D-8), y por eso Safari acepta la cookie de la sesión.
- **El service worker** guarda solo los archivos de la app para que abra
  rápido. **Nunca guarda respuestas de la API.** Así no quedan datos
  financieros guardados en el dispositivo y se cumple RF-4: no hay modo
  sin conexión.

### 1.2 Estructura de carpetas

```
frontend/
├── package.json              # scripts: dev, build, preview, test, lint, typecheck, e2e
├── package-lock.json
├── .nvmrc                    # versión de Node (24, LTS)
├── index.html                # metas de PWA para iOS, viewport-fit=cover
├── vite.config.ts            # React, Tailwind, PWA, alias @/
├── tsconfig.json             # strict: true (AGENTS.md)
├── biome.json                # lint + formato
├── playwright.config.ts      # dispositivos móviles, servidores de prueba
├── vercel.json               # reenvío de /api, reescritura SPA, caché y CSP
├── public/
│   ├── icons/                # 192, 512, maskable y apple-touch-icon (180)
│   └── favicon.svg
├── src/
│   ├── main.tsx              # punto de entrada: monta <App/>
│   ├── app/
│   │   ├── App.tsx           # proveedores: Query, Sesión, Conexión, Actualización, Router
│   │   ├── routes.tsx        # tabla de rutas (sección 1.3)
│   │   └── nav.ts            # pestañas de la barra inferior (una lista de datos)
│   ├── lib/                  # lógica pura, sin React ni red: se prueba con unitarias
│   │   ├── money.ts          # texto ↔ centavos (sección 3)
│   │   ├── dates.ts          # «hoy» en Bogotá, ayer, rangos de mes, formato
│   │   ├── text.ts           # clave de búsqueda (sin tildes ni mayúsculas)
│   │   ├── clock.ts          # now() inyectable para fijar «hoy» en tests
│   │   └── storage.ts        # localStorage con prefijo y clearAll()
│   ├── api/
│   │   ├── client.ts         # fetch, tiempo máximo y errores tipados
│   │   ├── errors.ts         # ApiError: http, unauthorized, rate_limited, network, timeout…
│   │   ├── types.ts          # tipos de los JSON del núcleo (plan 001 §4)
│   │   └── queries.ts        # hooks de TanStack Query por recurso
│   ├── session/
│   │   ├── SessionProvider.tsx     # sesión: entrar, expirar, cerrar una o todas
│   │   ├── ConnectionProvider.tsx  # despertar (RF-3), en línea/sin conexión, primer plano
│   │   └── UpdateProvider.tsx      # versión nueva de la PWA (RF-25)
│   ├── features/             # una carpeta por área; cada una con sus pantallas
│   │   ├── login/LoginLayer.tsx
│   │   ├── home/HomeScreen.tsx
│   │   ├── register/         # el formulario de registro rápido y sus piezas
│   │   │   ├── RegisterSheet.tsx
│   │   │   ├── MovementForm.tsx      # compartido con «corregir» (RF-19)
│   │   │   ├── AmountInput.tsx       # campo de monto (+ botón ± en saldos)
│   │   │   ├── TypeSwitch.tsx        # gasto / ingreso / transferencia / rendimiento
│   │   │   ├── CategoryGrid.tsx      # opciones grandes, orden de RF-28
│   │   │   ├── AccountPicker.tsx
│   │   │   ├── DateChips.tsx         # hoy · ayer · selector
│   │   │   ├── MerchantInput.tsx     # sugerencias filtradas en local (RF-11)
│   │   │   └── lastAccounts.ts       # última cuenta por tipo, en este dispositivo
│   │   ├── movements/
│   │   │   ├── MovementsScreen.tsx
│   │   │   ├── MovementFilters.tsx   # filtros + aviso «no incluye bolsillos»
│   │   │   ├── MovementList.tsx      # agrupada por día, carga incremental
│   │   │   ├── filtersStore.tsx      # filtros de la pestaña, en memoria
│   │   │   ├── MovementDetailScreen.tsx
│   │   │   ├── HistoryList.tsx
│   │   │   ├── EditMovementScreen.tsx
│   │   │   └── VoidDialog.tsx
│   │   ├── accounts/
│   │   │   ├── AccountsScreen.tsx    # saldos agrupados y total
│   │   │   ├── AccountScreen.tsx     # una cuenta: datos + movimientos + acciones
│   │   │   ├── AdjustDialog.tsx
│   │   │   ├── AccountForm.tsx       # crear y renombrar
│   │   │   └── ArchivedAccountsScreen.tsx
│   │   ├── categories/
│   │   │   ├── CategoriesScreen.tsx
│   │   │   └── CategoryForm.tsx
│   │   └── more/MoreScreen.tsx       # categorías, versión, cerrar sesión o todas
│   ├── components/
│   │   ├── ui/               # componentes de shadcn/ui copiados al repo
│   │   ├── AppShell.tsx      # contenido + barra inferior + capas
│   │   ├── TabBar.tsx        # pestañas + botón central «+»
│   │   ├── Money.tsx         # muestra un monto con signo y color
│   │   ├── Banner.tsx        # sin conexión · conectando · no se pudo conectar · versión nueva
│   │   ├── Toast.tsx         # confirmación breve (aria-live)
│   │   ├── FieldError.tsx
│   │   ├── EmptyState.tsx
│   │   └── LoadingState.tsx
│   └── styles/index.css      # Tailwind + tokens de color claro/oscuro
└── tests/
    ├── setup.ts              # jest-dom, MSW, reloj fijo
    ├── unit/                 # lib/: money, dates, text, storage
    ├── components/           # pantallas y piezas con Testing Library + MSW
    ├── traceability.test.ts  # cada CL de la spec tiene su prueba o revisión (§7.6)
    └── e2e/                  # Playwright contra núcleo + PostgreSQL reales
```

**Regla de capas en el frontend**, con la misma idea que `domain/` en el
backend:
- `lib/` no importa React, `fetch` ni nada del navegador. Es lógica pura.
- `api/` es lo único que habla con la red.
- `features/` y `components/` nunca llaman a `fetch` directamente.

### 1.3 Pantallas y rutas

| Ruta | Pantalla | Qué hace | RF |
|------|----------|----------|----|
| `/` | `HomeScreen` | Saldo total, gasto, ingreso y neto del mes, y los últimos 10 movimientos | RF-13 |
| `/movimientos` | `MovementsScreen` | Lista con filtros, totales y carga incremental | RF-17 |
| `/movimientos/:id` | `MovementDetailScreen` | Datos, estado, acciones e historial | RF-18, RF-20 |
| `/movimientos/:id/corregir` | `EditMovementScreen` | `MovementForm` con los datos actuales y el tipo bloqueado | RF-19 |
| `/cuentas` | `AccountsScreen` | Saldos agrupados (banco + bolsillos) y total | RF-14 |
| `/cuentas/nueva` | `AccountForm` | Crear cuenta | RF-21 |
| `/cuentas/archivadas` | `ArchivedAccountsScreen` | Archivadas, con desarchivar y borrar | RF-21 |
| `/cuentas/:id` | `AccountScreen` | Datos, movimientos con filtros propios y acciones | RF-15, RF-16, RF-21 |
| `/mas` | `MoreScreen` | Categorías, versión, cerrar sesión y cerrar todas las sesiones | RF-23, RF-2 |
| `/mas/categorias` | `CategoriesScreen` | Crear, renombrar, archivar, desarchivar y borrar | RF-22 |
| *(capa)* | `RegisterSheet` | Registro rápido. No es una ruta: es una hoja que se abre sobre cualquier pestaña | RF-8 a RF-12 |
| *(capa)* | `LoginLayer` | Contraseña. Se muestra encima de todo cuando no hay sesión | RF-1 |
| `/reportes` | *(spec 003)* | Se añade en la 003 | — |

**Por qué el registro y el login son «capas» y no rutas:**
- **Registro.** El campo de monto ya existe en la página antes de tocar
  «+». Así el foco y el teclado se piden en el mismo toque, que es lo que
  exige Safari (sección 4.6). Al abrirse, la hoja añade una entrada al
  historial del navegador. Por eso el «atrás» del iPhone la cierra. Al
  guardar, la hoja quita su entrada (`history.back()`), y así el «atrás»
  nunca vuelve a un formulario ya guardado (RF-12, CL-37).
- **Login.** Si la sesión deja de valer en medio de un registro, el
  login se pone **encima** del formulario sin desmontarlo. Al volver a
  entrar, lo escrito sigue ahí (RF-1, CL-25).

### 1.4 Navegación lista para la pestaña Reportes

`app/nav.ts` es una lista de datos. La barra se dibuja a partir de ella:

```ts
// Pseudocódigo: añadir Reportes en la 003 = una línea aquí + su ruta.
export const TABS = [
  { id: "home",      label: "Inicio",      path: "/",            icon: Home },
  { id: "movements", label: "Movimientos", path: "/movimientos", icon: List },
  { id: "accounts",  label: "Cuentas",     path: "/cuentas",     icon: Wallet },
  { id: "more",      label: "Más",         path: "/mas",         icon: Menu },
] as const;
```

**Distribución de `TabBar`:**
- El botón «+» queda siempre en el centro exacto de la barra.
- Las pestañas se reparten en dos grupos, uno a cada lado del «+». A la
  izquierda van las primeras `⌊n/2⌋` pestañas y a la derecha el resto.
- Con 4 pestañas quedan 2 y 2. Con 5 (en la 003) quedan 2 y 3: el «+»
  sigue centrado y ninguna pestaña cambia de orden.

**Prueba que deja lista la 003:** un test de componente dibuja la barra
con una quinta pestaña de prueba a 360 px y comprueba dos cosas: que cada
pestaña mide al menos 44 × 44 px y que el «+» sigue centrado.

**Detalles para el iPhone:**
- La barra deja espacio para la «barra de inicio» del iPhone, con
  `padding-bottom: env(safe-area-inset-bottom)` y `viewport-fit=cover`.
- Todo campo de texto usa una letra de al menos 16 px. Con menos, Safari
  amplía la pantalla al tocar el campo.

### 1.5 Responsabilidades de cada parte

| Parte | Qué hace | Qué NO hace |
|-------|----------|-------------|
| `lib/` | Convierte montos, calcula fechas en Bogotá, normaliza textos para buscar | No conoce React, ni la red, ni el almacenamiento |
| `api/client.ts` | Aplica el tiempo máximo y convierte toda falla en un `ApiError` tipado | No decide qué mostrar |
| `api/queries.ts` | Define qué se pide, cuándo se recarga y qué se invalida después de guardar | No valida reglas de negocio |
| `session/` | Estado global: sesión, conexión con el núcleo, versión nueva | No dibuja pantallas (solo expone estado y acciones) |
| `features/` | Pantallas y formularios. Validan **solo el formato** antes de enviar | No calculan saldos, totales, diferencias de ajuste ni si una corrección cambió algo |
| `components/` | Piezas visuales reutilizables | No piden datos |

---

## 2. Librerías y herramientas (regla 6 de AGENTS.md)

**Criterio:** cada dependencia debe ahorrar más de lo que cuesta
mantenerla. Las versiones exactas se fijan en `package-lock.json` al
instalar (la estable más reciente de la versión mayor indicada).

### 2.1 Elegidas

| Herramienta | Para qué | Por qué esta | Alternativa descartada |
|-------------|----------|--------------|------------------------|
| **React 19** + `react-dom` | Interfaz por componentes | La fija AGENTS.md. Tiene el ecosistema más grande, útil para el portafolio | **Preact**: más liviano, pero las primitivas de Radix (shadcn) dependen de detalles de React y la compatibilidad no está garantizada |
| **Vite** + `@vitejs/plugin-react` | Servidor de desarrollo y compilación | Lo fija AGENTS.md. Es rápido, genera una web estática (lo que sirve Vercel) y tiene plugin de PWA | **Next.js**: trae servidor y SSR (*server-side rendering*, generar las páginas en el servidor), que no hacen falta. Ata más a Vercel y complica la PWA |
| **TypeScript** (`strict`) | Tipos en todo el código | Lo fija AGENTS.md. Atrapa errores como sumar un texto a unos centavos | **JavaScript**: sin tipos, los errores del contrato con la API aparecen solo al usar la app |
| **React Router 7** | Rutas y botón «atrás» | El estándar de React. Maneja el historial del navegador, que es justo lo que usa el «atrás» del iPhone | **TanStack Router**: tipado más estricto, pero más conceptos para aprender. **wouter**: mínimo, pero sin restauración de desplazamiento |
| **Tailwind CSS 4** + `@tailwindcss/vite` | Estilos | Clases utilitarias directamente en el componente. El modo oscuro viene de serie (`dark:`). Genera solo el CSS que se usa | **CSS Modules**: cero dependencias, pero habría que construir a mano el sistema de espaciados, colores y modo oscuro. **styled-components**: genera los estilos mientras la app corre, en el celular |
| **shadcn/ui** (código copiado, no paquete) | Botones, campos, diálogos y hojas accesibles | No es una dependencia: su herramienta copia el código al repo (`components/ui/`) y es nuestro. Los diálogos usan **Radix**, que ya resuelve foco, teclado y `aria` | **MUI** o **Chakra**: paquetes grandes con un estilo propio difícil de cambiar. **Hacer los diálogos a mano**: atrapar el foco y cerrar con «atrás» o «Esc» bien hecho es difícil |
| **TanStack Query 5** | Datos del servidor: caché, recarga y estados | Resuelve RF-24 (recargar al abrir), RF-3 (recargar al volver a primer plano) y la carga incremental de RF-17 sin código propio | **`fetch` + `useEffect` a mano**: es el origen típico de errores de carreras y estados inconsistentes. **SWR**: más pequeño, pero más pobre en mutaciones e invalidación |
| **Formularios: sin librería** | Estado de cada formulario | Los formularios son pocos y pequeños. La validación difícil (montos) vive en `lib/money.ts`. Se usa estado de React (`useReducer`) | **React Hook Form + zod**: dos dependencias para unos 6 formularios simples. Se puede añadir después si crecen |
| **vite-plugin-pwa** (Workbox) | Manifiesto, service worker y aviso de versión nueva | Genera el service worker que guarda los archivos y avisa cuando hay versión nueva (modo `prompt`), justo lo que pide RF-25 | **Service worker escrito a mano**: el versionado y la limpieza de cachés son fáciles de hacer mal, y un error deja la app «pegada» en una versión vieja |
| **Modo claro/oscuro: sin librería** | Seguir el tema del sistema | Tailwind 4 aplica `dark:` según `prefers-color-scheme` y cambia en vivo. Los colores son variables CSS | **next-themes**: solo hace falta si hay un botón manual para cambiar el tema, y eso está fuera de alcance |
| **Fechas: sin librería** | «Hoy» en Bogotá y formato | `Intl.DateTimeFormat` con `timeZone: "America/Bogota"` para saber el día. Tablas propias de días y meses para el formato exacto | **date-fns / dayjs**: dependencias para algo que el navegador ya hace. Además, el formato de `Intl` en español cambia entre navegadores (puntos, comas) y la spec fija uno |
| **lucide-react** | Íconos | Es el que usa shadcn. Solo se incluyen los íconos importados | **SVG a mano**: posible, pero más trabajo sin beneficio |
| **Biome** | Lint y formato (`npm run lint`) | Una sola herramienta rápida para las dos cosas, como Ruff en el backend | **ESLint + Prettier**: unos 5 paquetes y dos configuraciones |

**Paquetes que trae shadcn/ui al copiar sus componentes:**
- `class-variance-authority`, `clsx` y `tailwind-merge`: variantes y
  combinación de clases.
- Las primitivas de Radix de los componentes que usamos: `dialog`,
  `alert-dialog`, `label` y `slot`.

Solo se copian esos componentes: `button`, `input`, `label`, `dialog`,
`alert-dialog` y `sheet`. **Sin `sonner`:** la confirmación breve es un
componente propio de unas 30 líneas.

### 2.2 Herramientas de prueba (solo desarrollo)

| Herramienta | Para qué | Alternativa descartada |
|-------------|----------|------------------------|
| **Vitest** + `@vitest/coverage-v8` | Pruebas unitarias y de componentes, con cobertura | **Jest**: necesita configuración extra para TypeScript y Vite. Vitest usa la misma configuración de Vite |
| **@testing-library/react**, `user-event`, `jest-dom` + **jsdom** | Probar componentes como los usa una persona (por texto y rol, no por clases CSS) | **happy-dom**: más rápido, pero menos completo en formularios y foco |
| **MSW** | Simular el núcleo en pruebas de componentes, interceptando la red | **Simular `fetch` con `vi.fn`**: acopla las pruebas a cómo se llama `fetch` y no prueba `api/client.ts` |
| **Playwright** + `@axe-core/playwright` | E2E en motores reales (WebKit ≈ Safari, Chromium ≈ Chrome) y accesibilidad | **Cypress**: sin WebKit, es decir, sin nada parecido al iPhone |

### 2.3 Backend: sin dependencias nuevas

| Necesidad | Cómo | Descartado |
|-----------|------|------------|
| Token de sesión | `secrets`, `hmac` y `hashlib` (biblioteca estándar) | **JWT** (`pyjwt`): otra dependencia, y no permite cerrar una sesión sin guardar algo en la base |
| Control de origen | Middleware propio de pocas líneas | `CORSMiddleware`: da permisos a otras páginas, que es lo contrario de lo que hace falta |
| Límite de intentos | Código propio (unas 60 líneas) con `threading.Lock` y la biblioteca estándar (`ipaddress`, `time.monotonic`) | **slowapi**: añade `limits`, y su modelo («N peticiones por minuto») no expresa «bloquear todo tras N **fallos** y reiniciar con un acierto» |
| Orden alfabético sin tildes | `unicodedata` (biblioteca estándar) | Extensión `unaccent` de PostgreSQL: requiere una migración y que el proveedor la permita |

### 2.4 Resumen

| Tipo | Paquetes |
|------|----------|
| En la app (llegan al celular) | `react`, `react-dom`, `react-router`, `@tanstack/react-query`, primitivas Radix (4), `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`, `workbox-window` (lo usa el plugin de PWA) |
| Solo desarrollo | `vite`, `@vitejs/plugin-react`, `typescript`, `tailwindcss`, `@tailwindcss/vite`, `vite-plugin-pwa`, `@biomejs/biome`, `vitest`, `@vitest/coverage-v8`, `@testing-library/*` (3), `jsdom`, `msw`, `@playwright/test`, `@axe-core/playwright`, `@types/react`, `@types/react-dom` |
| Backend | Ninguno nuevo |

---

## 3. Módulo de dinero en la web (`lib/money.ts`)

### 3.1 Principios
- **Los centavos son enteros** (`number` de JavaScript). Son exactos hasta
  2^53 − 1 = `9007199254740991` (`Number.MAX_SAFE_INTEGER`), que es
  justamente el límite técnico de 001/RF-1.
- **Los pesos se obtienen sin pasar por decimales.** En JavaScript,
  `a / 100` da un decimal binario, como `250.5`. Para enteros seguros,
  `Math.floor(a / 100)` sí da el resultado correcto, pero depende de un
  detalle del redondeo que no se ve en el código. Por eso se **separa
  primero el resto**: `resto = a % 100` y `pesos = (a − resto) / 100`.
  La división es exacta porque `a − resto` es múltiplo de 100: ningún
  paso produce un decimal, y la intención queda clara (principio 2).
- **El texto se convierte a centavos con operaciones de texto**: quitar
  puntos y unir los dígitos de pesos con los de centavos. No se usan
  `parseFloat` ni `Number("25,5")`.
- Para comprobar el límite, el número completo se compara con
  `BigInt` (entero de tamaño ilimitado del propio navegador, no una
  librería). Solo después se convierte a `number`.

### 3.2 Texto → centavos

```
tipo Resultado = { ok: true, cents: entero } | { ok: false, error: CódigoError }
CódigoError ∈ { vacío, signo_más, negativo_no_permitido, cero_no_permitido,
                puntos_ambiguos, cero_a_la_izquierda, demasiados_decimales,
                inválido, demasiado_grande }

función parseAmount(texto, { esSaldo }):
    s ← quitar TODOS los espacios de texto (incluidos U+00A0 y U+202F)
    si s = "":                     devolver error vacío
    si s contiene "+":             devolver error signo_más

    # Signo y «$» (RF-5)
    negativo ← falso
    si s empieza por "-$":   negativo ← verdadero; s ← s[2:]
    si no, si s empieza por "$-":  negativo ← verdadero; s ← s[2:]
    si no:
        si s empieza por "$":      s ← s[1:]
        si s empieza por "-":      negativo ← verdadero; s ← s[1:]
    si negativo y no esSaldo:      devolver error negativo_no_permitido

    # Forma del número
    ENTERO   = 0 | [1-9][0-9]* | [1-9][0-9]{0,2}(\.[0-9]{3})+
    DECIMAL  = ,[0-9]{1,2}
    si s cumple ^(ENTERO)(DECIMAL)?$:
        entero ← grupo 1 sin puntos
        frac   ← dígitos de grupo 2, rellenados a la derecha con "0" hasta 2
    si no:
        devolver el error más útil, en este orden:
          - s tiene ",[0-9]{3,}" al final                 → demasiados_decimales
          - s tiene "." y la parte entera no cumple ENTERO → puntos_ambiguos
          - la parte entera empieza por "0" y no es "0"   → cero_a_la_izquierda
          - en cualquier otro caso                        → inválido

    texto_centavos ← quitar ceros a la izquierda de (entero + frac), dejando "0" si queda vacío
    si BigInt(texto_centavos) > 9007199254740991:  devolver error demasiado_grande
    cents ← Number(texto_centavos)                  # exacto: ya sabemos que cabe
    si cents = 0 y no esSaldo:                      devolver error cero_no_permitido
    si negativo y cents ≠ 0: cents ← −cents         # «-0» en un saldo es 0
    devolver ok(cents)
```

Cada `CódigoError` tiene su mensaje en español, en un catálogo
`lib/messages.ts`. Por ejemplo, `puntos_ambiguos` dice: «No entendí el
monto. Usa punto solo para los miles (25.000) y coma para los centavos
(25.000,50).»

### 3.3 Centavos → texto

```
función formatCents(cents):                 # para mostrar (RF-6)
    signo ← "-" si cents < 0, si no ""
    a     ← |cents|
    resto ← a mod 100
    pesos ← (a − resto) / 100              # división exacta
    miles ← agrupar_de_a_tres(texto(pesos), separador ".")
    sufijo ← "" si resto = 0, si no "," + rellenar_izquierda(texto(resto), 2, "0")
    devolver signo + "$" + U+00A0 + miles + sufijo     # «-$ 5.000», «$ 1.234,50»

función formatForInput(cents):              # para precargar «corregir»
    igual que formatCents pero sin «$», sin espacio y sin signo
    (el signo de los saldos lo maneja el botón ±)
```

- `agrupar_de_a_tres` es propia, no `Intl.NumberFormat`, porque el
  formato de `Intl` para `es-CO` cambia entre motores y versiones.
- Entre «$» y el número va un **espacio que no se parte** (U+00A0): un
  monto nunca queda partido en dos líneas.

### 3.4 Campo de monto (`AmountInput`)
- Es un `<input type="text" inputmode="decimal" autocomplete="off">`.
  - `type="number"` no sirve: rechaza la coma y borra el valor si no le
    parece un número.
  - En un iPhone en español de Colombia, `inputmode="decimal"` muestra
    dígitos y «,».
- Debajo del campo se muestra la vista previa formateada («= $ 25.000»)
  o el error. El texto no se reformatea mientras se escribe, para no
  mover el cursor.
- **Campos de saldo:** se añade un botón «±» de al menos 44 × 44 px que
  alterna el signo y lo muestra («−»). El texto pegado con «-» o «$ -»
  también vale.
- **Todos los campos:** un botón «,» de al menos 44 × 44 px, a la derecha,
  porque la web no puede saber qué separador muestra el teclado. Llama a
  `addDecimalComma` (`lib/money.ts`), que solo cambia el texto; validar
  sigue siendo de `parseAmount`. Como «±», no le quita el foco al campo.

### 3.5 Tabla de casos (pruebas unitarias de `lib/money.ts`)

| # | Entrada | Campo | Resultado | Spec |
|---|---------|-------|-----------|------|
| 1 | `25000` | movimiento | `2500000` | CL-1 |
| 2 | `25.000` | movimiento | `2500000` | CL-1 |
| 3 | `$ 25.000` | movimiento | `2500000` | CL-1 |
| 4 | `25 000` | movimiento | `2500000` | CL-1 |
| 5 | `1.234,56` | movimiento | `123456` | CL-2 |
| 6 | `25,5` | movimiento | `2550` | CL-30 |
| 7 | `0,50` | movimiento | `50` | CL-43 |
| 8 | `1.000.000` | movimiento | `100000000` | RF-5 |
| 9 | `25.5` | movimiento | error `puntos_ambiguos` | CL-3 |
| 10 | `1.2345` | movimiento | error `puntos_ambiguos` | CL-3 |
| 11 | `1234.567` | movimiento | error `puntos_ambiguos` | CL-43 |
| 12 | `25,555` | movimiento | error `demasiados_decimales` | CL-4 |
| 13 | `0` | movimiento | error `cero_no_permitido` | CL-5 |
| 14 | `-5.000` | movimiento | error `negativo_no_permitido` | CL-5 |
| 15 | `abc` | movimiento | error `inválido` | CL-5 |
| 16 | `-$ 5.000` | movimiento | error `negativo_no_permitido` | CL-32 |
| 17 | `+5.000` | cualquiera | error `signo_más` | CL-31 |
| 18 | `25,` | cualquiera | error `inválido` | CL-31 |
| 19 | `05.000` | cualquiera | error `cero_a_la_izquierda` | CL-43 |
| 20 | `007` | cualquiera | error `cero_a_la_izquierda` | CL-43 |
| 21 | `,50` | cualquiera | error `inválido` | RF-5 |
| 22 | `$$5` · `5$` · `5..000` | cualquiera | error `inválido` | RF-5 |
| 23 | *(vacío)* o solo espacios | cualquiera | error `vacío` | RF-5 |
| 24 | `90.071.992.547.409,91` | movimiento | `9007199254740991` | CL-7 |
| 25 | `90.071.992.547.409,92` | movimiento | error `demasiado_grande` | CL-7 |
| 26 | `-$ 5.000` | saldo | `-500000` | CL-6 |
| 27 | `$ -5.000` | saldo | `-500000` | CL-6 |
| 28 | `5.000` + botón ± | saldo | `-500000` | CL-6 |
| 29 | `0` | saldo | `0` | RF-5 |
| 30 | `-0` | saldo | `0` | RF-5 |
| 31 | `-90.071.992.547.409,92` | saldo | error `demasiado_grande` | CL-7 |
| 32 | `25.000` + botón «,» + `50` | cualquiera | `2500050` | CL-58 |
| 33 | *(vacío)* + botón «,» + `50` | cualquiera | `50` | CL-58 |

**Formato (`formatCents`):**

| Centavos | Texto |
|----------|-------|
| `2500000` | `$ 25.000` |
| `123456` | `$ 1.234,56` |
| `123450` | `$ 1.234,50` |
| `50` | `$ 0,50` |
| `0` | `$ 0` |
| `-500000` | `-$ 5.000` |
| `9007199254740991` | `$ 90.071.992.547.409,91` |
| `9007199254740899` | `$ 90.071.992.547.408,99` |
| `-9007199254740991` | `-$ 90.071.992.547.409,91` |

Una **prueba de ida y vuelta** recorre unos 10.000 valores pseudoaleatorios
con semilla fija y valores en los bordes. Comprueba que
`parseAmount(formatCents(c)) = c` para todo `c` válido.

---

## 4. Conexión con el núcleo

### 4.1 Cliente de la API (`api/client.ts`)

```
función request(método, ruta, { cuerpo, consulta, esMutación }):
    url ← "/api/v1" + ruta + consulta          # misma dirección: el navegador añade la cookie
    cabeceras ← { "Content-Type": "application/json" }
    controlador ← AbortController con tiempo máximo de 30 s
    intentar:
        r ← fetch(url, { método, cabeceras, cuerpo JSON, signal })
    si falla por red (TypeError) o por tiempo máximo:
        si esMutación: lanzar ApiError("unknown_outcome")      # CL-9
        si no:         lanzar ApiError("network" | "timeout")
    si r.status = 401: sesión.expirar(); lanzar ApiError("unauthorized")
    si r.status = 429: lanzar ApiError("rate_limited", mensaje del núcleo)
    si r no es 2xx:
        si el cuerpo es el error estándar (plan 001 §4.4):
            lanzar ApiError("http", status, type, field, message, details)
        si esMutación y status es 502, 503 o 504:
            lanzar ApiError("unknown_outcome")   # respondió el proxy, no el núcleo
        si no: lanzar ApiError("unexpected")
    devolver cuerpo JSON (o nada si es 204)
```

- **Los tipos de `api/types.ts` se escriben a mano** a partir del contrato
  del plan 001 §4 y de la sección 5 de este plan. Si el contrato y los
  tipos se separan, las pruebas E2E contra el núcleo real lo detectan.
  *Descartado:* generar los tipos con `openapi-typescript`. Sería otra
  dependencia y otro paso de compilación; se puede adoptar si el contrato
  crece.
- **Reintentos:**
  - Las consultas (`GET`) se reintentan 1 vez si falla la red.
  - Las mutaciones **nunca** se reintentan (RF-12).
- **Doble toque:** mientras la mutación está en curso
  (`isPending`), el botón queda desactivado. Además, una referencia en el
  formulario ignora un segundo envío que llegue antes de que React vuelva
  a dibujar el botón (CL-8).
- **Texto del botón (RF-9):** en el registro, el botón dice «Guardar en
  ‹cuenta›» o «Transferir a ‹destino›». Sin cuenta elegida dice
  «Guardar». Al corregir dice «Guardar cambios»: no se crea un movimiento
  nuevo. «conectando…» reemplaza todo el texto.

### 4.2 Errores en pantalla (RF-24)

| `ApiError` | Qué ve la persona |
|------------|-------------------|
| `http` con `field` | El `message` del núcleo junto al campo correspondiente. Cada formulario tiene un mapa `campo del núcleo → campo de la pantalla` (p. ej., `from_account_id` → selector de cuenta, `date` → fecha) |
| `http` sin `field` o con un campo desconocido | El `message` del núcleo arriba del formulario |
| `unauthorized` | Aparece la capa de login; el formulario queda intacto debajo |
| `rate_limited` | El mensaje del núcleo y «Espera unos minutos antes de volver a intentarlo» |
| `unknown_outcome` (mutación; también un 502, 503 o 504 que no viene del núcleo) | «No sabemos si se guardó. Revisa tus movimientos antes de volver a intentarlo.» con un enlace a Movimientos. Al administrar cuentas o categorías dice «Revisa tus cuentas…» o «Revisa tus categorías…», con un enlace a esa pantalla. No reintenta y conserva lo escrito |
| `network` / `timeout` (consulta) | «No se pudo cargar. Revisa tu conexión.» con «Reintentar» |
| `unexpected` | «Algo salió mal en el servidor. Intenta de nuevo en un momento.» |

Las **advertencias** de una operación guardada (`warnings`, con `message`
en español y `balance_cents`) se muestran en la confirmación (RF-12).

### 4.3 Datos del servidor (TanStack Query)

| Consulta | Endpoint | Se recarga… |
|----------|----------|-------------|
| `balances` | `GET /balances` | Al abrir Inicio, Cuentas o la pantalla de una cuenta, y al volver a primer plano |
| `monthTotals` | `GET /movements?date_from=…&date_to=…&limit=1` (solo se usan los totales del mes) | Igual |
| `latestMovements` | `GET /movements?limit=10` (los últimos 10, de cualquier mes) | Al abrir Inicio, y al volver a primer plano |
| `movements(filtros)` | `GET /movements` con `limit=50` y `offset` (consulta infinita) | Al entrar a Movimientos: **empieza** desde la primera página, con los filtros conservados (RF-17, CL-48). La lista se olvida al salir de la pestaña (`gcTime: 0`), así que al volver se hace una sola petición |
| `accountMovements(id, filtros)` | Igual, con `account_id` | Filtros propios de la pantalla (CL-49) |
| `accounts` | `GET /accounts?include_archived=true` | Al abrir el registro, «corregir», Cuentas (también «nueva» y «archivadas»), la pantalla de una cuenta o Movimientos |
| `categoryUsage(kind)` | `GET /categories/usage?kind=…` (nuevo, §5.3) | Al abrir el registro |
| `categories` | `GET /categories?include_archived=true` | Al abrir Categorías, «corregir», Movimientos o la pantalla de una cuenta |
| `merchants` | `GET /merchants?limit=200` (el máximo del núcleo) | Al abrir la app o volver a primer plano (RF-11) |
| `movement(id)` / `history(id)` | `GET /movements/{id}` y `/history` | Al abrir el detalle; `movement(id)`, también al abrir «corregir». Las dos, después de corregir o anular |

**Opciones globales:**
- `staleTime: 0` y `refetchOnMount: "always"`: cada pantalla pide sus datos
  al abrirse (RF-24).
- `refetchOnWindowFocus: true`: TanStack Query lo detecta con el evento
  `visibilitychange`. Recarga las consultas **de la pantalla actual** al
  volver a primer plano (RF-3).
- `enabled: conexión = lista`: las consultas esperan a que el aviso de
  despertar responda. Así no hay seis peticiones esperando a la vez a un
  núcleo dormido, cada una con su propio tiempo máximo.

**Después de guardar:** cada mutación invalida lo que cambió. Un
movimiento nuevo invalida `balances`, `monthTotals`, `latestMovements`,
`movements*`, `categoryUsage` y `merchants`. Un cambio en una cuenta o una
categoría invalida además `accounts` o `categories`, y lo que muestra sus
nombres.

**Al cerrar sesión:** `queryClient.clear()` borra toda la caché en
memoria (RF-2).

### 4.4 «Conectando…» y despertar (RF-3)

`ConnectionProvider` tiene un estado:
`listo | conectando | fallido | sin_conexión`.

```
al arrancar la app, y en cada visibilitychange → "visible":
    despertar()

función despertar():
    si ya hay un despertar en curso: no hacer nada
    estado ← conectando
    GET /api/v1/health con tiempo máximo de 90 s
    si responde 200:         estado ← listo
    si pasan 90 s o falla:   estado ← fallido
        (banner «No se pudo conectar con el servidor» + botón «Reintentar» → despertar())

eventos online/offline del navegador:
    offline → estado ← sin_conexión (banner)
    online  → despertar()

puedeGuardar ← estado = listo
```

- Los botones «Guardar» y «Entrar» usan `puedeGuardar`. Mientras no se
  puede, muestran «conectando…» y están desactivados (RF-1, RF-3, CL-11).
- **Escribir nunca se bloquea.** El formulario sigue editable en todos
  los estados.
- `/health` no necesita sesión, así que despertar funciona también en la
  pantalla de login.
- `navigator.onLine` no es fiable en todos los celulares. Por eso, si una
  consulta falla por red, el estado también pasa a `sin_conexión` hasta
  el próximo despertar exitoso.

### 4.5 Sesión (RF-1, RF-2)

**Dónde vive:** en una cookie `HttpOnly` que pone el núcleo (§5.5). El
código de la página no puede leerla; el navegador la envía solo. La
contraseña no se guarda en el dispositivo.

| Alternativa | Por qué se descarta |
|-------------|---------------------|
| Contraseña en `localStorage` (el diseño anterior) | Un código malicioso podría leerla y usarla para siempre |
| Token de sesión en `localStorage` | Mejor que la contraseña, pero también se puede leer y copiar |
| Cookie con la web y el núcleo en direcciones distintas | Safari bloquea las cookies entre sitios distintos. Por eso Vercel reenvía `/api/` (D-8) |

**Mitigaciones del riesgo D-5:**
- **Política de seguridad de contenido (CSP)** en `vercel.json`:
  `script-src 'self'` y `connect-src 'self'`. Es como una lista de
  proveedores autorizados: el navegador no ejecuta scripts de otros
  sitios ni envía datos a otros servidores.
- Sin scripts de terceros: ni analítica ni fuentes externas.
- No se usa `dangerouslySetInnerHTML`. React escapa todo texto por defecto.

**Flujo de entrada:**

```
LoginLayer.enviar(contraseña):
    si contraseña tiene caracteres fuera de "!"…"~" (ñ, tildes, espacios):
        mostrar «La contraseña de la app solo usa letras sin tildes, números
                 y símbolos, sin espacios.»          # CL-33, sin enviar nada
        terminar
    POST /session con la contraseña
      204 → el navegador guarda la cookie; marcar hasSession; ocultar la capa
      401 → «Contraseña incorrecta.»                 # sin más detalles
      429 → mensaje del núcleo + «espera unos minutos»   # CL-34
```

**Gestor de contraseñas del iPhone:** el formulario lleva
`autocomplete="current-password"` en la contraseña y un campo `username`
oculto a la vista, con el valor fijo «finanzas», porque los gestores
esperan usuario y contraseña juntos. Ese campo no se envía al núcleo, no
recibe el foco y los lectores de pantalla lo ignoran.

**Expiración:** cualquier `401` en cualquier momento llama a
`sesión.expirar()`. Eso borra solo la marca `hasSession` y muestra la capa
de login encima de lo que haya en pantalla (CL-25, CL-50).

**Cerrar sesión (Más → Cerrar sesión):**

```
cerrar(ruta):                     # DELETE /session o DELETE /sessions
    204, o 401 en DELETE /session (ya estaba cerrada) →
        storage.clearAll() borra TODAS las claves finanzas.*
        queryClient.clear(); mostrar el login               # CL-26
    401 en DELETE /sessions →
        pedir la contraseña: esta sesión terminó, pero las demás no se
        cerraron; la pregunta sigue abierta para repetirla
    cualquier otra cosa →
        decir que no se confirmó el cierre y dejar todo igual
```

«Cerrar todas las sesiones» pregunta antes (CL-51).

**Al abrir la app** se borra `finanzas.v1.password`, que dejaban las
versiones anteriores (CL-53).

**Datos en el dispositivo (inventario completo):**

| Dónde | Contenido | Se borra al cerrar sesión |
|-------|-----------|---------------------------|
| Cookie de sesión | Token, ilegible para la página (§5.5) | Sí |
| `finanzas.v1.hasSession` | Marca sin secreto: solo decide si mostrar el login al abrir | Sí |
| `finanzas.v1.lastAccounts` | `{expense, income, yield, transfer: {from, to}}` con ids de cuentas (RF-9) | Sí |
| *(memoria, no disco)* | Caché de TanStack Query (incluye los comercios) y filtros de Movimientos | Sí (`clear()`); además desaparecen al cerrar la app |
| Caché del service worker | Solo archivos de la app (sin datos) | No hace falta |

**Últimas cuentas usadas:** `lastAccounts` se actualiza **solo** cuando
un registro **nuevo** se guarda bien. Las correcciones no la tocan
(RF-9). Si la cuenta guardada ya no está entre las activas, se propone la
primera activa de `GET /accounts` (CL-12).

### 4.6 Foco y teclado en el iPhone (RF-8, Q-1 de la spec)

Safari en iOS solo abre el teclado si el foco se pide **dentro del mismo
toque** del usuario y sobre un campo que ya existe y es visible. Por eso:
- `RegisterSheet` está **siempre montada** dentro de `AppShell`, oculta.
- El toque en «+» ejecuta, en el mismo manejador:
  1. `flushSync(() => abrir())`: React dibuja la hoja visible **ya**, sin
     esperar al siguiente ciclo.
  2. `montoRef.current.focus()`.

Si aun así Safari exige tocar el campo, la spec lo acepta y no cuenta
como toque. Se comprueba **por revisión** en el iPhone 16.

### 4.7 Al volver de segundo plano (RF-3, CL-44)

Cuando `visibilitychange` pasa a `"visible"`:
1. `despertar()`: «Guardar» vuelve a «conectando…» hasta que responda
   `/health`. Con el ping externo, el núcleo suele estar despierto y la
   respuesta tarda menos de un segundo.
2. TanStack Query recarga las consultas activas: la pantalla actual y la
   lista de comercios.
3. Si había una hoja de registro abierta, **sigue abierta y con lo
   escrito**. La fecha propuesta **no** se recalcula, porque es la del
   momento de abrir el formulario (CL-36). Se recalcula la próxima vez
   que se abra.
4. Si hay una versión nueva de la app, se muestra el aviso (sección 4.8).

### 4.8 Versiones nuevas de la PWA (RF-25)
- **vite-plugin-pwa en modo `prompt`.** Cuando el service worker detecta
  una versión nueva, `UpdateProvider` marca `hayVersiónNueva`.
- **Aviso:** se muestra el banner «Hay una versión nueva — Actualizar».
  Solo al tocarlo se llama `updateServiceWorker(true)`, que activa la
  versión y recarga.
  - Si hay un formulario con cambios sin guardar, antes se pregunta:
    «Perderás lo que escribiste. ¿Actualizar igual?».
  - La app **nunca se recarga sola** con un formulario abierto (CL-41).
- **Al abrir desde cero:** si al arrancar ya hay una versión nueva
  esperando y todavía no hay ningún formulario abierto, se activa de
  inmediato, antes de mostrar datos (CL-28, **por revisión**).
- **Caché en Vercel:** `index.html` y `sw.js` van con
  `Cache-Control: no-cache`, para que siempre se compruebe si hay versión
  nueva. Los archivos de `/assets/*`, que tienen una huella en el nombre,
  se guardan en caché por un año.
- **El service worker no intercepta `/api/`.** No hay `runtimeCaching`
  para la API y la ruta de respaldo de navegación excluye `/api/`.

### 4.9 Fechas (`lib/dates.ts`, RF-7)
- `todayBogota(now)`: usa `Intl.DateTimeFormat("en-CA", { timeZone:
  "America/Bogota" })`, que da `"AAAA-MM-DD"`. Da el día de Bogotá aunque
  el celular esté en otra zona (CL-35).
- Las fechas de los movimientos son solo calendario. «Ayer», «este mes» y
  «mes pasado» se calculan sobre `"AAAA-MM-DD"` con aritmética en UTC, sin
  horas, así que los cambios de horario no las afectan.
- `formatDay("2026-11-23", hoy)` da «hoy», «ayer» o «lun. 23 nov.» con
  tablas propias. El año se añade solo si es distinto del año de hoy.
- **Selector de fecha:** `<input type="date" max=hoy>`. Además, si se
  elige una fecha futura, `features/` la rechaza con un mensaje antes de
  enviar (sección 9, R-4). El núcleo valida de todas formas (CL-16, CL-17).
- `lib/clock.ts` exporta `now()`. Las pruebas lo fijan con
  `vi.setSystemTime`; las E2E, con `page.clock`.

### 4.10 Comercios (RF-11)
- Se cargan con `GET /merchants?limit=200`.
- Al escribir, se filtran en local los que **contienen** lo escrito. La
  comparación ignora mayúsculas, tildes y espacios sobrantes (`lib/text.ts`).
- Se muestran hasta 5 sugerencias, en el orden del núcleo (de más a menos
  usado).
- No cambia la API.

---

## 5. Cambios en el backend

Los cambios aprobados en la spec (§10), más los ajustes de configuración
que exige la publicación. Solo las sesiones cambian el esquema (§5.5).

### 5.1 Control de origen (RF-26, CL-29, CL-40)

El **origen** es la dirección de la página que envía la petición; el
navegador la escribe en la cabecera `Origin` y la página no puede
falsearla.

**Configuración:** `CORS_ORIGINS`, la lista de orígenes autorizados,
separados por comas. Conserva su nombre aunque ya no se usa CORS.
- En local: `http://localhost:5173,http://localhost:4173` (los puertos de
  `vite dev` y `vite preview`).
- En producción: solo `https://<proyecto>.vercel.app`.

Validación en `Settings`:
- Cada origen es `esquema://host[:puerto]`, sin barra final ni comodín
  `*`.
- Con `APP_ENV=production`: la lista no puede estar vacía, todos los
  orígenes deben ser `https` y ninguno puede ser `localhost`. Si no, la
  app **no arranca**.

**Regla** (`api/middleware.py`):

```
si el método es POST, PATCH o DELETE y la petición trae Origin:
    si Origin está en CORS_ORIGINS:                          pasa
    si APP_ENV=local y Origin es el del propio núcleo
       en localhost o 127.0.0.1:                             pasa   # /docs
    si no:                                                   403 forbidden
```

- Se revisa antes que la sesión y que la contraseña: un inicio de sesión
  desde un origen ajeno responde `403` y no cuenta como fallo.
- **Con APP_ENV=local, el núcleo también acepta su propio origen, para
  poder usar `/docs`. En producción no.**
- Las *previews* de Vercel tienen URLs distintas
  (`<proyecto>-git-<rama>-<cuenta>.vercel.app` y
  `<proyecto>-<hash>-<cuenta>.vercel.app`, según
  https://vercel.com/docs/deployments/generated-urls). Como no están en la
  lista, no pueden iniciar sesión ni enviar cambios (CL-40).
- **Sin CORS:** el núcleo no da permiso a ninguna otra página para leer
  sus respuestas.
- **El origen no reemplaza la sesión.** `curl` no envía `Origin` y pasa
  este control, pero necesita la cookie, o la contraseña con su límite de
  intentos.

**Contrato del `403`:** formato del plan 001 §4.4, con el tipo de error
nuevo `forbidden` y el mensaje «Esta página no tiene permiso para hacer
cambios.».

**Caché:** toda respuesta de `/api/` lleva `Cache-Control: no-store`,
porque Vercel respeta esa cabecera al reenviar
(https://vercel.com/docs/routing/rewrites).

**Pruebas** (`tests/integration/test_origin_api.py`):

| Prueba | Esperado |
|--------|----------|
| `POST`, `PATCH` y `DELETE` desde el origen permitido | Pasan |
| Desde `https://evil.example` | `403 forbidden` (CL-29); una lectura sin cookie, `401` |
| Desde `https://finanzas-git-rama-x.vercel.app`, también al iniciar sesión | `403` (CL-40) |
| `Origin: null` | `403` |
| Un cambio sin `Origin` | Pasa a la revisión de la sesión |
| El origen propio | Pasa en local y `403` en producción |
| Ninguna respuesta lleva `Access-Control-Allow-Origin` | — |
| `Cache-Control: no-store` en respuestas correctas y de error, incluido `500` | Sí |
| `Settings` en producción con `*`, `http://` o lista vacía | La app no arranca |

### 5.2 Contraseña fuerte y límite de intentos (RF-27)

**Contraseña de 16+ caracteres en producción.** Se añade un
`model_validator` en `Settings`: si `app_env == "production"` y
`len(app_password) < 16`, la app no arranca. El mensaje no muestra el
valor (ya existe `hide_input_in_errors`). En local sigue el mínimo de 12
(CL-47).

**IP del cliente** (`api/client_ip.py`):

```
función client_ip(request):
    si settings.app_env = "production":
        valores ← todas las cabeceras CF-Connecting-IP de la petición
        si hay exactamente una y es una IP válida (ipaddress.ip_address):
            devolver esa IP
        devolver "unknown"              # un solo contador para todas
    devolver request.client.host        # local y pruebas: conexión directa
```

- **Por qué esa cabecera.** Delante de Render está Cloudflare, que anota
  ahí la IP de quien se conectó
  (https://developers.cloudflare.com/fundamentals/reference/http-headers/).
- **Por qué no `X-Forwarded-For`.** Era la regla anterior (última entrada)
  y falló en producción: los 11 intentos de V-5 llegaron desde tres
  direcciones internas de Render, con 5, 5 y 1 fallos, y ningún contador
  llegó a 10. Las entradas de la izquierda las puede inventar el cliente.
- **Si la cabecera falta, viene repetida o no es una IP,** no se busca otra
  forma de identificar la conexión: todas comparten un contador (CL-55).
  Así, quien logre quitarla o dañarla no consigue intentos extra.
- **Que el cliente no pueda inventarla en Render no está documentado.** Lo
  comprueba V-5 (§6.6, R-1).

**Lógica del bloqueo** (pura, en `domain/login_throttle.py`, sin FastAPI):

```
constantes: MAX_FALLOS = 10, MAX_FALLOS_TOTAL = 30, VENTANA = 900 s (15 min),
            MAX_IPS = 10.000

contador: fallos (lista de instantes), bloqueado_hasta (instante o nada)
estado: un contador por IP y uno general, que suma los fallos de todas

bloqueada(ip, ahora):
    devolver si el contador de ip o el general están bloqueados en ahora

registrar_fallo(ip, ahora):
    si bloqueada(ip, ahora): no hacer nada            # el bloqueo no se alarga
    para (contador, máximo) en (el de ip, MAX_FALLOS), (el general, MAX_FALLOS_TOTAL):
        fallos ← fallos de los últimos VENTANA segundos + [ahora]
        si len(fallos) ≥ máximo:
            bloqueado_hasta ← ahora + VENTANA; fallos ← []

registrar_acierto(ip, ahora):
    si no bloqueada(ip, ahora): borrar el contador de ip   # el general no se reinicia

limpieza (en cada llamada): quitar las IP sin fallos recientes ni bloqueo.
Si aun así hay más de MAX_IPS, quitar las más antiguas (para que la memoria
no crezca sin límite).
```

**Integración**, solo en `POST /session` (`api/routers/sessions.py`):

```
ip ← client_ip(request); ahora ← reloj_monótono()
si throttle.bloqueada(ip, ahora):   → 429 too_many_requests   # incluso con la contraseña correcta (CL-45)
si la contraseña no coincide:        throttle.registrar_fallo(ip, ahora) → 401
si coincide:                         throttle.registrar_acierto(ip, ahora) → abrir sesión (§5.5)
```

- **Las demás rutas no miran el límite.** Una sesión abierta sigue
  funcionando durante un bloqueo (CL-54), y una cookie inválida responde
  `401` sin contar como fallo: el token es imposible de adivinar.
- **`/health`** nunca se bloquea.
- **Vercel comparte contador.** Al entrar por la web, quien se conecta a
  Cloudflare es un servidor de Vercel, así que otras personas podrían
  llenar ese contador (D-7).
- **Por qué un contador general.** Vercel llama desde más de una dirección:
  en V-9, 11 fallos se repartieron entre varios contadores y ninguno llegó
  a 10. El general los suma todos (CL-56).
  - Deja como máximo unos 2.900 intentos al día en total, vengan de donde
    vengan.
  - Una sola conexión se bloquea a los 10 fallos y los intentos rechazados
    con `429` no suman, así que ella sola no llega a 30 en una ventana.
  - Un acierto no lo reinicia, para que entrar no regale intentos a otros.
  - **Costo aceptado (D-7):** otra persona puede impedir a propósito los
    inicios de sesión nuevos. Las sesiones abiertas siguen, y reiniciar el
    servicio en Render borra los contadores.

**Llamadas directas a Render:**
- La URL de Render es pública y se puede llamar sin pasar por Vercel. No
  da ventaja: exige la misma cookie, o la contraseña con el mismo límite.
- **Falsificar la IP:** `X-Forwarded-For` se ignora. Una
  `CF-Connecting-IP` inventada debe rechazarse o no evitar el bloqueo: lo
  comprueba V-5 antes de usar datos reales.
- **No se usa la IP que informa Vercel:** quien llame directo a Render
  podría inventarla.
- **Riesgo restante:** alguien con muchas IP reales tendría 10 intentos
  por cada una, pero el contador general la detiene a los 30.
- **Sin atajos por la cookie:** va firmada con `SESSION_SECRET` (§5.5), así
  que quien robe una no puede probar contraseñas en su propio computador,
  sin pasar por este límite (R-16).

- **El estado vive en memoria** (`app.state.login_throttle`) y se protege
  con un `threading.Lock`, porque FastAPI ejecuta las dependencias
  síncronas en varios hilos.
  - Hay una sola instancia en Render, así que no hace falta una base
    compartida.
  - Si Render reinicia el núcleo, los contadores vuelven a cero. Se
    acepta: es una capa extra, y la defensa principal es la contraseña
    (§6.1).
- **El reloj se inyecta.** `domain/login_throttle.py` recibe `ahora` como
  parámetro y la dependencia usa `time.monotonic`, así que las pruebas
  avanzan el tiempo sin esperar.

**Contrato de la respuesta `429`:**

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 900
Content-Type: application/json

{
  "error": {
    "type": "too_many_requests",
    "field": null,
    "message": "Demasiados intentos fallidos. Espera unos minutos antes de volver a intentarlo.",
    "details": []
  }
}
```

- `too_many_requests` es un **tipo de error nuevo** dentro del formato
  del plan 001 §4.4.
- El mensaje va en `domain/messages.py` con el código
  `too_many_requests` (RNF-7).
- `Retry-After` dice los segundos que **faltan** del bloqueo, redondeados
  hacia arriba.

**Pruebas:**
- **Unitarias** (`tests/unit/test_login_throttle.py`):
  - 9 fallos no bloquean y el 10.º sí;
  - un acierto reinicia el conteo;
  - un acierto **durante** un bloqueo no lo levanta (CL-45);
  - los fallos dentro de un bloqueo no lo alargan;
  - el bloqueo se levanta a los 900 s;
  - los fallos más viejos que la ventana no cuentan;
  - la limpieza respeta `MAX_IPS`;
  - 29 fallos repartidos entre varias IP no bloquean y el 30.º bloquea a
    todas, también a una sin fallos;
  - un acierto no reinicia el contador general;
  - los rechazos durante un bloqueo por IP no suman al general.
- **Integración** (`tests/integration/test_login_throttle_api.py`):
  - CL-34: 10 inicios de sesión fallidos y el 11.º responde `429` con el
    formato, el mensaje y `Retry-After`;
  - CL-45: durante el bloqueo, la contraseña correcta también responde
    `429`;
  - CL-54: durante el bloqueo, una sesión abierta sigue funcionando;
  - una cookie inválida o ausente en otras rutas no cuenta como fallo;
  - `/health` sigue respondiendo `200` durante el bloqueo;
  - con `APP_ENV=production`, el conteo sigue a `CF-Connecting-IP`, y otra
    IP tiene su propio contador;
  - CL-46: cambiar `X-Forwarded-For` no escapa del bloqueo;
  - CL-55: sin la cabecera, repetida o inválida, todas las peticiones
    suman en el mismo contador, aunque cambie `X-Forwarded-For`;
  - CL-56: 30 fallos repartidos entre conexiones bloquean a cualquiera,
    incluso con la contraseña correcta, y una sesión abierta sigue
    funcionando;
  - en local se usa la IP de la conexión y se ignoran las dos cabeceras.
- **Configuración** (`tests/unit/test_config.py`), CL-47: en producción,
  15 caracteres no arranca y 16 sí. En local, 12 caracteres arranca.
- **Exento de la prueba de aislamiento** (RNF-10): este cambio no lee ni
  escribe datos de usuarios.

### 5.3 Orden de categorías por uso (RF-28)

**Contrato:**

```http
GET /api/v1/categories/usage?kind=expense
Cookie: <sesión, §5.5>
```

```json
{
  "items": [
    { "id": "6f1c…", "name": "Alimentación", "kind": "expense", "uses_last_90_days": 23 },
    { "id": "a2b4…", "name": "Transporte",   "kind": "expense", "uses_last_90_days": 23 },
    { "id": "c9d0…", "name": "Domicilios",   "kind": "expense", "uses_last_90_days": 7 },
    { "id": "e1f2…", "name": "Educación",    "kind": "expense", "uses_last_90_days": 0 },
    { "id": "b3c4…", "name": "entretenimiento", "kind": "expense", "uses_last_90_days": 0 }
  ]
}
```

- **`kind`** es opcional: `expense` o `income`. Sin él, devuelve ambas
  clases, cada una con su orden. Otro valor responde `422`.
- **Solo categorías activas** (`archived_at IS NULL`) del usuario
  autenticado.
- **Respuestas:** `200`, `401`, `422`. Una lista vacía es `200` con
  `items: []`.
- **Ruta:** `/categories/usage` no choca con `/categories/{id}`, porque
  esa ruta solo existe con `PATCH`, `DELETE` y `POST …/archive`. Aun así,
  el router la registra **antes** que las rutas con `{id}`.

**Cálculo** (en `services/categories.py → category_usage(session,
owner_id, clock, kind)`):

```sql
SELECT c.id, c.name, c.kind, COUNT(m.id) AS uses
FROM categories c
LEFT JOIN movements m
       ON m.category_id = c.id
      AND m.owner_id   = :owner_id          -- solo movimientos del usuario
      AND m.voided_at IS NULL               -- solo vigentes
      AND m.date BETWEEN :desde AND :hoy    -- desde = hoy − 89 días (90 días contando hoy)
WHERE c.owner_id = :owner_id
  AND c.archived_at IS NULL
  AND (:kind IS NULL OR c.kind = :kind)
GROUP BY c.id, c.name, c.kind
```

- **`hoy`** sale del `Clock` inyectado, en Bogotá (plan 001 §5.5).
- **El orden se aplica en Python**, porque son pocas filas. Se usa la
  función pura `domain/text.py → alpha_key`:
  `clave = (−uses, alpha_key(name), str(id))`.
  - `alpha_key`: `casefold` + descomposición NFD + quitar los acentos
    (U+0301, U+0300, U+0308…) **excepto la virgulilla de la ñ**, que se
    ordena después de la n como en el alfabeto español.
  - Ejemplo: «Educación» = «educacion» < «Entretenimiento» <
    «Ñapa» > «Nómina».
  - El `id` deja el orden siempre igual aunque dos nombres coincidan
    salvo por las tildes.
- **Índice:** el índice `ix_movements_category (owner_id, category_id)`
  ya existe, así que no hace falta una migración.

**Pruebas** (`tests/integration/test_category_usage_api.py` y `unit/test_text.py`):
- orden por uso descendente;
- empates y categorías sin uso, en orden alfabético sin distinguir tildes
  ni mayúsculas;
- borde de la ventana: un movimiento de hace 89 días cuenta y uno de hace
  90 no;
- los anulados no cuentan;
- las archivadas no aparecen;
- filtro `kind` y `422` con un `kind` inválido;
- `401` sin sesión;
- **aislamiento** (RNF-10), añadido a la lista parametrizada de
  `test_isolation.py`: los movimientos del usuario B no suman en los
  conteos de A, y las categorías de B no aparecen.

### 5.4 Configuración y despliegue

| Cambio | Dónde | Por qué |
|--------|-------|---------|
| `CORS_ORIGINS` | `config.py`, `.env.example` | §5.1 |
| Validador de 16+ caracteres en producción | `config.py` | §5.2 |
| `SESSION_SECRET` (obligatoria en producción, de 32 caracteres o más; opcional en local) | `config.py`, `.env.example` | §5.5 |
| `MIGRATION_DATABASE_URL` (opcional; si falta, se usa `DATABASE_URL`) | `config.py`, `alembic/env.py` | Neon recomienda conexión **directa** para migraciones y **con pooler** para la app (https://neon.com/docs/connect/connection-pooling) |
| En producción, el engine usa `NullPool` | `db/base.py` (`make_engine(url, pooled=…)`) | La app no guarda conexiones abiertas; el pooler de Neon ya las reparte. Así no depende de si una conexión ociosa impide que Neon se apague, algo que su documentación no aclara (R-2) |
| `CMD` con `--port ${PORT:-8000}` | `Dockerfile` | Render indica el puerto con la variable `PORT`. Se mantiene 8000 por defecto en local |

**Compatibilidad con el pooler de Neon:**
- La documentación del pooler dice que no funcionan las sentencias
  `SET`, `LISTEN` y `NOTIFY` ni los bloqueos *advisory* **de sesión**.
- El núcleo no usa `SET` ni `LISTEN`.
- Su único bloqueo *advisory* es `pg_advisory_xact_lock`, en
  `services/bootstrap.py`, que es **de transacción**, así que sí es
  compatible.
- `SELECT … FOR UPDATE` también funciona en modo transacción.

### 5.5 Sesiones (RF-1, RF-2, RNF-5)

**Token** (`domain/session_token.py`, sin FastAPI ni base de datos):

```
clave  ← HMAC-SHA256(clave = SESSION_SECRET, mensaje = APP_PASSWORD)
azar   ← base64url(32 bytes de secrets.token_bytes)
firma  ← base64url(HMAC-SHA256(clave = clave, mensaje = azar))
token  ← azar + "." + firma
huella ← SHA-256(token)                      # lo único que va a la base
```

- Una cookie inventada se rechaza por la firma, sin consultar la base.
- Cambiar `APP_PASSWORD` o `SESSION_SECRET` cambia la clave: invalida todas
  las sesiones.
- **Por qué una clave aparte (R-16).** Si la firma dependiera solo de la
  contraseña, quien robara una cookie podría probar contraseñas en su
  computador hasta que una diera la misma firma. Sin `SESSION_SECRET`, que
  es al azar y vive solo en Render, no puede comprobar ninguna.
- **En producción** es obligatoria y de al menos 32 caracteres. Si falta, el
  núcleo no arranca y el error dice «Falta SESSION_SECRET» (CL-57).
- **En local** es opcional: sin ella se usa una clave vacía. Allí no hay
  datos reales ni acceso desde internet.

**Tabla `sessions`** (migración 0005; solo agrega una tabla):

| Columna | Tipo | Reglas |
|---------|------|--------|
| `id` | `UUID` | PK |
| `owner_id` | `UUID` | FK a `users.id`, no nulo, con índice |
| `token_hash` | `VARCHAR(64)` | SHA-256 en hexadecimal, único |
| `created_at` | `TIMESTAMPTZ` | No nulo |
| `expires_at` | `TIMESTAMPTZ` | `created_at` + 30 días; no se renueva |

Al iniciar sesión se borran las sesiones vencidas del dueño. Toda consulta
y todo borrado filtran por `owner_id`.

**Cookie:**

| | Producción | `APP_ENV=local` |
|--|-----------|-----------------|
| Nombre | `__Host-finanzas_session` | `finanzas_session` |
| Atributos | `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, `Max-Age=2592000` | Los mismos, sin `Secure` |

- `__Host-` obliga al navegador a exigir `Secure` y `Path=/`, y a no
  compartirla con otros dominios.
- En local no lleva `Secure` porque Safari la ha rechazado en
  `http://localhost` (https://bugs.webkit.org/show_bug.cgi?id=232088).
  Las pruebas del backend comprueban la versión de producción.
- La sesión sirve para los puertos 5173 y 4173, porque las cookies no
  distinguen puertos. La contraseña vieja sí se borra en cada uno al
  abrirlo.

**Endpoints** (los tres responden `204` sin cuerpo):

| Endpoint | Qué hace | Errores |
|----------|----------|---------|
| `POST /api/v1/session` | Recibe `{"password": "…"}` y pone la cookie | `401`, `403`, `422`, `429` |
| `DELETE /api/v1/session` | Cierra esta sesión y borra la cookie | `401`, `403` |
| `DELETE /api/v1/sessions` | Cierra todas las del dueño y borra la cookie | `401`, `403` |

**Protección de las rutas:** la dependencia global `require_session`
reemplaza a `require_password`. Busca la cookie, comprueba la firma y
después la sesión vigente del dueño. Si falta, venció o se cerró, responde
`401 unauthorized`. Se elimina `Authorization: Bearer`: si quedara,
permitiría probar contraseñas sin pasar por el límite.

**Pruebas:**
- **Unitarias** (`tests/unit/test_session_token.py`): un token propio es
  auténtico; uno alterado, inventado o firmado con otra contraseña u otro
  `SESSION_SECRET`, no. La contraseña sola no reproduce la firma.
- **Configuración** (`tests/unit/test_config.py`), CL-57: en producción, sin
  `SESSION_SECRET`, vacía o con 31 caracteres no arranca, el error la nombra
  y no muestra su valor; con 32 sí. En local es opcional.
- **Integración** (`tests/integration/test_sessions_api.py`):
  - atributos exactos de la cookie en local y en producción;
  - la base guarda la huella y no el token;
  - CL-50: vale hasta los 30 días, aunque se use, y después responde `401`;
  - CL-51 y CL-52: cerrar todas y reutilizar una cookie cerrada;
  - una cookie inventada no consulta la base;
  - cambiar la contraseña o `SESSION_SECRET` invalida las sesiones;
  - ni el token ni la contraseña aparecen en los registros;
  - **aislamiento** (RNF-10): cerrar mis sesiones no toca las de otro
    usuario, y la cookie de otro usuario no me sirve.

---

## 6. Publicación paso a paso (todo con costo $0)

La guía para la persona vive en `docs/deploy.md` (RF-26). Esta sección es
su contenido. **Orden:** Neon → Render → Vercel → ajustar el origen
→ verificar → ping → iPhone. Las copias de seguridad (§6.10) se prueban
antes de guardar datos reales.

### 6.1 Antes de empezar
1. **Elegir la contraseña de producción** (≥ 16 caracteres, ASCII, sin
   espacios). Hay dos opciones:
   - **Al azar:** `uv run python -c "import secrets;
     print(secrets.token_urlsafe(24))"`. Da unos 32 caracteres, que se
     guardan en un gestor de contraseñas.
   - **Una frase para recordar:** al menos 5 palabras sin relación entre sí,
     unidas con guiones y no usadas en otro sitio.
   - El núcleo solo comprueba el largo y los caracteres; que la frase sea
     buena depende de la persona.
   - **No se escribe en ningún archivo del repo ni en el chat.**
2. **Confirmar que el `main` está en verde en CI.** Render y Vercel
   publican desde `main` (ver §10, propuesta 1).

### 6.2 Neon (base de datos)
1. Crear cuenta en neon.com con el plan **Free**.
   - Límites: 100 CU-hours al mes por proyecto (≈ 400 h con 0,25 CU),
     1 GB de almacenamiento y apagado a los 5 min sin actividad, sin
     opción de cambiarlo.
   - Fuente: https://neon.com/docs/introduction/plans (consultada el
     2026-11-26).
2. Crear el proyecto `finanzas`:
   - **región AWS US East (N. Virginia)**, la más cercana a Colombia y a
     Render Virginia;
   - **PostgreSQL 16**, igual que en local y en CI.
3. Fijar el tamaño de cómputo en **0,25 CU fijo** (sin crecer
   automáticamente hasta 2 CU), para gastar lo mínimo.
4. Copiar dos cadenas de conexión desde «Connect»:
   - **con pooler** (el host termina en `-pooler`) → será `DATABASE_URL`;
   - **directa** → será `MIGRATION_DATABASE_URL`.
   - En ambas: cambiar `postgresql://` por `postgresql+psycopg://` y
     conservar `?sslmode=require`.
5. **No** cargar datos a mano. El esquema lo crean las migraciones
   (paso 6.3) y el usuario inicial lo crea el núcleo al arrancar.

### 6.3 Render (núcleo)
1. Crear cuenta en render.com y un *workspace* **solo para este proyecto**.
   Las 750 horas gratis al mes son **por workspace**, y un servicio
   encendido todo el mes usa ≤ 744 (https://render.com/docs/free).
2. **New → Web Service** desde el repositorio de GitHub:

   | Campo | Valor |
   |-------|-------|
   | Root Directory | `backend` |
   | Runtime | **Docker** (usa `backend/Dockerfile`) |
   | Region | Virginia (US East) |
   | Instance Type | **Free** |
   | Health Check Path | `/api/v1/health` |
   | Auto-Deploy | Sí, desde `main` |

3. **Variables de entorno** (panel «Environment»; nunca en git):

   | Variable | Valor |
   |----------|-------|
   | `APP_ENV` | `production` |
   | `APP_PASSWORD` | La del paso 6.1 (≥ 16) |
   | `SESSION_SECRET` | Una clave al azar generada para esto: `secrets.token_urlsafe(32)`. No se guarda en otro sitio |
   | `DATABASE_URL` | Neon con pooler (`postgresql+psycopg://…-pooler…?sslmode=require`) |
   | `MIGRATION_DATABASE_URL` | Neon directa |
   | `CORS_ORIGINS` | De momento, `https://pendiente.invalid`. Se cambia en 6.5 |

4. **Desplegar.**
   - Al arrancar, el `CMD` ejecuta `alembic upgrade head` con la conexión
     directa y luego levanta el servidor. Así las migraciones corren en
     producción, nunca a mano (RF-26).
   - Si una migración falla, el servicio no arranca y Render mantiene la
     versión anterior.
5. Anotar la URL: `https://<servicio>.onrender.com`.

### 6.4 Vercel (web)
1. Crear cuenta en vercel.com con el plan **Hobby**. Es gratis y solo
   para uso personal o no comercial, como esta app (términos, §4 «Hobby
   Plan»: https://vercel.com/legal/terms).
2. **Add New → Project** desde el mismo repositorio:

   | Campo | Valor |
   |-------|-------|
   | Root Directory | `frontend` |
   | Framework Preset | Vite |
   | Build Command | `npm run build` |
   | Output Directory | `dist` |
   | Node.js Version | 24.x |

3. **Sin variables de entorno.** La web llama a su propia dirección, así
   que `VITE_API_URL` desaparece.
4. **`vercel.json`** (en el repo) define, en este orden:
   - el reenvío de `/api/*` a `https://<servicio>.onrender.com/api/*`. Va
     **antes** de la regla de la SPA. La URL no es secreta (§5.2);
   - la reescritura de toda otra ruta a `/index.html`, para que funcionen
     las rutas de la SPA (*single-page application*);
   - `Cache-Control: no-cache` para `index.html`, `sw.js` y el manifiesto;
   - la cabecera CSP con `connect-src 'self'` (§4.5).
   - El reenvío espera hasta 120 s (https://vercel.com/docs/limits), más
     que los 90 s de «conectando…» (§4.4).
5. Anotar el dominio de producción en «Settings → Domains». Suele ser
   `https://<proyecto>.vercel.app`.

### 6.5 Ajustar el origen autorizado
En Render, poner `CORS_ORIGINS = https://<proyecto>.vercel.app`, el
dominio **exacto** del paso 6.4.5, sin barra final. Al guardar, Render
reinicia el servicio.

### 6.6 Verificación (obligatoria antes de usar datos reales)

| # | Comprobación | Cómo | Esperado |
|---|--------------|------|----------|
| V-1 | Núcleo vivo | `curl https://<servicio>.onrender.com/api/v1/health` | `{"status":"ok"}` |
| V-2 | Documentación apagada | Abrir `/docs` y `/openapi.json` | `404` |
| V-3 | Sesión obligatoria | `curl …/api/v1/balances` sin cookie | `401` |
| V-4 | Origen | `curl -i -X POST https://<servicio>.onrender.com/api/v1/session -H "Origin: https://evil.example" -H "Content-Type: application/json" -d '{"password":"inventada"}'` | `403` |
| V-5 | **IP del cliente (R-1)** | Desde el computador y **directo a Render**, enviar 11 `POST /api/v1/session` con contraseña **incorrecta**, cada uno con un `X-Forwarded-For` inventado distinto (`-H "X-Forwarded-For: 10.0.0.<n>"`). Después, uno más con una `CF-Connecting-IP` inventada (`-H "CF-Connecting-IP: 203.0.113.9"`) | El 11.º responde `429` aunque la cabecera inventada cambie. El último se rechaza (`403` de Cloudflare) o responde `429`. Si responde `401`, inventar la cabecera evita el bloqueo y V-5 no cumple |
| V-6 | **No bloquea a todos (R-1)** | Con una sesión ya abierta en un navegador, y mientras dura el bloqueo de V-5, entrar desde el iPhone por la URL de Vercel | El iPhone entra bien y la sesión ya abierta sigue funcionando. Eso prueba que el contador no es uno compartido por todos |
| V-7 | HTTPS | Abrir la URL de Vercel con `http://` | Redirige a `https://` |
| V-8 | Cookie y caché por Vercel | En el navegador, al entrar por la URL de Vercel, mirar la respuesta de `POST /api/v1/session` y dos lecturas seguidas de `/api/v1/balances` | La cookie llega como `__Host-finanzas_session` con `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/` y `Max-Age=2592000`. Las lecturas llevan `Cache-Control: no-store` y `x-vercel-cache` nunca es `HIT` |
| V-9 | **Límite a través de Vercel** | Después de V-6, con los contadores en cero (15 min después de V-5 o tras reiniciar), desde el computador: enviar 31 `POST /api/v1/session` con contraseña **incorrecta** por la URL de Vercel y después directo a Render hasta el primer `429` | Se cuentan solo los `401`, por Vercel y directos: los `429` no suman (§5.2). Con 30, cualquier conexión recibe `429`, también la directa, que lleva menos de 10 fallos propios. Eso prueba que actúa el contador general |

- **Si V-5 o V-6 fallan:** no se usa la app con datos reales. Se abre una
  propuesta de cambio a la spec (RF-27) con lo observado.
- **Si V-9 no bloquea:** no se improvisa un arreglo. Se propone un cambio a
  la spec, y hasta decidirlo no se guardan datos reales.
- La primera V-9 (2026-12-29, 11 intentos) no se bloqueó. De ahí salió el
  contador general.
- Para V-5 y V-9 se usan contraseñas incorrectas inventadas; la real no se
  escribe en la terminal. Al terminar, esperar 15 min o hacer «Manual
  Deploy → Restart» en Render, que reinicia los contadores.

### 6.7 Ping externo (RF-3)
1. Crear cuenta gratis en cron-job.org.
2. Crear una tarea:
   - URL: `https://<servicio>.onrender.com/api/v1/health`;
   - método `GET`, cada **10 minutos**, sin cabeceras ni contraseña;
   - avisar por correo si falla.
3. **Por qué no gasta Neon:** `/health` responde `{"status":"ok"}` sin
   abrir ninguna conexión a la base (código actual de
   `api/routers/health.py`). Una prueba de integración lo vigila
   (§7.4).
4. **Por qué alcanza Render:** Render apaga un servicio gratis después de
   15 min sin tráfico entrante (https://render.com/docs/free). Un ping
   cada 10 min lo mantiene encendido, y 31 días × 24 h = 744 h ≤ 750 h.
   El workspace no debe tener otro servicio.

### 6.8 Instalar en el iPhone 16
1. Abrir la URL de Vercel en **Safari**, tocar Compartir y luego «Agregar
   a inicio».
2. Abrir la app desde el ícono. Se ve a pantalla completa.
3. Entrar con la contraseña (dura 30 días). La app instalada tiene su propio
   almacenamiento, distinto del de Safari, así que hay que entrar dentro
   de ella.
4. Crear las cuentas reales y registrar el primer gasto real (criterio
   de finalización 4).

### 6.9 Costos

| Servicio | Plan | Costo |
|----------|------|-------|
| Neon | Free | $0 |
| Render | Free (un servicio) | $0 |
| Vercel | Hobby | $0 |
| cron-job.org | Gratis | $0 |
| Dominio propio | No se usa | $0 |
| Copias de seguridad | `pg_dump` y `gpg` en el computador; segunda copia en el espacio gratis de Google Drive o iCloud | $0 |

### 6.10 Copias de seguridad (RNF-12)

**Por qué:** el plan gratis de Neon solo permite volver atrás 6 horas y
guardar una foto manual (https://neon.com/docs/introduction/plans). No
alcanza si un error se nota al día siguiente o se pierde la cuenta.

**Dos comandos**, en `backend/scripts/backup.py`, desde `backend/`:

| Comando | Qué hace |
|---------|----------|
| `uv run python scripts/backup.py create` | Copia la base publicada en un archivo cifrado |
| `uv run python scripts/backup.py check <archivo>` | Restaura esa copia en `finanzas_restore`, una base local aparte, y muestra un resumen |

**`create`:**
- Pide la cadena **directa** de Neon sin mostrarla al pegarla. Con pooler
  `pg_dump` falla (https://neon.com/docs/manage/backup-pg-dump), así que
  la rechaza.
- No la guarda ni la pone en los argumentos de ningún programa, porque
  otros programas del computador pueden verlos. Pasa a `pg_dump` por
  variables de entorno, y se borra de los mensajes de error.
- `pg_dump` envía los datos directamente a `gpg`, que los cifra con AES-256
  y una clave propia. Nunca queda una copia legible en el disco.
- No copia las filas de `sessions`: restaurar no debe revivir una sesión
  cerrada.
- **Dónde:** `~/Respaldos/finanzas/`, con permisos solo para el dueño. Se
  niega a guardar dentro del repositorio.
- **Nombre:** `finanzas-AAAA-MM-DD-HHMMSS.dump.gpg`, con la hora de Bogotá.
  Si el archivo ya existe, se detiene: **nunca sobrescribe ni borra** una
  copia anterior.
- Mientras trabaja, el archivo termina en `.partial`. Solo recibe su nombre
  final si todo salió bien.

**`check`:**
- Solo restaura en `finanzas_restore`, en `localhost`. Si esa base ya
  existe, se detiene. Nunca toca `finanzas`.
- Muestra la versión de las migraciones, cuántas cuentas y movimientos hay
  y el saldo total, calculado con el código del núcleo. La persona lo
  compara con la app.
- Al terminar, borra `finanzas_restore`, que creó él mismo.

**Herramientas:** `pg_dump` y `pg_restore` 16 salen de la imagen
`postgres:16`, la misma de local y de CI. Un `pg_dump` más nuevo puede
generar copias que PostgreSQL 16 no restaura bien. `gpg` ya viene con el
sistema. Sin dependencias nuevas.

**Cuándo:** una vez por semana y antes de fusionar un cambio con
migración.

**Segunda copia:** el archivo cifrado se sube a mano a Google Drive o
iCloud, por si el computador se daña o se pierde. La clave se guarda en un
gestor de contraseñas accesible también desde el celular, aparte de la
contraseña de la app. Sin ella la copia no se puede abrir.

**Recuperar la app** (en `docs/deploy.md`): proyecto nuevo en Neon,
restaurar la copia con la cadena directa y cambiar `DATABASE_URL` y
`MIGRATION_DATABASE_URL` en Render.

**Descartado:**
- **Copia automática en GitHub Actions:** habría que guardar la cadena de
  conexión en GitHub, y el repositorio es público.
- **Solo la foto manual de Neon:** es una sola y vive en la misma cuenta
  que se podría perder.

---

## 7. Estrategia de tests

### 7.1 Niveles

| Nivel | Herramienta | Qué prueba | Corre en CI |
|-------|-------------|------------|-------------|
| Unitarias web | Vitest | `lib/`: dinero (§3.5), fechas, texto, almacenamiento | Sí |
| Componentes | Vitest + Testing Library + MSW | Pantallas y piezas con el núcleo simulado: estados, errores, desactivación de botones, capas, filtros | Sí |
| E2E | Playwright (WebKit y Chromium, perfiles móviles) | Flujos completos contra el núcleo y PostgreSQL **reales**, con datos sintéticos | Sí |
| Accesibilidad | `@axe-core/playwright` | Etiquetas, roles y contraste en ambos temas | Sí (dentro de E2E) |
| Backend | pytest (como en la 001) | §5: origen, límite de intentos, uso de categorías, configuración, sesiones | Sí |
| Revisión | Lista en `docs/review-002.md` | Viñetas **[revisión]** de la spec, en el iPhone 16 | No |

### 7.2 Pruebas de componentes (ejemplos clave)
- **CL-8:** dos `click` seguidos en «Guardar» generan **un** `POST` (MSW
  cuenta las peticiones).
- **CL-9:** MSW corta la red en el `POST` y aparece «No sabemos si se
  guardó»; hay 0 reintentos y lo escrito sigue ahí.
- **CL-11, CL-42:** MSW retrasa `/health`. Mientras tanto, «Guardar» y
  «Entrar» muestran «conectando…» y el campo de monto acepta texto. Con
  temporizadores falsos y 90 s sin respuesta, aparece «No se pudo
  conectar…» con «Reintentar».
- **CL-25:** un `401` en medio del registro muestra la capa de login y,
  al volver a entrar, el monto sigue escrito.
- **CL-26:** cerrar sesión deja `localStorage` sin claves `finanzas.*`. Si
  el núcleo no confirma el cierre, la app lo dice y la sesión sigue.
- **CL-53:** al abrir, `finanzas.v1.password` se borra.
- **CL-33:** una contraseña con «ñ» muestra el mensaje y MSW no recibe
  ninguna petición.
- **CL-35, CL-36:** con el reloj fijo a las `2026-11-27T03:30Z` (22:30 en
  Bogotá del 26), la fecha propuesta es el 26. Si se abre a las 23:59 y
  se guarda a las 00:01, se envía la fecha del día en que se abrió.
- **CL-41:** con una versión nueva y un formulario abierto, aparece el
  banner y la app no se recarga.
- **CL-44:** un `visibilitychange` simulado vuelve a llamar a `/health`,
  a la pantalla actual y a `/merchants`.
- **CL-48, CL-49:** al volver a Movimientos se ven los mismos filtros y
  se pide `offset=0`; filtrar en una cuenta no cambia los filtros de la
  pestaña.
- **Barra con 5 pestañas** (§1.4): cada una mide ≥ 44 px a 360 px y el
  «+» queda centrado.
- **RF-16:** el diálogo de ajuste **no** calcula nada: envía el saldo real
  y muestra lo que responde el núcleo (`201` con el ajuste, o `200`
  «ya cuadra», CL-22).
- **RF-19:** «corregir» siempre envía el `PATCH`; no compara nada en la
  web.

### 7.3 E2E con conteo de toques (RNF-1)

**Entorno:**
- La base es `finanzas_e2e`, en el mismo PostgreSQL de Docker o de CI.
  Antes de cada corrida se ejecutan `alembic downgrade base` y
  `upgrade head`.
- `playwright.config.ts → webServer` arranca dos servidores:
  - el núcleo, con `APP_ENV=local` y
    `CORS_ORIGINS=http://localhost:4173`;
  - la web compilada, con `vite preview` en el puerto 4173. Se usa la
    compilación real, con service worker incluido.
- **Reenvío local:** Vite reenvía `/api` a `http://localhost:8000`, en
  `dev` y en `preview`, como hará Vercel. Las E2E cambian ese destino con
  la variable `API_PROXY_TARGET`, porque su núcleo usa otro puerto.
  `frontend/.env.local` deja de hacer falta.
- `globalSetup` crea por la API las cuentas sintéticas «Banco Demo»,
  «Bolsillo Demo» y «Billetera Demo». Nunca usa nombres ni montos reales.

**Proyectos (dispositivos):**
- `iphone`: WebKit, perfil iPhone, 393 × 852 y táctil. Es el motor más
  parecido a Safari del iPhone 16.
- `android`: Chromium, perfil Pixel.
- `narrow`: 360 × 740, para las pruebas de ancho (RNF-2).

**Contador de toques:**

```ts
// tests/e2e/support/taps.ts (pseudocódigo)
export function tapCounter(page) {
  let taps = 0;
  return {
    async tap(locator) { taps++; await locator.tap(); },   // cuenta
    async type(text)  { await page.keyboard.type(text); },  // escribir no cuenta
    get count() { return taps; },
  };
}
```

**Prueba RNF-1** (`tests/e2e/quick-register.spec.ts`):
1. Abrir `/` con sesión iniciada y el núcleo listo, y leer por la API el
   saldo de «Banco Demo».
2. `tap(«+»)`, `type("25000")`, `tap(«Alimentación»)` y
   `tap(«Guardar en Banco Demo»)`.
3. Comprobar que `count ≤ 3`, que aparece la confirmación y que se volvió
   a `/`.
4. Comprobar por la API que hay un solo movimiento nuevo, con el monto, la
   categoría y la fecha de hoy.
5. Comprobar por la API que el saldo de «Banco Demo» bajó exactamente
   `2500000` centavos.

Las pantallas de Movimientos y Cuentas se construyen después (fase 4). Que
muestren ese registro se comprueba en `flows.spec.ts` (T50).

**Regla anti-trampa:** una prueba de `tests/traceability.test.ts`
comprueba que `quick-register.spec.ts` no llama directamente a
`.click()`, `.tap()`, `.fill()` ni `.check()`. Solo puede usar el
contador, así ningún toque se escapa del conteo.

**Otras E2E:**
- tras un registro rápido, Movimientos muestra «$ 25.000 · Alimentación ·
  hoy» y Cuentas muestra el saldo nuevo;
- registrar ingreso, transferencia y rendimiento;
- corregir y anular con historial;
- ajustar «ya cuadra» y con diferencia;
- crear, archivar y borrar cuentas y categorías;
- filtros y carga incremental con 120 movimientos sintéticos;
- **sesión** (`session.spec.ts`), en los tres celulares:
  - tras entrar, ni la contraseña ni el token están en `localStorage` ni al
    alcance del código de la página;
  - recargar no vuelve a pedir la contraseña;
  - la cookie copiada antes de cerrar sesión ya no sirve (CL-52);
  - con dos dispositivos, «Cerrar todas» saca a los dos (CL-51);
  - si la sesión desaparece con un formulario abierto, se conserva lo
    escrito (CL-25);
  - `finanzas.v1.password` se borra al abrir (CL-53).
  - El vencimiento y el bloqueo se prueban en el backend, donde se puede
    adelantar el reloj. En el robot, un bloqueo impediría entrar a las
    pruebas siguientes;
- CL-15 (advertencia de saldo negativo), CL-17 (fecha anterior al inicio,
  error junto a la fecha), CL-23 y CL-24 (rechazos del núcleo).

### 7.4 Accesibilidad y diseño en ambos temas (RNF-2, RNF-9)
- **Contraste y etiquetas:** por cada pantalla y en los dos temas
  (`page.emulateMedia({ colorScheme: "light" | "dark" })`), axe se
  ejecuta con las reglas WCAG 2 AA, incluida `color-contrast`. Debe dar
  **0 violaciones**.
- **Zonas táctiles:** en cada pantalla, todo botón, enlace y campo mide
  al menos 44 × 44 px (`boundingBox`).
- **Sin desplazamiento horizontal:** a 360 px,
  `scrollWidth ≤ clientWidth` en cada pantalla.
- **Textos largos y montos grandes (CL-39):** una cuenta de 60 caracteres,
  un comercio de 80 y un monto de `$ 90.071.992.547.409,91`. Los textos
  se cortan con «…» (comprobado con `scrollWidth > clientWidth` del
  elemento y estilo `text-overflow: ellipsis`) y el monto se ve entero
  sin desbordar.
- **No solo color (RNF-9):** los gastos llevan signo «−» en el texto.
- **`/health` no toca la base** (backend,
  `tests/integration/test_health_api.py`): con el engine de la app
  sustituido por uno que falla al conectar, `/health` sigue respondiendo
  `200`. Esto protege las horas de Neon (§6.7).

### 7.5 Integración continua (`.github/workflows/ci.yml`)

Se mantiene el trabajo `backend`, con sus nuevas pruebas, y se añaden dos
trabajos:

```yaml
frontend:          # en cada push y PR
  - setup-node (versión de .nvmrc, caché de npm)
  - npm ci
  - npm run lint        # biome check
  - npm run typecheck   # tsc --noEmit
  - npm test -- --coverage
  - npm run build

e2e:               # necesita backend y frontend en verde
  services: postgres:16
  - setup-uv + uv sync --frozen (backend)
  - setup-node + npm ci (frontend)
  - npx playwright install --with-deps chromium webkit
  - npx playwright test   # arranca núcleo y web con webServer
  - subir el reporte HTML de Playwright como artefacto solo si falla
```

**Cobertura de la web**, umbrales del plan (la constitución solo exige
el 90 % del backend):
- `src/lib/`: ≥ 95 % de líneas y ramas;
- global: ≥ 80 %.

El backend sigue con `--cov-fail-under=90`.

### 7.6 Trazabilidad automática de casos límite

En la 001, `test_traceability.py` busca `test_cl_<n>_` para CL-1 a CL-39.
Para no confundir los números, los casos de la spec 002 usan otro
prefijo:
- **backend:** `test_s002_cl_<n>_…`, por ejemplo
  `test_s002_cl_34_eleventh_failure_is_blocked`;
- **web:** el título de la prueba empieza por `S002 CL-<n>:`;
- **revisión:** los casos que se verifican a mano figuran en
  `docs/review-002.md` como `S002 CL-<n>`.

`frontend/tests/traceability.test.ts` recorre `frontend/tests/`,
`backend/tests/` y `docs/review-002.md`, y falla si algún CL del 1 al 58
de la spec 002 no aparece. El backend no necesita su propia comprobación.

### 7.7 Por revisión en el iPhone 16 (`docs/review-002.md`)

Al publicar se llena esta lista, con fecha y resultado:

| # | Qué se revisa | Spec |
|---|---------------|------|
| P-1 | Se instala desde Safari, con nombre e ícono, y abre a pantalla completa | RF-25 |
| P-2 | Al tocar «+», el teclado se abre solo o con un toque extra en el campo (aceptado) | RF-8 |
| P-3 | Medición RNF-3 con datos 4G: apertura en frío hasta Inicio con datos < 3 s; «+» hasta formulario listo < 1 s; «Guardar» hasta confirmación < 1 s. Cinco intentos, cumpliendo en todos, anotados con cronómetro de grabación de pantalla | RNF-3 |
| P-4 | Distinción visual de entradas, salidas y negativos en ambos temas | RF-6 |
| P-5 | La confirmación es breve y no interrumpe | RF-12 |
| P-6 | Usable en pantalla ancha (computador) | RF-23 |
| P-7 | Los mensajes de error dicen qué pasó y qué hacer (sin conexión, servidor caído) | RF-24 |
| P-8 | Versión nueva: aviso con la app abierta; al abrir desde cero, versión nueva | RF-25, CL-28 |
| P-9 | El ping de cron-job.org está activo y Render no se durmió en 24 h (historial de cron-job.org) | RF-3 |
| P-10 | El selector de fecha del iPhone no deja elegir fechas futuras, o la app las rechaza al instante | RF-7, R-4 |
| P-11 | Neon se apaga solo: en «Monitoring», el cómputo queda en `Idle` 5 min después del último uso, con el ping activo | R-2 |
| P-12 | V-1 a V-9 de §6.6 | RF-26, RF-27 |
| P-13 | La estructura permite añadir Reportes sin reescribir (revisión del código) | RNF-11 |
| P-14 | Dos últimas versiones mayores de Safari y Chrome: el iPhone 16 con iOS al día más un Android o Chrome de escritorio | RNF-2 |
| P-15 | El gestor de contraseñas del iPhone ofrece guardar la contraseña al entrar y rellenarla después, en Safari y en la app instalada. Si no rellena en la app instalada, se copia desde la app Contraseñas | RF-1 |
| P-16 | Una copia de la base publicada se restaura en `finanzas_restore` y su resumen coincide con la app. Se anota solo «cumple» y la fecha | RNF-12 |

---

## 8. Trazabilidad

| Requisito | Dónde en el plan | Pruebas |
|-----------|------------------|---------|
| RF-1 Sesión de 30 días | §4.5, §4.4, §5.5 | Backend: CL-50, atributos de la cookie; componentes: login 204/401/429, «Entrar» conectando, CL-25, CL-33, CL-34, CL-53; E2E de sesión; revisión P-15 |
| RF-2 Cerrar sesión | §4.5, §5.5 | Backend: CL-51, CL-52, aislamiento; componentes: CL-26 y cierre sin confirmar; E2E de sesión |
| RF-3 Despertar | §4.4, §4.7, §6.7 | Componentes: CL-11, CL-42, CL-44; revisión P-9 |
| RF-4 Sin conexión | §1.1, §4.4 | Componentes: CL-10 (offline → banner y no guarda) |
| RF-5 Escribir montos | §3.2, §3.4 | Unitarias §3.5: CL-1 a CL-7, CL-30 a CL-32, CL-43, CL-58 |
| RF-6 Mostrar montos | §3.3 | Unitarias de formato; revisión P-4 |
| RF-7 Fechas | §4.9 | Unitarias de `dates`; componentes CL-16, CL-35, CL-36; revisión P-10 |
| RF-8 Tres toques y orden | §1.3, §4.6, §5.3 | E2E RNF-1; componentes del orden de `CategoryGrid`; revisión P-2 |
| RF-9 Valores por defecto | §4.5 | Componentes: CL-12, CL-13 y última cuenta solo con registros nuevos |
| RF-10 Otros tipos | §1.2 `register/` | Componentes: CL-14, CL-18; E2E de tipos |
| RF-11 Comercios | §4.10 | Componentes: filtrado local y recarga al volver (CL-44) |
| RF-12 Confirmación y doble envío | §4.1, §1.3 | Componentes: CL-8, CL-9, CL-15, CL-37; revisión P-5 |
| RF-13 Inicio | §4.3 | Componentes: total, mes y 10 últimos; E2E |
| RF-14 Saldos | §1.3 | Componentes: agrupación y archivadas ≠ 0 |
| RF-15 Pantalla de cuenta | §1.3, §4.3 | Componentes: CL-38, CL-49 |
| RF-16 Ajuste | §1.5 | Componentes: no calcula; CL-21, CL-22; E2E |
| RF-17 Listar y filtrar | §4.3 | Componentes: CL-27, CL-48; E2E carga incremental |
| RF-18 Detalle e historial | §1.3 | Componentes; E2E |
| RF-19 Corregir | §1.5 | Componentes: CL-19, CL-20, siempre envía; E2E |
| RF-20 Anular | §1.3 | Componentes: confirmación y motivo; E2E |
| RF-21 Cuentas | §1.3 | Componentes: sin editar saldo inicial, CL-23; E2E |
| RF-22 Categorías | §1.3 | Componentes: CL-24; E2E |
| RF-23 Navegación y tema | §1.4, §2.1 | Componentes: barra con 5 pestañas; E2E a11y en ambos temas; revisión P-6 |
| RF-24 Datos y mensajes | §4.2, §4.3 | Componentes por tipo de `ApiError`; E2E CL-39; revisión P-7 |
| RF-25 PWA y versiones | §4.8 | Componentes: CL-41; revisión P-1, P-8 (CL-28) |
| RF-26 Publicación | §5.1, §6 | Backend, origen: CL-29, CL-40; revisión P-12 |
| RF-27 Contraseña y límite | §5.2 | Backend: CL-34, CL-45, CL-46, CL-47, CL-54, CL-55, CL-56; revisión V-5, V-6, V-9 |
| RF-28 Uso de categorías | §5.3 | Backend: orden, ventana, anulados, archivadas y aislamiento |
| RNF-1 Rapidez | §7.3 | E2E con contador de toques |
| RNF-2 Mobile-first | §7.4 | E2E 360 px y 44 px; revisión P-14 |
| RNF-3 Rendimiento | §7.7 | Revisión P-3 (medición obligatoria) |
| RNF-4 Dinero exacto | §3 | Unitarias §3.5 e ida y vuelta |
| RNF-5 Seguridad | §4.5, §5.1, §5.2, §5.5, §6.6 | Backend: origen, límite, sesiones y CL-57; revisión V-1 a V-9 |
| RNF-6 Datos sintéticos | §7.3 | Revisión en cada PR; E2E solo con «Demo» |
| RNF-7 Idioma | §3.2, §4.2, §5.2 | Catálogos `lib/messages.ts` y `domain/messages.py`; pruebas de mensajes |
| RNF-8 Verificabilidad | §7.5, §7.6 | CI y trazabilidad automática |
| RNF-9 Accesibilidad | §7.4 | axe en ambos temas |
| RNF-10 Aislamiento | §5.3, §5.5 | `test_isolation.py` con `/categories/usage`, y aislamiento de sesiones; el límite de RF-27, exento |
| RNF-11 Preparada para crecer | §1.4 | Prueba con 5 pestañas; revisión P-13 |
| RNF-12 Copias de seguridad | §6.10 | Backend: copiar y restaurar una base sintética, cifrado, sin cadena de conexión a la vista y sin sobrescribir; revisión P-16 |

Los 28 RF y los 12 RNF tienen cobertura. Los 58 casos límite quedan
vigilados por §7.6.

---

## 9. Riesgos

| # | Riesgo | Impacto | Qué propongo |
|---|--------|---------|--------------|
| R-1 | **Render no documenta cómo identificar al cliente.** La primera regla (última entrada de `X-Forwarded-For`) falló en V-5 el 2026-12-29: esa entrada cambia entre direcciones internas. La nueva usa `CF-Connecting-IP`, que documenta Cloudflare, pero Render no garantiza que el cliente no pueda inventarla. RF-27 depende de ello | Alto | Se **verifica en producción** con V-5, V-6 y V-9 (§6.6) antes de usar datos reales. Si la cabecera falta o es rara, un solo contador para todas (CL-55). El contador general actúa aunque la conexión se identifique mal (CL-56) |
| R-2 | **Neon no documenta si una conexión abierta y ociosa impide que se apague** (https://neon.com/docs/introduction/scale-to-zero no define «inactivo») | Medio | Se elimina la duda: `NullPool` en producción + conexión con pooler (§5.4). Se comprueba por revisión (P-11) |
| R-3 | **Teclado en Safari:** abrir el teclado sin un toque extra depende de detalles de iOS | Bajo | `flushSync` + foco en el mismo toque (§4.6). El toque extra está aceptado en la spec y la constitución |
| R-4 | **`max` en `<input type="date">`:** no está confirmado que el selector del iPhone impida elegir fechas futuras | Bajo | Validación inmediata en la web + el núcleo. Si la revisión P-10 muestra que el selector sí permite elegirlas, propongo reformular la viñeta de RF-7 a «rechaza al instante» |
| R-5 | **Paso extra por Vercel:** cada petición a la API pasa por Vercel antes de llegar a Render | Medio (RNF-3) | A cambio desaparece la petición previa `OPTIONS` de CORS. Se mide en P-3; si no cumple, se estudia antes de cambiar el diseño |
| R-6 | **Render puede reiniciar el servicio gratis cuando quiera** (https://render.com/docs/free). El despertar tarda «alrededor de un minuto», y el límite de intentos se reinicia | Bajo | La espera de 90 s cubre el minuto. El reinicio del límite se acepta (§5.2) |
| R-7 | **Docker en el plan gratis de Render:** no está prohibido, pero tampoco hay una frase oficial que lo confirme | Bajo | Se confirma al crear el servicio (§6.3). Si no se puede, se detiene la publicación: usar otro método chocaría con el principio 7 («el backend corre en Docker») |
| R-8 | **Vercel Hobby solo admite uso personal o no comercial** (https://vercel.com/legal/terms, §4) y puede desactivar proyectos «con o sin aviso» | Bajo | La app es personal y sin fines comerciales. Si alguna vez cobra, hay que cambiar de plan o de proveedor |
| R-9 | **Sesión abierta en el dispositivo** (riesgo aceptado D-5) | Medio | Cookie `HttpOnly`, vence a los 30 días, «Cerrar todas las sesiones», CSP estricta y sin scripts de terceros (§4.5) |
| R-10 | **«Dos últimas versiones mayores» (RNF-2):** Playwright trae una sola versión de cada motor | Bajo | Pruebas con el motor actual + revisión P-14. La compilación de Vite apunta a navegadores modernos |
| R-11 | **Errores que genera Vercel:** si el núcleo no contesta, Vercel responde con un `502`, `503` o `504` propio | Bajo | En una mutación, la web muestra «no sabemos si se guardó» (§4.1). Es el lado seguro: la persona revisa antes de reintentar |
| R-12 | **Publicar desde `main` en cada push:** con despliegue automático, un commit sin probar en `main` llega a producción | Medio | Propuesta 1 de §10: trabajar en ramas y fusionar a `main` solo con CI en verde |
| R-13 | **Gasto de Neon:** cada uso mantiene encendido el cómputo unos 5 min después de la última consulta | Bajo | Con 0,25 CU fijo, 20 usos al día ≈ 15 CU-h al mes, frente a 100 disponibles |
| R-14 | **El plan 001 decía «no desplegar antes de la 004»** (plan 001, R-5) | — | La spec 002 lo supera con RF-27: contraseña de 16+ caracteres y límite de intentos |
| R-15 | **Las copias son manuales** y su clave no se puede recuperar | Medio | Rutina semanal, segunda copia fuera del computador y clave en un gestor accesible desde el celular (§6.10) |
| R-16 | **Probar contraseñas sin conexión:** si la firma de la cookie dependiera solo de `APP_PASSWORD`, quien robara una cookie podría comprobar contraseñas en su computador, sin el límite de RF-27 | Resuelto con la T75 | La firma usa además `SESSION_SECRET`, una clave al azar que vive solo en Render (§5.5). Quien entre al panel de Render la vería, pero allí también está `APP_PASSWORD` |

---

## 10. Cambios propuestos a otros documentos

Aprobados el 2026-11-26:

1. **AGENTS.md, regla 8, y constitución, principio 5:** una rama por fase
   de `tasks.md`, y fusión a `main` solo con CI en verde. Motivo: `main`
   se publica sola en Render y Vercel (R-12). **Aplicado.**
2. **AGENTS.md, «Comandos» del frontend:** `npm run typecheck`, y la
   aclaración de que `npx playwright test` necesita PostgreSQL en Docker.
   **Aplicado.**
3. **AGENTS.md, estructura de carpetas:** `docs/deploy.md`,
   `docs/review-002.md`, `frontend/vercel.json` y las subcarpetas de
   `frontend/src/` (§1.2). **Aplicado.**
4. **`.env.example`:** añadir `CORS_ORIGINS` y `MIGRATION_DATABASE_URL`,
   y crear `frontend/.env.example` con `VITE_API_URL`. Se hace en las
   tareas que los introducen. `frontend/.env.example` se borra en la T69.

Aprobados el 2026-12-29:

5. **AGENTS.md, estructura de carpetas:** `session/` ya no guarda la
   contraseña. **Aplicado.**
6. **Plan 001, §5.6 y DT-11:** nota que remite a §5.5 de este plan.
   **Aplicado.**
7. **AGENTS.md, estructura de carpetas:** `backend/scripts/`. Se aplica en
   la T72. **Aplicado.**
8. **`.env.example`:** añadir `SESSION_SECRET`. Se hace en la T75.

---

## 11. Explicación simple

- **La web es la vitrina; el núcleo, la bodega.** La web (React) solo
  muestra y pregunta. Todas las cuentas y reglas siguen en el núcleo, que
  ya está probado. Así no hay dos lugares que puedan calcular distinto.
- **Los montos se tratan como texto hasta el final.** «25.000,50» se
  convierte a `2500050` uniendo los dígitos, nunca con decimales. Los
  computadores guardan los decimales con pequeños errores, como cuando
  1/3 se escribe 0,333… y nunca termina.
- **Tres toques, medidos por una máquina.** Una prueba automática hace
  de persona: toca «+», escribe el monto, toca la categoría y toca
  «Guardar». Falla si necesita un toque más.
- **El servidor gratis se duerme; lo despertamos.** Un servicio externo
  lo «toca» cada 10 minutos, como un amigo que te llama para que no te
  duermas. Y si aun así está dormido, la app te deja escribir mientras
  despierta.
- **La contraseña es la llave, el límite de intentos es la alarma.** Si
  alguien prueba muchas llaves equivocadas, la puerta se bloquea 15
  minutos, y si los fallos suman 30 entre todos, se bloquea para cualquiera.
  Pero lo que más protege es una llave difícil: al azar, o una frase de al
  menos 5 palabras sin relación.
- **La sesión es una manilla de evento.** Muestras la contraseña una vez en
  la entrada y te ponen una manilla que vale 30 días. La app no guarda tu
  contraseña, y puedes anular una manilla o todas.
- **Dos cosas que los proveedores no explican bien, y las probamos:**
  cómo informa Render la dirección real de cada visitante, y si Neon se
  apaga con conexiones abiertas. La primera se verifica con un
  experimento al publicar. La segunda se evita: la app no deja
  conexiones abiertas.
- **La copia de seguridad es una caja fuerte con duplicado.** Guarda tus
  datos cifrados, y un simulacro comprueba que la caja abre antes de que
  la necesites.
- **Todo cuesta $0:** Vercel, Render, Neon y cron-job.org en sus planes
  gratuitos, sin dominio propio.
