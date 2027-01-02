# Plan 003 — Dashboard y reportes

- **Spec:** [spec.md](spec.md) (aprobada el 2027-01-01)
- **Estado:** Aprobado (2027-01-02)
- **Fecha:** 2027-01-01

Este documento describe **cómo** se construye la spec 003. Si algo de aquí
contradice la spec, manda la spec.

- Sección 1: el plan en lenguaje no técnico.
- Secciones 2 a 6: base de datos, cálculos, API y web.
- Secciones 7 a 9: pruebas, publicación y fases.
- Secciones 10 a 13: decisiones, precisiones a la spec, riesgos y
  trazabilidad.

**En una frase:** una tabla nueva para los topes, todos los cálculos en
Python puro, cuatro rutas nuevas en la API y una ampliada, y gráficos
dibujados sin librerías.

---

## 1. Explicación simple

- **Los reportes no se guardan.** Cada vez que abro la pestaña, el núcleo
  vuelve a sumar los movimientos. Es como pedirle la cuenta a alguien que
  la saca de las facturas y no de un papel viejo: si corrijo un gasto de
  enero, el reporte de enero cambia solo.
- **Lo único nuevo que se guarda son los topes**, porque son una decisión
  mía y no se pueden deducir de los movimientos. Cada tope dice «desde qué
  mes vale», como el precio de un menú: el nuevo rige desde hoy y los
  recibos viejos no cambian.
- **La base de datos solo suma.** Las reglas (qué mes se compara, cuándo
  estoy cerca del tope, qué consejo sale) viven en un solo archivo de
  Python que se puede probar sin internet ni base de datos.
- **La web solo dibuja.** Recibe los números listos y los muestra.
- **Los gráficos son barras hechas con la misma web**, sin instalar nada.
- **Se publica por partes.** Primero el núcleo, que nadie ve; después las
  pantallas. Antes de la parte que agrega la tabla hago una copia de
  seguridad.

---

## 2. Base de datos

### 2.1 Tabla nueva: `category_budgets`

| Columna | Tipo | Regla |
|---------|------|-------|
| `id` | UUID | clave primaria |
| `owner_id` | UUID | dueño; FK a `users` |
| `category_id` | UUID | FK compuesta `(category_id, owner_id)` → `categories (id, owner_id)` |
| `effective_from` | DATE | primer día del mes desde el que vale |
| `amount_cents` | BIGINT, admite nulo | tope en centavos; **nulo = sin tope desde ese mes** |
| `created_at`, `updated_at` | TIMESTAMPTZ | rastro interno |

Restricciones, para que la base frene un error del código:
- única `(owner_id, category_id, effective_from)`, que también sirve de
  índice;
- `amount_cents IS NULL OR amount_cents > 0`;
- `EXTRACT(DAY FROM effective_from) = 1`.

La FK compuesta impide poner un tope a la categoría de otro usuario,
igual que en `movements` (plan 001 §2.1).

### 2.2 Qué tope vale en un mes
El de la fila con el `effective_from` más reciente que no sea posterior a
ese mes. Si su monto es nulo, no hay tope.

Ejemplo con Alimentación:

| `effective_from` | `amount_cents` | Significa |
|------------------|----------------|-----------|
| 2027-01-01 | 40000000 | $ 400.000 en enero y febrero |
| 2027-03-01 | 20000000 | $ 200.000 desde marzo |
| 2027-06-01 | *nulo* | sin tope desde junio |

### 2.3 Cómo se escribe (RF-11)
`C` es el mes en curso. Cada operación es una sola transacción.

| Operación | Qué hace | Casos |
|-----------|----------|-------|
| Poner o cambiar | borra las filas posteriores a `C` y guarda el monto en `C` (crea la fila o la reemplaza) | CL-27, CL-28, CL-31 |
| Quitar | borra las filas posteriores a `C` y guarda nulo en `C` | CL-29 |
| Archivar la categoría | si tiene tope en `C`, guarda nulo en `C + 1` | CL-30 |
| Desarchivar | nada | CL-31 |
| Borrar la categoría | borra antes todas sus filas | CL-32 |

Una fila posterior a `C` solo puede venir de archivar. Por eso poner un
tope nuevo la borra: es lo que pide CL-31. Ninguna operación toca filas
anteriores a `C`, así que los meses terminados conservan su tope.

### 2.4 Migración 0006
- Solo crea esa tabla. No lee ni cambia ninguna existente (RNF-7).
- No hace falta cambiar `backup.py`: copia toda la base salvo los datos de
  `sessions`. Se agrega un test que copia y restaura un tope.
- Índices: el reporte usa `ix_movements_listing` (dueño y fecha). No se
  añade otro salvo que la medición de RNF-3 lo pida.

---

## 3. Cálculos (`domain/`, Python puro)

### 3.1 Piezas

| Archivo | Responsabilidad |
|---------|-----------------|
| `domain/months.py` | `Month`: año y mes, primer y último día, anterior, siguiente y lectura de `AAAA-MM` |
| `domain/ratios.py` | redondeo con enteros: porcentaje y promedio |
| `domain/budgets.py` | tope vigente de un mes y estado (bien, cerca, pasado) |
| `domain/reports.py` | arma el reporte y el detalle de una categoría |
| `domain/tips.py` | las seis reglas de consejos |
| `services/reports.py`, `services/budgets.py` | piden los datos y llaman al dominio |
| `db/repositories/reports.py`, `…/budgets.py` | consultas, siempre filtradas por dueño |

`domain/` no importa FastAPI ni SQLAlchemy (constitución, principio 8).

### 3.2 Qué se le pide a la base
Cuatro consultas por reporte, todas de lectura:

1. **Sumas por mes:** hasta el fin del mes elegido, agrupadas por mes,
   tipo, categoría y dirección del ajuste, con `SUM` y `COUNT`. Solo
   movimientos vigentes y sin transferencias.
2. **Mismos días del mes anterior:** la misma suma, del 1 al día de hoy.
   Solo si el mes elegido es el mes en curso.
3. **Categorías** del dueño, con las archivadas, y la fecha de inicio más
   antigua de sus cuentas.
4. **Topes** del dueño.

Se trae todo el historial **ya sumado**, no los movimientos: diez años son
unas 2.000 filas. Así, encontrar los 6 meses comparables más recientes es
una lista en Python, aunque haya meses vacíos en medio.

### 3.3 Redondeo exacto (RF-3)

```text
redondear(n, d):            # d > 0; la mitad se aleja de cero
    signo = -1 si n < 0, si no 1
    devolver signo * ((2*|n| + d) // (2*d))

porcentaje(parte, total)  = redondear(100 * parte, total)
promedio(suma, meses)     = redondear(suma, 100 * meses) * 100   # al peso
```

Solo hay enteros. `promedio` divide entre `100 * meses` para quedar en
pesos y multiplica por 100 para volver a centavos.

### 3.4 Meses comparables y promedio (RF-2, RF-9)

```text
comparable(mes) = mes terminó
              y mes.primer_día >= inicio_más_antiguo
              y hay algún gasto, ingreso o rendimiento vigente

usados = los últimos 6 comparables anteriores al mes elegido
si hay menos de 2: sin promedio; faltan = 2 - len(usados)
```

Las categorías sin movimientos en un mes usado suman cero, pero el mes sí
cuenta en la división (CL-13).

### 3.5 Comparación (RF-8)

```text
si anterior no es comparable: sin variación, con el motivo
si el mes elegido terminó:    completo contra completo
si es el mes en curso:        del 1 a hoy contra del 1 a
                              min(día de hoy, último día del anterior)
```

El motivo es `previous_incomplete` (empezó antes que mis cuentas o a mitad
de mes) o `previous_empty` (sin registros).

### 3.6 Topes (RF-12)
El estado se decide con centavos, nunca con el porcentaje (RF-3):

```text
gastado > tope              → over     (te pasaste)
gastado * 100 >= tope * 80  → near     (cerca del tope)
si no                       → on_track (vas bien)
```

El orden por porcentaje usado compara `a.gastado * b.tope` con
`b.gastado * a.tope`, también exacto.

### 3.7 Consejos (RF-13)
Cada regla es una función que devuelve cero o más consejos. Se recorren en
orden, se descarta la categoría que ya tenga uno y se cortan en 3.

| # | Código | Condición exacta (centavos) | Orden dentro de la regla |
|---|--------|-----------------------------|--------------------------|
| 1 | `budget_over` | estado `over` | mayor exceso |
| 2 | `budget_near` | mes en curso, estado `near` y 2 o más gastos vigentes | mayor porcentaje usado |
| 3 | `overspent_month` | mes terminado y gastos > ingresos | — |
| 4 | `above_average` | con `s` = suma de los `n` meses usados y `s > 0`: `10*n*gasto >= 13*s` y `n*gasto - s >= n*2000000` | mayor diferencia |
| 5 | `outgoing_adjustments` | ajustes de salida ≥ `2000000` | — |
| 6 | `month_saved` | mes terminado y ahorro > 0 | — |

Los empates van en orden alfabético. Los umbrales son constantes con
nombre en `tips.py`.

### 3.8 Ejemplo que se usará como prueba (RNF-1)
Datos inventados, en miles de pesos. Cuentas desde el 1 de enero de 2027;
hoy es **10 de marzo**.

| | Enero | Febrero | (del 1 al 10 de feb.) | Marzo |
|---|---|---|---|---|
| Salario | 2.000 | 2.000 | 2.000 | 2.000 |
| Rendimiento | 10 | 10 | — | — |
| Vivienda | 800 | 800 | 800 | 800 (1 gasto) |
| Alimentación | 300 | 350 | 120 | 180 (2 gastos) |
| Transporte | 100 | 120 | 40 | — |
| Ropa | — | 150 | — | — |
| Domicilios | — | — | — | 130 (2 gastos) |
| Transferencia a un bolsillo | 300 | — | — | — |
| Ajuste de salida | 45 | — | — | — |

Topes: Vivienda 800 y Alimentación 400 desde enero; en marzo,
Alimentación baja a 200 y Domicilios empieza en 100.

**Resultados esperados de marzo:**

| Qué | Valor | Cuenta |
|-----|-------|--------|
| Ingresos / gastos / ahorro | 2.000 / 1.110 / 890 | |
| Porcentaje ahorrado | 45 % | 44,5 → 45 |
| Gastos frente a los mismos días | + 150 (16 %) | 1.110 − 960 |
| Ahorro frente a los mismos días | − 150 | 890 − 1.040 |
| Gasto por categoría | Vivienda 72 %, Alimentación 16 %, Domicilios 12 % | |
| Bajó a cero | Transporte − 40 (−100 %) | |
| Promedio de gastos / ahorro | 1.310 / 700, con 2 meses | (1.200 + 1.420) / 2 |
| Topes | Domicilios 130 % (pasado por 30), Vivienda 100 % (cerca), Alimentación 90 % (cerca) | |
| Consejos | 1.º Domicilios, pasado por 30; 2.º Alimentación, 90 % y faltan 21 días | |

Vivienda está cerca del tope, pero con un solo gasto: no da consejo
(CL-48). Ropa tuvo gasto en febrero, pero después del día 10: no aparece
en la comparación de marzo.

**Febrero** (terminado): gastos + 220 (18 %) frente a enero; sin promedio,
falta 1 mes; un consejo: «Ahorraste el 29 %».
**Enero:** sin comparación; dos consejos: ajustes de salida por 45 y
«Ahorraste el 40 %».

---

## 4. API

Todas las rutas exigen sesión, filtran por dueño y responden los errores
con el formato de siempre (plan 001 §4.4).

| Método y ruta | Para qué | Errores |
|---------------|----------|---------|
| `GET /api/v1/reports/{month}` | reporte del mes (`2027-03`) | 422 |
| `GET /api/v1/reports/{month}/categories/{category_id}` | detalle de una categoría | 404, 422 |
| `PUT /api/v1/categories/{category_id}/budget` | poner o cambiar el tope desde el mes en curso | 404, 409, 422 |
| `DELETE /api/v1/categories/{category_id}/budget` | quitarlo desde el mes en curso; repetirlo no es un error | 404 |
| `GET /api/v1/balances?date=2027-01-15` | saldos al terminar ese día | 422 |

### 4.1 Respuesta del reporte (recortada, con el ejemplo de §3.8)

```json
{
  "month": "2027-03",
  "first_month": "2027-01",
  "status": "in_progress",
  "date_from": "2027-03-01",
  "date_to": "2027-03-10",
  "has_records": true,
  "totals": {
    "income_cents": 200000000, "yield_cents": 0,
    "expense_cents": 111000000, "savings_cents": 89000000,
    "savings_percent": 45
  },
  "adjustments": { "in_cents": 0, "out_cents": 0 },
  "comparison": {
    "date_from": "2027-02-01", "date_to": "2027-02-10", "same_days": true,
    "income": { "delta_cents": 0, "percent": 0 },
    "expense": { "delta_cents": 15000000, "percent": 16 },
    "savings": { "delta_cents": -15000000, "percent": null }
  },
  "no_comparison_reason": null,
  "average": {
    "months_used": 2, "months_missing": 0,
    "income_cents": 201000000, "expense_cents": 131000000,
    "savings_cents": 70000000
  },
  "expenses": [
    { "category_id": "…", "name": "Domicilios", "archived": false,
      "amount_cents": 13000000, "share_percent": 12,
      "change": { "delta_cents": 13000000, "percent": null },
      "average_cents": 0 }
  ],
  "incomes": [],
  "budgets": {
    "items": [
      { "category_id": "…", "name": "Domicilios", "archived": false,
        "spent_cents": 13000000, "limit_cents": 10000000,
        "used_percent": 130, "remaining_cents": -3000000,
        "status": "over" }
    ],
    "limit_cents": 110000000, "spent_cents": 111000000,
    "unbudgeted_cents": 0
  },
  "evolution": [
    { "month": "2027-01", "status": "complete",
      "income_cents": 201000000, "expense_cents": 120000000,
      "savings_cents": 81000000 }
  ],
  "tips": [
    { "code": "budget_over", "category_id": "…", "name": "Domicilios",
      "amount_cents": 3000000, "percent": null, "days_left": null },
    { "code": "budget_near", "category_id": "…", "name": "Alimentación",
      "amount_cents": null, "percent": 90, "days_left": 21 }
  ]
}
```

- `status` de un mes: `complete`, `in_progress`, `incomplete` (empezó
  antes que mis cuentas) o `no_records`. Si cumple varios, gana el primero
  de: en curso, incompleto, sin registros.
- `expenses` incluye las categorías que bajaron a cero, al final.
- **Los consejos viajan como código y datos, no como frase.** El formato de
  pesos vive en la web (constitución, principio 2), así que la web arma el
  texto. `days_left: 0` significa «es el último día».

### 4.2 Detalle de una categoría
Devuelve `category` (id, nombre, clase, archivada), `status` y fechas del
mes, `amount_cents`, `share_percent`, `change` con su `comparison`,
`average`, `budget` (o nulo) y `evolution` con el total de cada mes. Los
movimientos **no** van aquí: la web los pide a `GET /movements` con el mes
y la categoría, que ya da el orden y la paginación correctos.

### 4.3 Saldos a una fecha (RF-15)
- `date` es opcional. Sin él, la respuesta es la de hoy, sin cambios para
  la app ya publicada.
- `balances_for_owner` recibe un `until` opcional que agrega
  `date <= until` a las dos ramas de la suma (previsto en plan 001 §3.1).
- El servicio deja por fuera las cuentas con inicio posterior y las cuenta
  en un campo nuevo, `accounts_not_started`.
- Una fecha futura responde `422` con `date_in_future`.

### 4.4 Mensajes nuevos del catálogo
- `month_invalid`: «Debe ser un mes válido con formato AAAA-MM.»
- `month_in_future`: «Ese mes todavía no ha llegado.»
- `budget_only_for_expense`: «Solo las categorías de gasto pueden tener
  tope.»

Un tope en una categoría archivada usa `category_archived`, que ya existe.

---

## 5. Web

### 5.1 Pantallas

| Ruta | Pantalla | RF |
|------|----------|----|
| `/reportes` | `ReportScreen`: selector, resumen, consejos, topes, categorías y evolución | RF-4 a RF-6, RF-8 a RF-10, RF-12, RF-13 |
| `/reportes/:month/categorias/:id` | `CategoryReportScreen` | RF-7 |
| *(diálogo)* | `BudgetDialog`: poner, cambiar o quitar un tope | RF-11 |
| `/cuentas/en-una-fecha` | `PastBalancesScreen` | RF-15 |

- La pestaña es una línea en `app/nav.ts`, entre Cuentas y Más. La barra ya
  está probada con cinco pestañas (002, P-13).
- El mes elegido vive en memoria, en un `ReportMonthProvider` igual a
  `filtersStore`: sobrevive al cambio de pestaña y se olvida al cerrar
  sesión. El detalle lleva el mes en la dirección, así que «atrás» y
  recargar funcionan.
- Los saldos pasados tienen pantalla propia. Así nunca se confunden con los
  de hoy en la pestaña Cuentas.

### 5.2 Orden de la pantalla Reportes
1. Selector de mes, con «1 al 10 de marzo» si no ha terminado.
2. Resumen: ingresos, gastos y ahorro, cada uno con su variación.
3. Consejos.
4. Topes.
5. Gastos por categoría, e ingresos por categoría.
6. Evolución y promedios.
7. Ajustes, si los hay.

Primero lo que se entiende en segundos; lo que pide calma, abajo.

### 5.3 Gráficos sin librería

**Gastos por categoría: barras horizontales.** Cada renglón lleva nombre,
monto, porcentaje y una barra proporcional a la categoría mayor. Un solo
color: el nombre identifica la categoría, no el color. Un gráfico de torta
obligaría a distinguir hasta 12 colores a 360 px.

**Evolución: columnas por mes.** Hasta 6 meses, con dos franjas:
- arriba, ingresos y gastos, uno junto al otro. Uno va lleno y el otro con
  trama, para no depender del color;
- abajo, el ahorro, desde una línea de cero: hacia arriba si es positivo y
  hacia abajo si es negativo.

Cada mes es un botón de al menos 44 px. A 360 px quedan unos 54 px por
mes. Al tocarlo se ven sus cifras y «Abrir este mes».

**Accesibilidad:** las barras se ocultan al lector de pantalla, que recibe
una tabla con las mismas cifras (RNF-5). Los meses no comparables llevan
su etiqueta escrita. El alto de una barra es solo visual: es el único
lugar donde la web divide, y nunca se muestra como cifra.

### 5.4 Datos
- Tres consultas nuevas en `api/queries.ts`: `report`, `categoryReport` y
  `pastBalances`.
- Se vuelven a pedir al guardar, corregir o anular un movimiento, al
  administrar una cuenta o una categoría y al cambiar un tope.
- Los textos de los consejos van en `lib/messages.ts` y los de meses
  («enero de 2027», «1 al 10 de marzo») en `lib/dates.ts`.

### 5.5 Inicio (RF-14)
- `TotalsList` recibe el nombre del último renglón: «Ahorro» en Inicio y
  «Neto» en Movimientos, donde los filtros pueden no ser un mes.
- El consejo sale del reporte del mes en curso, con una consulta aparte. Si
  falla, no aparece y el resto de Inicio sigue igual: no entra en el aviso
  de carga de la pantalla.

### 5.6 Poner un tope
Usa el campo de monto de siempre, con su botón «,». El diálogo sigue el
patrón de `AdjustDialog`: no se envía dos veces, conserva lo escrito si
falla y avisa si no se sabe si se guardó. Solo se ofrece en el mes en
curso.

---

## 6. Dependencias
**Ninguna nueva**, ni en el backend ni en la web.

| Opción descartada | Por qué |
|-------------------|---------|
| Recharts, Chart.js u otra librería | Son dos gráficos de barras. Una librería aumentaría bastante lo que se descarga en el celular (hoy unos 520 kB sin comprimir) y habría que adaptarla a los temas y a la accesibilidad |
| pandas en el backend | Sumar unas 2.000 filas no lo necesita, y Render gratis tiene poca memoria. Tiene sentido en la 008 |

Si la 008 necesita gráficos más complejos, se reconsidera allí.

---

## 7. Pruebas

| Nivel | Qué comprueba |
|-------|---------------|
| **Unitarias** (`tests/unit/`) | redondeo, meses, comparables, comparación, topes y cada regla de consejos en su borde exacto (un centavo antes y uno después) |
| **Escenario** (`tests/scenarios/test_reports.py`) | el ejemplo de §3.8, registrado por la API, con sus valores escritos a mano (RNF-1) |
| **Integración** | rutas, errores, topes en el tiempo, archivar y borrar categorías, saldos a una fecha |
| **Coherencia** (RNF-2) | con movimientos al azar de semilla fija: reporte = totales del listado, suma de categorías = total, y saldos con fecha de hoy = saldos actuales |
| **Aislamiento** (RNF-4) | cada ruta nueva con dos usuarios, en `test_isolation.py` |
| **Migración** (RNF-7) | de 0005 a 0006 con datos: las filas existentes quedan idénticas |
| **Copia de seguridad** | un tope se copia y se restaura |
| **Rendimiento** (RNF-3) | p95 < 300 ms con 10.000 movimientos, en local, como en la 001 |
| **Componentes** (Vitest) | cada pantalla con respuestas simuladas: primer mes, mes vacío, mes en curso, sin topes, error |
| **E2E** (Playwright) | poner un tope, registrar un gasto que lo supera y ver el consejo; el registro en 3 toques sigue igual |
| **Accesibilidad** | axe en los dos temas y sin desplazamiento horizontal a 360 px en las pantallas nuevas |

**Trazabilidad:** los casos se nombran `test_s003_cl_<n>_` en el backend y
`S003 CL-<n>:` en la web. `traceability.test.ts` se amplía para exigir los
49 de esta spec, sin cambiar lo que ya exige para la 002.

**Revisión manual** (`docs/review-003.md`), corta a propósito:

| # | Qué se revisa |
|---|---------------|
| P-1 | Tras la migración, el saldo total y el número de movimientos son los mismos de antes. Se anota solo «cumple» |
| P-2 | Los gráficos se entienden de un vistazo en mi iPhone, en los dos temas |
| P-3 | Los consejos describen hechos, sin juzgar ni inventar causas |

---

## 8. Publicación

La base publicada tiene datos reales, así que el orden importa:

1. **Antes de fusionar la fase 1**, que trae la migración, el propietario
   hace una copia y la comprueba con `backup.py check` (docs/deploy.md).
2. Al fusionar, Render aplica la migración al arrancar. Si falla, el núcleo
   nuevo no arranca y la base queda como estaba: PostgreSQL deshace la
   migración completa.
3. El propietario hace P-1: una segunda copia, cuyo resumen de `check` debe
   ser igual al de la primera, salvo el número de la migración. La app no
   muestra cuántos movimientos hay; ese resumen sí.

**Volver atrás:** el núcleo anterior funciona con la tabla nueva, porque no
la usa. Basta revertir el código; no hay que deshacer la migración ni
restaurar la copia.

**La web y el núcleo no se publican a la vez:** Vercel suele terminar antes
que Render. Por eso cada ruta se publica en una fase **anterior** a la
pantalla que la usa.

---

## 9. Fases

El detalle está en [tasks.md](tasks.md). Cada fase es una rama, un PR en verde y una
versión que funciona.

| Fase | Contenido | Qué se nota en el celular |
|------|-----------|---------------------------|
| 1. Cálculos y topes | dominio, migración 0006 y servicios | Nada |
| 2. API | rutas de reportes, topes y saldos a una fecha; aislamiento, escenario y rendimiento | Nada |
| 3. Reportes | pestaña, resumen, categorías, detalle, comparación y evolución | Pestaña Reportes (0.3.0) |
| 4. Topes y consejos | diálogo, lista de topes, consejos e Inicio | Topes y consejos (0.4.0) |
| 5. Saldos pasados y cierre | pantalla de saldos a una fecha, E2E, accesibilidad y revisión | Saldos en una fecha (0.5.0) |

---

## 10. Decisiones técnicas

| # | Decisión | Alternativa descartada |
|---|----------|------------------------|
| DT-1 | El reporte se calcula en cada consulta | Guardar resúmenes por mes: más rápido, pero habría que actualizarlos en cada corrección y podrían descuadrarse |
| DT-2 | La base suma y el dominio decide | Todo en SQL: difícil de leer y de probar en los bordes |
| DT-3 | Una sola respuesta con todo el reporte | Una ruta por sección: más peticiones por 4G y cifras de momentos distintos |
| DT-4 | Topes como filas «desde tal mes» | Un tope por mes: habría que copiarlos cada mes con una tarea programada |
| DT-5 | Los consejos viajan como código y datos | Que el núcleo envíe la frase: tendría que formatear pesos |
| DT-6 | Gráficos propios con HTML y CSS | Una librería (sección 6) |

---

## 11. Precisiones a la spec

Detalles que la spec no dice, aprobados el 2027-01-02:

- **A-1. Consejo 4 con promedio cero.** Si nunca gasté en una categoría, no
  hay un hábito con qué comparar: no sale el consejo «más que tu
  promedio».
- **A-2. El renglón de rendimientos no se abre.** No es una categoría; sus
  movimientos se ven en Movimientos, filtrando por tipo.
- **A-3. Ahorro menor al 0,5 %.** El consejo 6 dice «menos del 1 %» y no
  «el 0 %».
- **A-4. Quitar un tope sí se permite en una categoría archivada.** Lo que
  se rechaza es ponerlo o cambiarlo.
- **A-5. Pedir un mes anterior al primero** responde un reporte sin
  registros, no un error. La web nunca lo ofrece.

---

## 12. Riesgos

| # | Riesgo | Impacto | Respuesta |
|---|--------|---------|-----------|
| R-1 | La migración falla o daña datos reales | Alto | Solo crea una tabla; copia comprobada antes (§8) y test de migración con datos |
| R-2 | Una cifra equivocada pasa inadvertida | Alto | Valores a mano (§3.8) y coherencia con el listado (RNF-2) |
| R-3 | El reporte se vuelve lento en Render gratis, que es más lento que mi computador | Medio | Una suma agrupada y pocas consultas; RNF-3 deja margen. Si se nota, se mide antes de optimizar |
| R-4 | Los primeros meses la pantalla se ve vacía | Medio | Textos que dicen qué falta y cuándo aparecerá (CL-3, CL-11) |
| R-5 | Cinco pestañas a 360 px quedan apretadas | Bajo | Ya probado con 44 px; se repite en E2E con la pestaña real |
| R-6 | Los consejos cansan o no ayudan | Bajo | Máximo 3, uno en Inicio; los umbrales están en un solo lugar y se ajustan cambiando la spec |
| R-7 | Un tope con fecha de mes se calcula en otra zona horaria | Bajo | El mes en curso sale del reloj de Bogotá, que las pruebas pueden fijar |

---

## 13. Trazabilidad

| Requisito | Dónde | Casos límite |
|-----------|-------|--------------|
| RF-1 Qué cuenta | §3.2 | CL-1, CL-2, CL-20 a CL-22, CL-38 |
| RF-2 Comparables | §3.4 | CL-8 a CL-10 |
| RF-3 Redondeo | §3.3 | CL-14, CL-18, CL-23, CL-25 |
| RF-4 Pestaña y mes | §5.1 | CL-38, CL-45 |
| RF-5 Resumen | §4.1, §5.2 | CL-1, CL-2 |
| RF-6 Categorías | §4.1, §5.3 | CL-17 a CL-20 |
| RF-7 Detalle | §4.2, §5.1 | CL-44, CL-46 |
| RF-8 Variación | §3.5 | CL-3, CL-5 a CL-9, CL-15, CL-16 |
| RF-9 Promedio | §3.4 | CL-3, CL-11 a CL-14 |
| RF-10 Evolución | §4.1, §5.3 | CL-10 |
| RF-11 Poner topes | §2.1 a §2.3, §5.6 | CL-26 a CL-32, CL-44 |
| RF-12 Presupuesto | §3.6 | CL-23 a CL-25, CL-33, CL-48 |
| RF-13 Consejos | §3.7 | CL-34 a CL-37, CL-48, CL-49 |
| RF-14 Inicio | §5.5 | CL-33 |
| RF-15 Saldos pasados | §4.3, §5.1 | CL-39 a CL-43 |
| RF-16 Sin datos | §5.2, §7 | CL-4 |
| RNF-1 Exactitud | §3.3, §3.8 | |
| RNF-2 Coherencia | §7 | |
| RNF-3 Rendimiento | §3.2, §7 | |
| RNF-4 Aislamiento | §2.1, §7 | CL-44 |
| RNF-5 Accesibilidad | §5.3, §7 | |
| RNF-6 Mobile-first | §5.3, §7 | CL-47 |
| RNF-7 Datos reales | §2.4, §8 | |
| RNF-8 Verificabilidad | §7 | |
