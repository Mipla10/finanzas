# Guía de publicación

Cómo poner la app en internet, gratis, y cómo publicar versiones nuevas. Los
resultados de las comprobaciones se anotan en [review-002.md](review-002.md).

| Pieza | Qué es | Dónde vive | Costo |
|-------|--------|------------|-------|
| Base de datos | El archivador donde queda todo | Neon, plan Free | $0 |
| Núcleo | La bodega: hace las cuentas y cuida la puerta | Render, plan Free | $0 |
| Web | La vitrina que abres en el celular | Vercel, plan Hobby | $0 |
| Ping | Un despertador para el núcleo | cron-job.org | $0 |

Tu celular solo habla con Vercel. Vercel sirve la web y **reenvía** todo lo que
empieza por `/api/` al núcleo en Render, que es el único que habla con Neon.

**Sigue este orden:** contraseña → Neon → Render → Vercel → origen autorizado →
verificación → ping → iPhone.

## Reglas de seguridad

- La contraseña va solo en el panel de Render y en tu gestor de contraseñas. Si es
  una frase que recuerdas, el gestor es opcional.
- Las cadenas de conexión (la dirección de la base **con su clave incluida**) van
  solo en el panel de Render. Guardarlas en tu gestor es opcional: puedes volver a
  copiarlas desde Neon cuando las necesites. La directa también se pega al hacer una
  copia de seguridad: el comando la pide sin mostrarla y no la guarda.
- `SESSION_SECRET` (la clave que firma la cookie de la sesión) va solo en el panel de
  Render. No hace falta guardarla en otro sitio: si se pierde, se crea otra.
- Nada de esto va en un archivo del proyecto, en un chat ni en una captura de
  pantalla.
- La contraseña real se escribe solo en la app, **nunca en la terminal**.
- Hasta que V-5 y V-6 (paso 6) cumplan y V-9 esté resuelta, no crees cuentas ni
  movimientos en la app publicada.

Lo que va entre `<` y `>` se reemplaza por tu valor, sin los signos.

## 1. Antes de empezar

1. Elige la contraseña de producción. Es la defensa principal de la app. Hay dos
   opciones:

   - **Al azar, guardada en tu gestor de contraseñas.** La más fuerte. Desde
     `backend/`, este comando genera una de unos 32 caracteres:

     ```bash
     uv run python -c "import secrets; print(secrets.token_urlsafe(24))"
     ```

   - **Una frase que puedas recordar.** Al menos **5 palabras sin relación entre
     sí**, unidas con guiones y sin ñ, tildes ni espacios, que la app no acepta. No
     sirve una cita, una canción, ni nombres o fechas tuyos. No la uses en ningún
     otro sitio.

   En los dos casos, 16 caracteres como mínimo. El núcleo comprueba el largo, pero
   no puede saber si tu frase es fácil de adivinar.
2. Confirma en GitHub que `main` tiene la CI en verde. Render y Vercel publican
   lo que haya en `main`.

## 2. Neon (base de datos)

1. Crea una cuenta en <https://neon.com> con el plan **Free**.
2. Crea el proyecto `finanzas`:
   - región **AWS US East (N. Virginia)**, cerca de Colombia y de Render;
   - **PostgreSQL 16**, igual que en tu computador.
3. En la configuración del cómputo, deja el tamaño **fijo en 0,25 CU**. El plan
   incluye 100 horas de CU al mes, que son unas 400 horas encendida a ese tamaño.
4. En «Connect» están las **dos** cadenas de conexión que pegarás en Render
   (paso 3). Cópialas en ese momento o guárdalas en tu gestor de contraseñas:
   - **con pooler** (el nombre del servidor incluye `-pooler`): la usa la app;
   - **directa** (sin `-pooler`): la usan las migraciones.
5. En las dos, cambia el comienzo `postgresql://` por `postgresql+psycopg://` y
   conserva `?sslmode=require` al final.

No crees tablas a mano: las crean las migraciones cuando arranca el núcleo.

## 3. Render (núcleo)

1. Crea una cuenta en <https://render.com> y un *workspace* (espacio de trabajo)
   **solo para este proyecto**. El paso 7 explica por qué.
2. **New → Web Service**, con el repositorio de GitHub:

   | Campo | Valor |
   |-------|-------|
   | Root Directory | `backend` |
   | Runtime / Language | **Docker** |
   | Branch | `main` |
   | Region | Virginia (US East) |
   | Instance Type | **Free** |
   | Health Check Path | `/api/v1/health` |
   | Auto-Deploy | Sí |

   Si el plan Free no te deja elegir Docker, **detente**: hay que revisar el plan.
3. En «Environment», crea estas variables:

   | Variable | Valor |
   |----------|-------|
   | `APP_ENV` | `production` |
   | `APP_PASSWORD` | La contraseña del paso 1 |
   | `SESSION_SECRET` | Una clave al azar, distinta de la contraseña (ver abajo) |
   | `DATABASE_URL` | La cadena de Neon **con pooler** |
   | `MIGRATION_DATABASE_URL` | La cadena de Neon **directa** |
   | `CORS_ORIGINS` | De momento, `https://pendiente.invalid` |

   Para `SESSION_SECRET`, genera una clave en tu terminal y pégala en Render:

   ```bash
   python3 -c "import secrets; print(secrets.token_urlsafe(32))"
   ```

   Es el sello con el que el núcleo firma la cookie de tu sesión. No tienes que
   recordarla ni escribirla nunca en la app. Si la cambias, se cierran todas las
   sesiones y hay que entrar otra vez. Sin ella, el núcleo no arranca.

   `CORS_ORIGINS` es la lista de páginas que pueden hacer cambios. Aún no conoces
   la tuya; se corrige en el paso 5.
4. Despliega y mira el registro (*log*): primero corren las migraciones
   (`Running upgrade …`) y luego arranca el servidor. Si una migración falla, el
   núcleo nuevo no arranca.
5. Anota la dirección: `https://<servicio>.onrender.com`. No es secreta.
6. Haz las comprobaciones V-1, V-2 y V-3 del paso 6.

## 4. Vercel (web)

### 4.1 Primero, revisa la dirección de Render en `vercel.json`

`frontend/vercel.json` ya tiene la dirección del núcleo publicado:

```
https://finanzas-zg2y.onrender.com
```

Si creas otro servicio en Render, la dirección cambia. Reemplázala en
`frontend/vercel.json` y en su prueba, `frontend/tests/unit/vercel-config.test.ts`.
Sin barra final y conservando `/api/:path*`:

```json
"destination": "https://<servicio>.onrender.com/api/:path*"
```

Copia la dirección desde el panel de Render, letra por letra: allí llegará tu
contraseña. El cambio entra a `main` con pull request y CI en verde, **antes** de
crear el proyecto en Vercel.

### 4.2 Crea el proyecto

1. Crea una cuenta en <https://vercel.com> con el plan **Hobby**, que es solo para
   uso personal y no comercial.
2. **Add New → Project**, con el mismo repositorio:

   | Campo | Valor |
   |-------|-------|
   | Root Directory | `frontend` |
   | Framework Preset | Vite |
   | Build Command | `npm run build` |
   | Output Directory | `dist` |
   | Node.js Version | 24.x |

3. **Variables de entorno: ninguna.** La web llama a su propia dirección.
4. Despliega y anota el dominio de «Settings → Domains». Suele ser
   `https://<proyecto>.vercel.app`.

## 5. Autorizar tu web en el núcleo

En Render, cambia `CORS_ORIGINS` por el dominio **exacto** de Vercel, con
`https://` y **sin barra final**:

```
https://<proyecto>.vercel.app
```

Guarda y espera a que Render reinicie el servicio. Las *previews* (versiones de
prueba que Vercel crea por cada rama) no están en la lista, así que no pueden
iniciar sesión ni hacer cambios.

## 6. Verificación

Obligatoria antes de guardar datos reales. En la terminal, define tus dos
direcciones una sola vez:

```bash
NUCLEO=https://<servicio>.onrender.com
WEB=https://<proyecto>.vercel.app
```

| # | Qué se comprueba | Esperado |
|---|------------------|----------|
| V-1 | El núcleo está vivo | `{"status":"ok"}` |
| V-2 | La documentación está apagada | `404` las dos veces |
| V-3 | Sin sesión no se ven los saldos | `401` |
| V-4 | Un cambio desde otra página se rechaza | `403` |
| V-7 | `http://` lleva a `https://` | `308` y la dirección con `https://` |

```bash
# V-1
curl -s "$NUCLEO/api/v1/health"; echo
# V-2
curl -s -o /dev/null -w "%{http_code}\n" "$NUCLEO/docs"
curl -s -o /dev/null -w "%{http_code}\n" "$NUCLEO/openapi.json"
# V-3
curl -s -o /dev/null -w "%{http_code}\n" "$NUCLEO/api/v1/balances"
# V-4 (la contraseña es inventada)
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$NUCLEO/api/v1/session" \
  -H "Origin: https://evil.example" -H "Content-Type: application/json" \
  -d '{"password":"inventada-para-probar"}'
# V-7
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "${WEB/https/http}"
```

El primer intento puede tardar cerca de un minuto si el núcleo estaba dormido.

### V-8: la cookie y la caché

1. En el computador, abre la dirección de Vercel. Abre las herramientas del
   navegador (F12) y elige «Network».
2. Entra con tu contraseña y selecciona la petición `session`. En «Response
   Headers», `set-cookie` debe traer: `__Host-finanzas_session`, `HttpOnly`,
   `Secure`, `SameSite=Strict`, `Path=/` y `Max-Age=2592000`.
3. Toca «Actualizar» en Inicio dos veces y selecciona cada petición `balances`:
   `cache-control` debe decir `no-store`, y `x-vercel-cache` nunca `HIT`.

No copies ni compartas el valor de la cookie: es tu sesión. **Deja esta ventana
abierta** para V-6.

### V-5: nadie puede disfrazarse para evitar el bloqueo

El núcleo bloquea por 15 minutos una conexión con 10 intentos fallidos. Aquí se
finge venir cada vez de un lugar distinto; el núcleo no debe creerlo:

```bash
for n in $(seq 1 11); do
  curl -s -o /dev/null -w "$n: %{http_code}\n" -X POST "$NUCLEO/api/v1/session" \
    -H "X-Forwarded-For: 10.0.0.$n" -H "Content-Type: application/json" \
    -d '{"password":"inventada-para-probar"}'
done
# Un disfraz más: la cabecera que sí lee el núcleo
curl -s -o /dev/null -w "CF inventada: %{http_code}\n" -X POST "$NUCLEO/api/v1/session" \
  -H "CF-Connecting-IP: 203.0.113.9" -H "Content-Type: application/json" \
  -d '{"password":"inventada-para-probar"}'
```

**Esperado:** `401` del 1 al 10 y `429` en el 11. El último debe dar `403`
(Cloudflare lo rechaza) o `429` (sigue bloqueado). Si da `401`, el disfraz funcionó
y V-5 **no cumple**.

### V-6: el bloqueo no afecta a los demás

Antes de que pasen 15 minutos desde V-5:

1. En el iPhone, entra por la dirección de Vercel con tu contraseña. Debe entrar.
2. En la ventana de V-8, toca «Actualizar». Debe seguir funcionando.

### V-9: el bloqueo también actúa a través de Vercel

Hazla después de V-6, con los contadores en cero: espera 15 minutos desde V-5 o
reinicia el servicio en Render. Cuando el bloqueo actúe, tú tampoco podrás iniciar
sesión durante 15 minutos; las sesiones abiertas siguen funcionando.

```bash
for n in $(seq 1 31); do
  curl -s -o /dev/null -w "$n: %{http_code}\n" -X POST "$WEB/api/v1/session" \
    -H "Content-Type: application/json" \
    -d '{"password":"inventada-para-probar"}'
done
# Ahora directo al núcleo, hasta el primer 429
for n in $(seq 1 10); do
  codigo=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$NUCLEO/api/v1/session" \
    -H "Content-Type: application/json" -d '{"password":"inventada-para-probar"}')
  echo "directo $n: $codigo"
  [ "$codigo" = 429 ] && break
done
```

**Esperado:** cuenta solo los `401`, los de Vercel y los directos: son **30**. A partir
de ahí, cualquier conexión recibe `429`. El directo lo recibe con menos de 10 fallos
propios, y por eso se sabe que lo frenó el contador general.

Por Vercel pueden salir `429` antes, mezclados con `401`: Vercel llama al núcleo desde
varias direcciones y cada una se bloquea a los 10 fallos. Esos `429` no suman al
contador general.

### Al terminar V-5, V-6 y V-9

Reinicia el servicio en Render («Manual Deploy → Restart service»)
para borrar los contadores, o espera 15 minutos.

**Si V-5, V-6 o V-9 no cumplen, no uses la app con datos reales.** Anota lo que
viste en `review-002.md` y revisa la regla RF-27 de la spec antes de seguir.

## 7. Ping: que el núcleo no se duerma

Render apaga un servicio gratis tras 15 minutos sin visitas, y despertarlo toma
cerca de un minuto.

1. Crea una cuenta gratis en <https://cron-job.org>.
2. Crea una tarea:
   - dirección: `https://<servicio>.onrender.com/api/v1/health`;
   - método `GET`, cada **10 minutos**;
   - sin cabeceras ni contraseña;
   - con aviso por correo si falla.
3. Al día siguiente, revisa que su historial esté en verde.

**Por qué alcanzan las 750 horas.** Render regala 750 horas al mes **por
workspace**, no por servicio. Un servicio encendido todo un mes de 31 días usa
31 × 24 = 744. Alcanza para uno solo: con otro servicio en el mismo workspace, las
horas se acabarían y Render suspendería los dos hasta el mes siguiente.

**Por qué el ping no gasta Neon.** `/health` responde sin tocar la base de datos,
así que Neon se sigue apagando sola a los 5 minutos. Compruébalo en «Monitoring».

## 8. Instalar en el iPhone

1. Abre la dirección de Vercel en **Safari**.
2. Toca Compartir → «Agregar a inicio».
3. Abre la app desde el ícono y entra con tu contraseña. Hay que entrar otra vez
   aunque ya lo hayas hecho en Safari: la app instalada guarda sus datos aparte.

La sesión dura 30 días. Después te pedirá la contraseña de nuevo.

## Copias de seguridad

Neon gratis solo permite volver atrás 6 horas. Una copia propia te protege si un error
se nota días después o si pierdes la cuenta. Hazla **una vez por semana** y **antes de
fusionar un cambio con migración**.

Necesitas Docker encendido, y los comandos se ejecutan desde `backend/`, en tu propia
terminal.

**La clave de la copia.** Cada copia queda cifrada con una clave que eliges tú, distinta
de la contraseña de la app. Elígela con las mismas reglas del paso 1 (al azar, o una
frase de al menos 5 palabras) y guárdala en un gestor de contraseñas que también abras
desde el celular. **Sin esa clave, la copia no se puede abrir: nadie puede
recuperarla.**

### Hacer una copia

1. En Neon, abre «Connect», desactiva «Connection pooling» y copia la cadena
   **directa** (sin `-pooler`). Sirve como la da Neon, sin cambiarle el comienzo.
2. Ejecuta:

   ```bash
   uv run python scripts/backup.py create
   ```

3. Pega la cadena cuando la pida. **No se verá nada al pegarla**: es normal. Luego
   escribe la clave de la copia dos veces.
4. El archivo queda en `~/Respaldos/finanzas/`, con la fecha y la hora en el nombre.
   Nunca reemplaza una copia anterior ni incluye las sesiones abiertas.

Después copia cualquier otro texto, para que la cadena no se quede en el portapapeles.

### Probar que la copia sirve

Una copia que nunca se ha abierto no es una copia. Con la base local encendida
(`docker compose up -d db`, desde la raíz del proyecto):

```bash
uv run python scripts/backup.py check ~/Respaldos/finanzas/<archivo>
```

La restaura en `finanzas_restore`, una base aparte en tu computador, muestra un resumen
y la borra. No toca la base publicada ni tu base local. Compara el saldo total con el
de la app: debe ser el mismo que tenías al hacer la copia.

### Guardar una segunda copia

Sube el archivo `.dump.gpg` a Google Drive o iCloud, por si tu computador se daña o se
pierde. Va cifrado, así que allí no se puede leer. No guardes la clave en el mismo
sitio que la copia.

### Recuperar la app desde una copia

Si se perdió la base de Neon:

1. Crea un proyecto nuevo en Neon (paso 2). Déjalo vacío y **no cambies nada en Render
   todavía**: si el núcleo arranca antes, crea sus tablas y la copia no entra.
2. En «Connect», con «Connection pooling» desactivado, mira los datos por separado:
   servidor, usuario, base y clave. En la terminal, escríbelos cuando los pida:

   ```bash
   read -rp "Servidor: " PGHOST
   read -rp "Usuario: " PGUSER
   read -rp "Base: " PGDATABASE
   read -rsp "Clave de la base (no se verá): " PGPASSWORD; echo
   export PGHOST PGUSER PGDATABASE PGPASSWORD PGSSLMODE=require
   ```

3. Restaura la copia. Pedirá la clave de la copia:

   ```bash
   gpg --pinentry-mode loopback --decrypt ~/Respaldos/finanzas/<archivo> |
     docker run --rm -i -e PGHOST -e PGUSER -e PGDATABASE -e PGPASSWORD -e PGSSLMODE \
       postgres:16 sh -c \
       'pg_restore --exit-on-error --no-owner --no-privileges --dbname="$PGDATABASE"'
   unset PGPASSWORD
   ```

   Si no aparece ningún error, quedó restaurada.
4. En Render, cambia `DATABASE_URL` (con pooler) y `MIGRATION_DATABASE_URL` (directa)
   por las del proyecto nuevo, como en el paso 2.
5. Comprueba V-1, entra con tu contraseña y revisa los saldos.

## Riesgo aceptado: una sesión abierta en el celular

La app no guarda tu contraseña, pero deja la sesión abierta 30 días. Quien use tu
celular **desbloqueado** puede ver y cambiar tus datos. Es una decisión consciente
(D-5 de la spec 002): pedir la contraseña cada vez haría lento registrar un gasto.
Protege el celular con código o Face ID.

**Si pierdes el celular o sospechas de alguien:**

1. Entra desde otro dispositivo y usa «Más → Cerrar todas las sesiones».
   Una cookie copiada deja de servir en ese momento, y con ella no se puede
   averiguar tu contraseña.
2. Si crees que alguien conoce la contraseña, elige otra (paso 1) y cambia
   `APP_PASSWORD` en Render. Eso también cierra todas las sesiones.

## Si alguien te bloquea a propósito

Con 30 intentos fallidos en 15 minutos, vengan de donde vengan, nadie puede iniciar
sesión durante 15 minutos. Otra persona podría provocarlo, e insistir. No le da acceso
a tus datos: solo impide entrar.

- **Las sesiones abiertas siguen funcionando.** Si tu celular ya entró, úsalo normal y
  no cierres la sesión.
- **Si necesitas entrar ya:** en Render, «Manual Deploy → Restart service». Reiniciar
  borra los contadores, no tus datos ni tus sesiones. Entra apenas vuelva a estar en
  Live, porque quien insista puede volver a bloquearlo.
- **Si no hay prisa,** espera 15 minutos.

No hace falta cambiar la contraseña por esto, salvo que creas que alguien la conoce.

## Publicar una versión nueva

`main` se publica sola: lo que entra ahí llega a tu celular. Por eso nunca se
trabaja directamente en `main`.

1. Trabaja en una rama y súbela a GitHub.
2. Abre un pull request hacia `main`.
3. Espera a que la CI (los robots que prueban todo) esté **en verde**. Si el cambio
   trae una migración (un archivo nuevo en `backend/alembic/versions/`), haz antes una
   copia de seguridad.
4. Fusiona. Render y Vercel publican solos en unos minutos; las migraciones corren
   al arrancar el núcleo.
5. Comprueba V-1 y abre la app. Si estaba abierta, aparece «Hay una versión nueva
   — Actualizar».

## Si algo falla

| Qué ves | Causa probable |
|---------|----------------|
| El núcleo no arranca en Render | Falta una variable o no cumple las reglas (contraseña de 16 caracteres o más, `SESSION_SECRET` de 32 o más, `CORS_ORIGINS` con `https://` y sin barra final). El *log* dice cuál, sin mostrar su valor |
| La app dice que no se pudo conectar con el servidor | La dirección de `vercel.json` no es la de tu servicio en Render, o el núcleo está caído (V-1) |
| «Esta página no tiene permiso para hacer cambios» | `CORS_ORIGINS` no es idéntico al dominio que abriste, o abriste una *preview* |
| «Demasiados intentos fallidos» | Bloqueo de 15 minutos, por 10 fallos tuyos o 30 entre todos. Las sesiones ya abiertas siguen funcionando. Ver «Si alguien te bloquea a propósito» |

## Fuentes

- Neon, copias con `pg_dump` y conexión directa:
  <https://neon.com/docs/manage/backup-pg-dump>
- Render, plan gratis y horas por workspace: <https://render.com/docs/free>
- Neon, límites del plan Free: <https://neon.com/docs/introduction/plans>
- Cloudflare, `CF-Connecting-IP`:
  <https://developers.cloudflare.com/fundamentals/reference/http-headers/>
- Vercel, `vercel.json`: <https://vercel.com/docs/project-configuration/vercel-json>
- cron-job.org, preguntas frecuentes: <https://cron-job.org/faq/>
