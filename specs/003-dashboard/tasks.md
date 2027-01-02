# Tareas 003 — Dashboard y reportes

- **Spec:** [spec.md](spec.md) · **Plan:** [plan.md](plan.md)
- **Estado:** En revisión; queda aprobado al fusionar el pull request de
  los documentos
- **Fecha:** 2027-01-02

## Cómo usar este archivo

1. **Una rama por fase (regla 8 de AGENTS.md).** Al empezar una fase se
   crea su rama desde `main` actualizado, con el nombre que indica la
   fase.
2. **Una tarea a la vez, en orden.** Una tarea solo empieza cuando todas
   sus dependencias están marcadas `[x]` (regla 4).
3. **Tests primero.** Se escribe el test de «Tests primero:», se comprueba
   que falla, se escribe el código mínimo que lo hace pasar y, al final, se
   refactoriza (regla 3).
4. **Hecho cuando.** Se cumple la línea «Hecho cuando:» y, además, pasa lo
   de la parte que se tocó:
   - **backend** (desde `backend/`): `uv run pytest --cov=finanzas
     --cov-fail-under=90` y `uv run ruff check . && uv run ruff format
     --check .`;
   - **frontend** (desde `frontend/`): `npm run lint`, `npm run typecheck`
     y `npm test`.
5. **Commit propio.** Se marca la casilla `[x]` y se hace un commit en la
   rama de la fase con el mensaje indicado. Después se detiene el trabajo
   para revisión.
6. **Fusión solo en verde.** La última tarea de cada fase abre un pull
   request. **Tú** lo fusionas en GitHub solo si la CI está en verde.
   `main` se publica sola, así que nunca recibe código directo.
7. **Si la tarea necesita algo que la spec o el plan no dicen**, no se
   improvisa: se propone el cambio primero (regla 5).

**Tamaño:** cada tarea está cortada para 20–30 minutos. Si una resulta más
grande, se detiene y se divide.

**Nombres de tests (plan §7).** Los casos límite de esta spec usan un
prefijo propio, para no chocar con los de la 001 y la 002:
- **backend:** funciones `test_s003_cl_<n>_…`;
- **web:** títulos que empiezan por `S003 CL-<n>:`.

**Datos.** Todas las pruebas usan datos sintéticos. Desde el 1 de enero de
2027 la base publicada tiene datos reales: **ninguna tarea la consulta ni
prueba contra ella**. Las copias de seguridad las haces tú.

**Quién hace qué.** Las tareas marcadas **(tú)** necesitan tu mano: la
copia de seguridad, las fusiones y la revisión en el iPhone.

| Fase | Tareas | Versión |
|------|--------|---------|
| 1. Cálculos y topes | T1 a T17 | sin cambios visibles |
| 2. API | T18 a T27 | sin cambios visibles |
| 3. Reportes | T28 a T41 | 0.3.0 |
| 4. Topes y consejos | T42 a T51 | 0.4.0 |
| 5. Saldos pasados y cierre | T52 a T58 | 0.5.0 |

---

## Fase 1 — Cálculos y topes

**Rama:** `003-fase-1-calculos`

- [ ] **T1 · El mes como pieza propia**
  - **Cubre:** RF-1, RF-4, CL-38 · Plan §3.1 (`domain/months.py`)
  - **Depende de:** —
  - **Tests primero:** `tests/unit/test_months.py`:
    - lee «2027-03» y rechaza «2027-13», «2027-3», «03-2027» y «marzo»;
    - primer y último día, con febrero de 28 y de 29 días;
    - anterior y siguiente, también al cruzar de año;
    - dos meses se pueden comparar y ordenar;
    - `test_s003_cl_38_current_month_is_the_one_of_bogota`: con el reloj en
      `2027-02-01T03:00Z`, el mes en curso es enero.
  - **Hecho cuando:** el test pasa y `domain/months.py` no importa FastAPI
    ni SQLAlchemy.
  - **En simple:** le enseñamos al núcleo qué es «un mes»: dónde empieza,
    dónde termina y cuál viene después.
  - **Commit:** `feat(003): T1 mes calendario`

- [ ] **T2 · Redondeo exacto**
  - **Cubre:** RF-3, RNF-1, CL-14, CL-18 · Plan §3.3 (`domain/ratios.py`)
  - **Depende de:** T1
  - **Tests primero:** `tests/unit/test_ratios.py`:
    - 12,5 % → 13 y −12,5 % → −13;
    - montos cercanos al límite técnico dan el valor exacto;
    - `test_s003_cl_14_…`: $ 10.000, $ 10.000 y $ 10.001 promedian
      $ 10.000;
    - `test_s003_cl_18_…`: tres partes iguales dan 33 cada una.
  - **Hecho cuando:** el test pasa y el archivo no usa `float` ni `/`.
  - **En simple:** la regla para redondear, hecha solo con números
    enteros, para que nunca se pierda un centavo por el camino.
  - **Commit:** `feat(003): T2 porcentajes y promedios exactos`

- [ ] **T3 · Tope vigente y su estado**
  - **Cubre:** RF-3, RF-12, CL-23, CL-24, CL-25 · Plan §2.2, §3.6
    (`domain/budgets.py`)
  - **Depende de:** T2
  - **Tests primero:** `tests/unit/test_budget_rules.py`:
    - la tabla de Alimentación de §2.2: el tope de enero, febrero, marzo,
      mayo y junio (sin tope);
    - `test_s003_cl_23_…`: `8000000` de `10000000` es `near` y `7999999`
      es `on_track`;
    - `test_s003_cl_24_…`: igual al tope es `near` y quedan 0;
    - `test_s003_cl_25_…`: un centavo más es `over`;
    - el orden es por porcentaje usado exacto; los empates, por nombre.
  - **Hecho cuando:** el test pasa y el estado se decide con centavos.
  - **En simple:** la regla que dice «vas bien», «cerca del tope» o «te
    pasaste», y cuál tope valía en cada mes.
  - **Commit:** `feat(003): T3 tope vigente y estado`

- [ ] **T4 · Meses comparables y promedio**
  - **Cubre:** RF-2, RF-9, CL-8, CL-9, CL-10, CL-11, CL-12, CL-13 · Plan
    §3.4 (`domain/reports.py`)
  - **Depende de:** T2
  - **Tests primero:** `tests/unit/test_report_rules.py`:
    - `test_s003_cl_8_…` y `test_s003_cl_9_…`: enero no es comparable si la
      primera cuenta empieza el 10, y sí lo es si empieza el 1;
    - `test_s003_cl_10_…`: un mes sin registros no entra en el promedio;
    - `test_s003_cl_11_…`: con 1 mes no hay promedio y falta 1;
    - `test_s003_cl_12_…`: con 8 meses usa los 6 más recientes;
    - `test_s003_cl_13_…`: $ 90.000 en uno de 3 meses promedia $ 30.000;
    - un mes solo con transferencias y ajustes no es comparable.
  - **Hecho cuando:** el test pasa.
  - **En simple:** decidimos qué meses son «justos» para comparar. Un mes a
    medias no cuenta, porque haría parecer que gastaste menos.
  - **Commit:** `feat(003): T4 meses comparables y promedio`

- [ ] **T5 · Comparación con el mes anterior**
  - **Cubre:** RF-8, CL-5, CL-6, CL-7, CL-15, CL-16 · Plan §3.5
    (`domain/reports.py`)
  - **Depende de:** T4
  - **Tests primero:** `tests/unit/test_report_rules.py`:
    - `test_s003_cl_5_…`: el 10 de marzo se compara con el 1 al 10 de
      febrero;
    - `test_s003_cl_6_…`: el 31 de marzo, con el 1 al 28 de febrero;
    - `test_s003_cl_7_…`: marzo terminado, con febrero completo;
    - `test_s003_cl_15_…` y `test_s003_cl_16_…`: de $ 0 a $ 50.000 no hay
      porcentaje; de $ 50.000 a $ 0 es −100 %;
    - el ahorro nunca lleva porcentaje;
    - el motivo es `previous_incomplete` o `previous_empty`.
  - **Hecho cuando:** el test pasa.
  - **En simple:** si vas por el día 10, te comparas con los primeros 10
    días del mes pasado, no con el mes entero.
  - **Commit:** `feat(003): T5 comparación con el mes anterior`

- [ ] **T6 · Resumen y categorías del mes**
  - **Cubre:** RF-1, RF-5, RF-6, RF-12, CL-1, CL-2, CL-4, CL-17, CL-19 ·
    Plan §3.1, §4.1 (`domain/reports.py`)
  - **Depende de:** T3, T5
  - **Tests primero:** `tests/unit/test_month_report.py`:
    - `test_s003_cl_1_…`: los valores exactos del caso, con el ajuste
      aparte;
    - `test_s003_cl_2_…`: sin ingresos, ahorro negativo y sin porcentaje;
    - `test_s003_cl_4_…`: solo transferencias y ajustes da
      `has_records: false`;
    - `test_s003_cl_17_…`: los empates van en orden alfabético, sin mirar
      tildes ni mayúsculas;
    - `test_s003_cl_19_…`: la categoría archivada aparece marcada;
    - las categorías que bajaron a cero van al final;
    - suma de topes, gastado en ellos y gastado sin tope.
  - **Hecho cuando:** el test pasa.
  - **En simple:** aquí se arma la hoja del mes: lo que entró, lo que salió
    y en qué se fue.
  - **Commit:** `feat(003): T6 resumen y categorías del mes`

- [ ] **T7 · Evolución y detalle de una categoría**
  - **Cubre:** RF-7, RF-10, CL-10 · Plan §4.1, §4.2 (`domain/reports.py`)
  - **Depende de:** T6
  - **Tests primero:** `tests/unit/test_month_report.py`:
    - la evolución trae el mes elegido y los 5 anteriores, sin pasar del
      primer mes;
    - el estado de cada mes: `complete`, `in_progress`, `incomplete` o
      `no_records`, y cuál gana si cumple varios;
    - el detalle trae total, comparación, promedio, tope y el total de la
      categoría en cada mes;
    - una categoría de ingreso no trae tope.
  - **Hecho cuando:** el test pasa.
  - **En simple:** los últimos 6 meses puestos en fila, para todo y para
    una sola categoría.
  - **Commit:** `feat(003): T7 evolución y detalle de categoría`

- [ ] **T8 · Consejos 1 a 3**
  - **Cubre:** RF-13, CL-37, CL-48, CL-49 · Plan §3.7 (`domain/tips.py`)
  - **Depende de:** T6
  - **Tests primero:** `tests/unit/test_tips.py`:
    - tope superado, con el mayor exceso primero;
    - cerca del tope, con el mayor porcentaje primero;
    - `test_s003_cl_48_…`: con 1 gasto no hay consejo y con 2 sí;
    - `test_s003_cl_49_…`: el último día da `days_left: 0` y el anterior,
      `1`;
    - mes terminado con gastos mayores que los ingresos;
    - `test_s003_cl_37_…`: en el mes en curso ese consejo no sale.
  - **Hecho cuando:** el test pasa.
  - **En simple:** los tres primeros avisos: te pasaste del tope, estás
    cerca, o gastaste más de lo que entró.
  - **Commit:** `feat(003): T8 consejos de topes y de mes en rojo`

- [ ] **T9 · Consejos 4 a 6, orden y límite**
  - **Cubre:** RF-13, CL-34, CL-35, CL-36 · Plan §3.7, §11 (A-1)
  - **Depende de:** T8
  - **Tests primero:** `tests/unit/test_tips.py`:
    - más que el promedio: exactamente 30 % y $ 20.000 sí; un centavo menos
      en cualquiera de los dos, no;
    - con promedio cero no sale (A-1);
    - ajustes de salida: `2000000` sí y `1999999` no;
    - ahorro de un mes terminado;
    - `test_s003_cl_34_…`: un solo consejo por categoría;
    - `test_s003_cl_35_…`: de cinco se muestran los 3 más importantes;
    - `test_s003_cl_36_…`: 50 % pero $ 5.000 no da consejo.
  - **Hecho cuando:** el test pasa y los umbrales son constantes con
    nombre.
  - **En simple:** los otros tres avisos, y la regla de mostrar máximo 3
    para no cansarte.
  - **Commit:** `feat(003): T9 consejos de promedio, ajustes y ahorro`

- [ ] **T10 · Tabla de topes y migración 0006**
  - **Cubre:** RF-11, RNF-4, RNF-7 · Plan §2.1, §2.4
  - **Depende de:** T3
  - **Tests primero:** `tests/integration/test_schema_budgets.py`, contra
    la base de pruebas:
    - rechaza un monto de cero o negativo y admite nulo;
    - rechaza un `effective_from` que no sea día 1;
    - rechaza dos filas de la misma categoría y mes;
    - rechaza un tope en la categoría de otro usuario.
  - **Hecho cuando:** el test pasa, la migración sube y baja, y el test que
    compara modelos y migraciones sigue en verde.
  - **En simple:** creamos el cajón donde se guardarán tus topes. La base
    misma rechaza lo que no tenga sentido, aunque el código se equivoque.
  - **Commit:** `feat(003): T10 tabla de topes`

- [ ] **T11 · Tus datos no cambian, y los topes se respaldan**
  - **Cubre:** RNF-7 · Plan §2.4, §7, R-1
  - **Depende de:** T10
  - **Tests primero:**
    - `tests/integration/test_migrations.py`: con cuentas, categorías y
      movimientos sintéticos en la 0005, pasar a la 0006 deja todas las
      filas idénticas;
    - `tests/integration/test_backup.py`: un tope se copia y se restaura.
  - **Hecho cuando:** los dos tests pasan sin cambiar `backup.py`.
  - **En simple:** antes de tocar tu base real, comprobamos con una de
    mentira que agregar el cajón no mueve nada de lo que ya había.
  - **Commit:** `test(003): T11 migración y copia con topes`

- [ ] **T12 · Poner, cambiar y quitar un tope**
  - **Cubre:** RF-11, RNF-4, CL-26, CL-27, CL-28, CL-29, CL-44 · Plan §2.3,
    §11 (A-4) (`services/budgets.py`, `db/repositories/budgets.py`)
  - **Depende de:** T10
  - **Tests primero:** `tests/integration/test_budgets_service.py`:
    - `test_s003_cl_26_…`: rechaza $ 0, negativo y categoría de ingreso;
    - `test_s003_cl_27_…`, `test_s003_cl_28_…` y `test_s003_cl_29_…`:
      cambiar o quitar en marzo no toca enero ni febrero;
    - en una categoría archivada se rechaza ponerlo y se permite quitarlo
      (A-4);
    - la categoría de otro usuario no existe, ni para poner ni para quitar.
  - **Hecho cuando:** el test pasa y cada operación es una sola
    transacción.
  - **En simple:** como el precio de un menú: el nuevo vale desde este mes
    y los recibos viejos no cambian.
  - **Commit:** `feat(003): T12 poner y quitar topes`

- [ ] **T13 · Archivar y borrar una categoría con tope**
  - **Cubre:** RF-11, CL-30, CL-31, CL-32 · Plan §2.3
    (`services/categories.py`)
  - **Depende de:** T12
  - **Tests primero:** `tests/integration/test_budgets_service.py`:
    - `test_s003_cl_30_…`: archivada en marzo, marzo conserva el tope y
      abril no;
    - `test_s003_cl_31_…`: archivar, desarchivar y poner uno nuevo vale
      también en abril;
    - `test_s003_cl_32_…`: se borra con su tope si no tiene movimientos;
    - archivar una categoría sin tope no crea ninguna fila.
  - **Hecho cuando:** el test pasa y los de categorías de la 001 no
    cambian.
  - **En simple:** si guardas una categoría, su tope termina con el mes. Si
    la borras, se va con ella.
  - **Commit:** `feat(003): T13 topes al archivar y borrar categorías`

- [ ] **T14 · Consultas del reporte**
  - **Cubre:** RF-1, RNF-4 · Plan §3.2 (`db/repositories/reports.py`)
  - **Depende de:** T4
  - **Tests primero:** `tests/integration/test_report_queries.py`:
    - sumas y conteos por mes, tipo, categoría y dirección del ajuste;
    - no trae anulados, transferencias ni meses posteriores al elegido;
    - la suma de los mismos días se corta en el día pedido;
    - la fecha de inicio más antigua, también si esa cuenta está archivada;
    - con dos usuarios, cada uno recibe solo lo suyo.
  - **Hecho cuando:** el test pasa y todas las consultas filtran por dueño.
  - **En simple:** le pedimos a la base que entregue todo ya sumado, en
    lugar de traer miles de movimientos uno por uno.
  - **Commit:** `feat(003): T14 consultas del reporte`

- [ ] **T15 · Servicio de reportes**
  - **Cubre:** RF-1, RF-5, RF-7, CL-3, CL-20, CL-21, CL-22 · Plan §3.1, §3.2
    (`services/reports.py`)
  - **Depende de:** T7, T9, T13, T14
  - **Tests primero:** `tests/integration/test_reports_service.py`:
    - `test_s003_cl_3_…`: el primer mes trae resumen, y dice por qué no
      hay comparación ni promedio;
    - `test_s003_cl_20_…`: renombrar una categoría cambia el nombre en
      todos los meses;
    - `test_s003_cl_21_…`: pasar un gasto de enero a febrero cambia los dos
      reportes;
    - `test_s003_cl_22_…`: anular un gasto de un mes terminado cambia ese
      mes y el promedio;
    - un mes anterior al primero da un reporte sin registros (A-5).
  - **Hecho cuando:** el test pasa. El servicio solo pide datos y llama al
    dominio.
  - **En simple:** unimos las piezas: la base entrega las sumas y las
    reglas arman tu reporte.
  - **Commit:** `feat(003): T15 servicio de reportes`

- [ ] **T16 · Copia de seguridad antes de publicar (tú)**
  - **Cubre:** RNF-7 · Plan §8
  - **Depende de:** T11
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - existe `docs/review-003.md` con P-1 a P-3, sin ningún dato real;
    - tú hiciste una copia con `backup.py create` y la comprobaste con
      `backup.py check`, el mismo día de la fusión;
    - guardaste **para ti** el resumen de `check`. No va en el repo ni en
      el chat;
    - no registras nada entre esta copia y la comprobación P-1 de T17, para
      que los dos resúmenes se puedan comparar.
  - **En simple:** antes de una mudanza se toma una foto de la casa. Si
    algo sale mal, sabemos exactamente cómo estaba.
  - **Commit:** `docs(003): T16 guía de revisión de la 003`

- [ ] **T17 · Fusionar la fase 1 (tú)**
  - **Cubre:** RNF-7 · Plan §8 · AGENTS.md regla 8
  - **Depende de:** T1 a T16
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - hay un PR con T1–T16 y la CI está en verde;
    - la copia de T16 está comprobada y tú lo fusionaste;
    - Render quedó en Live;
    - P-1 cumple: haces una segunda copia y su resumen de `check` es igual
      al de T16, salvo «Migraciones», que pasa de `0005` a `0006`. El saldo
      total de la app también es el mismo. El resultado se escribe en la
      rama de la fase 2.
  - **En simple:** la tabla nueva llega a tu base real. En el celular no se
    nota nada, y eso es justo lo que comprobamos.
  - **Commit:** no aplica.

---

## Fase 2 — API

**Rama:** `003-fase-2-api`

- [ ] **T18 · Ruta del reporte**
  - **Cubre:** RF-4, RF-5, RF-6, RF-12, RF-16, CL-45 · Plan §4.1, §4.4
  - **Depende de:** T17
  - **Tests primero:** `tests/integration/test_reports_api.py`:
    - `GET /reports/2027-03` responde con la forma de §4.1;
    - `test_s003_cl_45_…`: un mes futuro o mal escrito responde `422` con
      el mensaje en español del catálogo;
    - un mes anterior al primero responde `200` sin registros (A-5);
    - sin sesión responde `401`.
  - **Hecho cuando:** el test pasa y los montos viajan como enteros en
    centavos.
  - **En simple:** abrimos la ventanilla donde la web pedirá «deme el
    reporte de marzo».
  - **Commit:** `feat(003): T18 ruta del reporte`

- [ ] **T19 · Ruta del detalle de una categoría**
  - **Cubre:** RF-7, CL-44, CL-45 · Plan §4.2
  - **Depende de:** T18
  - **Tests primero:** `tests/integration/test_reports_api.py`:
    - responde con la forma de §4.2, para gasto y para ingreso;
    - una categoría inexistente responde `404`;
    - un mes futuro o mal escrito responde `422`.
  - **Hecho cuando:** el test pasa.
  - **En simple:** otra ventanilla, para preguntar por una sola categoría.
  - **Commit:** `feat(003): T19 ruta del detalle de categoría`

- [ ] **T20 · Rutas para poner y quitar topes**
  - **Cubre:** RF-11, CL-26 · Plan §4, §4.4
  - **Depende de:** T18
  - **Tests primero:** `tests/integration/test_budgets_api.py`:
    - `PUT` lo pone y el reporte del mes lo muestra;
    - `$ 0`, un decimal, un texto y una categoría de ingreso responden
      `422`, y una archivada, `409`, con mensaje en español;
    - `DELETE` lo quita y repetirlo no es un error;
    - sin sesión responde `401`, y desde otra página, `403`.
  - **Hecho cuando:** el test pasa.
  - **En simple:** la ventanilla para decir «mi tope de Domicilios es
    tanto» o «ya no quiero ese tope».
  - **Commit:** `feat(003): T20 rutas de topes`

- [ ] **T21 · Saldos hasta una fecha**
  - **Cubre:** RF-15, CL-39, CL-40, CL-41, CL-43 · Plan §4.3
  - **Depende de:** T17
  - **Tests primero:** `tests/integration/test_balances_service.py`:
    - `test_s003_cl_39_…`: cuenta el movimiento del 15 y no el del 16;
    - `test_s003_cl_40_…`: deja por fuera la cuenta que no había empezado y
      dice que fue 1;
    - `test_s003_cl_41_…`: antes de todas las cuentas, la lista está vacía;
    - `test_s003_cl_43_…`: una cuenta archivada aparece con su saldo de
      entonces;
    - una transferencia posterior a la fecha no mueve ninguna de sus dos
      cuentas.
  - **Hecho cuando:** el test pasa y sin fecha todo da lo mismo que antes.
  - **En simple:** como devolver una película hasta cierto día y mirar
    cuánto había en cada cuenta.
  - **Commit:** `feat(003): T21 saldos hasta una fecha`

- [ ] **T22 · La fecha en la ruta de saldos**
  - **Cubre:** RF-15, CL-42 · Plan §4, §4.3
  - **Depende de:** T21
  - **Tests primero:** `tests/integration/test_balances_api.py`:
    - `GET /balances?date=2027-01-15` responde los saldos de ese día;
    - `test_s003_cl_42_…`: mañana responde `422` con `date_in_future`;
    - una fecha mal escrita responde `422`;
    - sin `date`, la respuesta conserva todos los campos que ya usa la app.
  - **Hecho cuando:** el test pasa y los de la 001 no cambian.
  - **En simple:** la ventanilla de saldos ahora acepta una fecha. Si no
    dices ninguna, responde como siempre.
  - **Commit:** `feat(003): T22 fecha en la ruta de saldos`

- [ ] **T23 · Nadie ve lo de otro**
  - **Cubre:** RNF-4, CL-44 · Plan §7
  - **Depende de:** T19, T20, T22
  - **Tests primero:** `tests/integration/test_isolation.py`:
    - `test_s003_cl_44_…`: el detalle, poner y quitar un tope sobre una
      categoría ajena responden igual que si no existiera;
    - esos intentos no cambian los topes del otro usuario;
    - el reporte y los saldos a una fecha de un usuario no suman nada del
      otro.
  - **Hecho cuando:** el test pasa con las cinco operaciones de §4. Aquí el
    test puede pasar a la primera; para saber que sirve, se quita un filtro
    de dueño, se ve fallar y se restaura.
  - **En simple:** dos usuarios inventados intentan mirar la libreta del
    otro, y el núcleo responde «eso no existe».
  - **Commit:** `test(003): T23 aislamiento de reportes y topes`

- [ ] **T24 · Tres meses con resultados escritos a mano**
  - **Cubre:** RNF-1, RF-8, RF-9, RF-13 · Plan §3.8
  - **Depende de:** T19, T20
  - **Tests primero:** `tests/scenarios/test_reports.py`: registra por la
    API el ejemplo de §3.8 y comprueba, con valores escritos a mano:
    - todos los resultados de marzo, incluidos topes y los dos consejos;
    - los de febrero y los de enero;
    - el detalle de Alimentación en marzo.
  - **Hecho cuando:** el test pasa sin cambiar ningún valor esperado del
    plan. Si alguno no cuadra, se detiene y se avisa.
  - **En simple:** hicimos la cuenta en papel, y ahora la app tiene que dar
    exactamente lo mismo.
  - **Commit:** `test(003): T24 escenario de tres meses`

- [ ] **T25 · El reporte cuadra con los movimientos**
  - **Cubre:** RNF-2 · Plan §7
  - **Depende de:** T19, T22
  - **Tests primero:** `tests/integration/test_reports_property.py`, con
    movimientos al azar de semilla fija (también anulados y corregidos):
    - los totales de cada mes coinciden con los de `GET /movements`;
    - la suma de las categorías coincide con el total;
    - los saldos con fecha de hoy coinciden con los actuales.
  - **Hecho cuando:** el test pasa.
  - **En simple:** sumamos lo mismo por dos caminos distintos. Si no da
    igual, hay un error.
  - **Commit:** `test(003): T25 coherencia del reporte`

- [ ] **T26 · Velocidad con 10.000 movimientos**
  - **Cubre:** RNF-3 · Plan §7, R-3
  - **Depende de:** T19, T22
  - **Tests primero:** `tests/perf/test_s003_rnf3.py`: p95 < 300 ms para el
    reporte, el detalle y los saldos a una fecha.
  - **Hecho cuando:** `uv run pytest -m perf -s` pasa en local y el
    resultado queda en el mensaje del commit. Si no pasa, se mide antes de
    proponer un índice (plan §2.4).
  - **En simple:** llenamos una base de mentira con muchos movimientos y
    cronometramos cuánto tarda en responder.
  - **Commit:** `test(003): T26 rendimiento del reporte`

- [ ] **T27 · Fusionar la fase 2 (tú)**
  - **Cubre:** AGENTS.md regla 8 · Plan §8
  - **Depende de:** T18 a T26
  - **Tests primero:** no aplica.
  - **Hecho cuando:** hay un PR con T18–T26 y el resultado de P-1, la CI
    está en verde, tú lo fusionaste y Render quedó en Live.
  - **En simple:** el núcleo ya sabe responder todo. Falta la pantalla que
    lo pregunte.
  - **Commit:** no aplica.

---

## Fase 3 — Reportes (0.3.0)

**Rama:** `003-fase-3-reportes`

- [ ] **T28 · La web aprende a pedir reportes**
  - **Cubre:** RF-16 · Plan §5.4 (`api/types.ts`, `api/queries.ts`)
  - **Depende de:** T27
  - **Tests primero:** `tests/components/query-client.test.tsx`:
    - `report` y `categoryReport` piden la ruta correcta;
    - se vuelven a pedir al guardar, corregir o anular un movimiento y al
      administrar una cuenta o una categoría;
    - sin sesión no se pide nada.
  - **Hecho cuando:** el test pasa.
  - **En simple:** la web aprende a preguntar por el reporte, y a volver a
    preguntar cuando registras algo.
  - **Commit:** `feat(003): T28 consultas de reportes en la web`

- [ ] **T29 · Meses escritos en español**
  - **Cubre:** RF-4, RF-8 · Plan §5.4 (`lib/dates.ts`)
  - **Depende de:** T27
  - **Tests primero:** `tests/unit/dates.test.ts`:
    - «enero de 2027» y la versión corta para el gráfico;
    - «1 al 10 de marzo» y, el día 1, «1 de marzo»;
    - mes anterior y siguiente, también al cruzar de año;
    - el mes en curso sale del reloj de Bogotá.
  - **Hecho cuando:** el test pasa.
  - **En simple:** que la app diga «marzo de 2027» y no «2027-03».
  - **Commit:** `feat(003): T29 nombres de meses`

- [ ] **T30 · Pestaña Reportes y selector de mes**
  - **Cubre:** RF-4, RNF-6 · Plan §5.1
  - **Depende de:** T28, T29
  - **Tests primero:** `tests/components/report-month.test.tsx` y
    `tests/components/tabbar.test.tsx`:
    - hay cinco pestañas, con Reportes entre Cuentas y Más, y el «+» sigue
      en el centro;
    - abre en el mes en curso y dice que no ha terminado;
    - no deja pasar del mes en curso ni del primer mes;
    - cambiar de pestaña conserva el mes y cerrar sesión lo olvida.
  - **Hecho cuando:** los tests pasan.
  - **En simple:** aparece la pestaña nueva, con dos flechas para viajar
    entre meses.
  - **Commit:** `feat(003): T30 pestaña reportes y selector de mes`

- [ ] **T31 · Resumen del mes**
  - **Cubre:** RF-5, CL-1, CL-2 · Plan §5.2
  - **Depende de:** T30
  - **Tests primero:** `tests/components/report-summary.test.tsx`:
    - `S003 CL-1:` ingresos con rendimientos aparte, gastos, ahorro y
      73 %;
    - `S003 CL-2:` ahorro negativo dice «gastaste más de lo que entró», sin
      porcentaje;
    - los ajustes salen abajo y dicen que no cuentan como ingreso ni gasto;
      sin ajustes, esa parte no existe.
  - **Hecho cuando:** el test pasa.
  - **En simple:** los tres números que más importan: entró, salió y quedó.
  - **Commit:** `feat(003): T31 resumen del mes`

- [ ] **T32 · Comparación en el resumen**
  - **Cubre:** RF-8, CL-3, CL-5, CL-8 · Plan §5.2
  - **Depende de:** T31
  - **Tests primero:** `tests/components/report-summary.test.tsx`:
    - cada cifra muestra cuánto cambió en pesos y, si lo hay, el
      porcentaje;
    - `S003 CL-5:` dice «frente al 1 al 10 de febrero»;
    - `S003 CL-3:` y `S003 CL-8:` explican por qué no hay comparación;
    - subir o bajar se entiende con palabras o signo, no solo con color.
  - **Hecho cuando:** el test pasa.
  - **En simple:** debajo de cada número, si vas por encima o por debajo
    del mes pasado.
  - **Commit:** `feat(003): T32 comparación en el resumen`

- [ ] **T33 · Gastos por categoría, con barras**
  - **Cubre:** RF-6, RF-8, RNF-5, CL-16, CL-19 · Plan §5.3
  - **Depende de:** T31
  - **Tests primero:** `tests/components/report-categories.test.tsx`:
    - cada renglón muestra nombre, monto, porcentaje y cambio, en el orden
      del núcleo;
    - la barra es proporcional a la categoría mayor y el lector de pantalla
      no la lee;
    - `S003 CL-16:` la que bajó a cero aparece con −100 %;
    - `S003 CL-19:` la archivada lo dice;
    - tocar un renglón abre su detalle.
  - **Hecho cuando:** el test pasa y cada renglón mide al menos 44 px.
  - **En simple:** en qué se te fue la plata, de la barra más larga a la más
    corta.
  - **Commit:** `feat(003): T33 gastos por categoría`

- [ ] **T34 · Ingresos por categoría**
  - **Cubre:** RF-6 · Plan §5.2, §11 (A-2)
  - **Depende de:** T33
  - **Tests primero:** `tests/components/report-categories.test.tsx`:
    - los ingresos usan los mismos renglones;
    - los rendimientos son un renglón propio, que no se puede tocar (A-2);
    - sin ingresos, la sección no aparece.
  - **Hecho cuando:** el test pasa.
  - **En simple:** lo mismo, pero con lo que entró: salario, ventas y lo
    que rinde tu ahorro.
  - **Commit:** `feat(003): T34 ingresos por categoría`

- [ ] **T35 · Gráfico de evolución**
  - **Cubre:** RF-10, RNF-5, CL-10 · Plan §5.3
  - **Depende de:** T31
  - **Tests primero:** `tests/components/report-evolution.test.tsx`:
    - una columna por mes, hasta 6, con ingresos y gastos distinguibles sin
      color;
    - el ahorro negativo baja desde la línea de cero;
    - el mes en curso, los incompletos y `S003 CL-10:` «sin registros»
      llevan su etiqueta escrita;
    - el lector de pantalla recibe una tabla con las mismas cifras.
  - **Hecho cuando:** el test pasa, sin dependencias nuevas.
  - **En simple:** tus últimos 6 meses como edificios, unos más altos que
    otros.
  - **Commit:** `feat(003): T35 gráfico de evolución`

- [ ] **T36 · Tocar un mes y ver promedios**
  - **Cubre:** RF-9, RF-10, CL-11 · Plan §5.2, §5.3
  - **Depende de:** T35
  - **Tests primero:** `tests/components/report-evolution.test.tsx`:
    - tocar un mes muestra sus cifras y «Abrir este mes», que cambia el mes
      de la pestaña;
    - los promedios dicen con cuántos meses se hicieron;
    - `S003 CL-11:` con 1 mes dice que falta 1;
    - cada mes mide al menos 44 px de ancho.
  - **Hecho cuando:** el test pasa.
  - **En simple:** tocas un edificio y te cuenta su historia. Debajo, cuánto
    gastas en un mes normal.
  - **Commit:** `feat(003): T36 cifras de un mes y promedios`

- [ ] **T37 · Detalle de una categoría**
  - **Cubre:** RF-7 · Plan §5.1 (`CategoryReportScreen`)
  - **Depende de:** T33, T36
  - **Tests primero:** `tests/components/category-report.test.tsx`:
    - muestra total, porcentaje, comparación, promedio y el total de cada
      mes;
    - el mes sale de la dirección, así que recargar conserva la pantalla;
    - una categoría que no existe se explica y ofrece volver a Reportes.
  - **Hecho cuando:** el test pasa.
  - **En simple:** tocas «Alimentación» y ves solo la historia de
    Alimentación.
  - **Commit:** `feat(003): T37 detalle de una categoría`

- [ ] **T38 · Movimientos del detalle**
  - **Cubre:** RF-7, CL-46 · Plan §4.2, §5.1
  - **Depende de:** T37
  - **Tests primero:** `tests/components/category-report.test.tsx`:
    - lista los movimientos vigentes de esa categoría y ese mes, de a 50;
    - tocar uno abre su ficha y «atrás» vuelve al detalle;
    - `S003 CL-46:` los filtros de Movimientos no cambian.
  - **Hecho cuando:** el test pasa.
  - **En simple:** debajo del total, las compras una por una que lo forman.
  - **Commit:** `feat(003): T38 movimientos del detalle`

- [ ] **T39 · Mes vacío, carga y errores**
  - **Cubre:** RF-16, CL-3, CL-4 · Plan §5.2, R-4
  - **Depende de:** T34, T36
  - **Tests primero:** `tests/components/report-states.test.tsx`:
    - `S003 CL-4:` un mes sin registros lo dice y no dibuja gráficos;
    - el primer mes de uso se ve completo, con las explicaciones de lo que
      falta;
    - mientras carga y si falla usa los mismos avisos del resto de la app;
    - sin conexión no muestra cifras a medias.
  - **Hecho cuando:** el test pasa.
  - **En simple:** si no hay nada que mostrar, la app lo dice con palabras
    en lugar de dejar un hueco.
  - **Commit:** `feat(003): T39 estados de reportes`

- [ ] **T40 · Reportes en un navegador de verdad**
  - **Cubre:** RNF-5, RNF-6, CL-47 · Plan §7
  - **Depende de:** T38, T39
  - **Tests primero:** E2E con Playwright:
    - `tests/e2e/a11y.spec.ts`: Reportes y el detalle, en los dos temas, sin
      fallos de axe, sin desplazamiento horizontal a 360 px y con controles
      de al menos 44 px;
    - `S003 CL-47:` los montos cercanos al límite se ven completos;
    - `tests/e2e/reports.spec.ts`: registro un gasto, aparece en Reportes y
      llego a él tocando su categoría.
  - **Hecho cuando:** pasa en los navegadores que corren en este computador;
    el iPhone simulado lo corre la CI.
  - **En simple:** un robot abre la app como si fuera un celular y revisa
    que todo quepa y se pueda tocar.
  - **Commit:** `test(003): T40 e2e y accesibilidad de reportes`

- [ ] **T41 · Versión 0.3.0 y fusión (tú)**
  - **Cubre:** RNF-6 · Plan §7 (P-2), §8 · AGENTS.md regla 8
  - **Depende de:** T28 a T40
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - la versión es `0.3.0`, hay un PR con T28–T41 y la CI está en verde;
    - tú lo fusionaste, actualizaste la app y Más dice 0.3.0;
    - P-2: los gráficos se entienden de un vistazo en tu iPhone, en los dos
      temas. El resultado se escribe en la rama de la fase 4.
  - **En simple:** estrenas la pestaña Reportes en tu celular.
  - **Commit:** `chore(003): T41 versión 0.3.0`

---

## Fase 4 — Topes y consejos (0.4.0)

**Rama:** `003-fase-4-topes`

- [ ] **T42 · Diálogo para poner o cambiar un tope**
  - **Cubre:** RF-11 · Plan §5.4, §5.6 (`BudgetDialog`, `PUT` en
    `api/client.ts`)
  - **Depende de:** T41
  - **Tests primero:** `tests/components/budget-dialog.test.tsx`:
    - solo ofrece categorías activas de gasto;
    - usa el campo de monto de siempre, con su botón «,», y no acepta
      $ 0;
    - dos toques seguidos envían una sola vez;
    - si falla conserva lo escrito, y si no se sabe si se guardó, lo dice;
    - al guardar, el reporte se vuelve a pedir.
  - **Hecho cuando:** el test pasa.
  - **En simple:** la ventanita donde escribes «en Domicilios, máximo
    tanto».
  - **Commit:** `feat(003): T42 poner y cambiar un tope`

- [ ] **T43 · Quitar un tope**
  - **Cubre:** RF-11 · Plan §5.6, §11 (A-4)
  - **Depende de:** T42
  - **Tests primero:** `tests/components/budget-dialog.test.tsx`:
    - quitar pide confirmación y dice que los meses terminados conservan el
      suyo;
    - en una categoría archivada solo ofrece quitar (A-4);
    - si falla, el tope sigue ahí y se explica.
  - **Hecho cuando:** el test pasa.
  - **En simple:** si un tope ya no te sirve, lo quitas desde este mes. El
    pasado no se toca.
  - **Commit:** `feat(003): T43 quitar un tope`

- [ ] **T44 · Lista de topes en Reportes**
  - **Cubre:** RF-12, RNF-5, CL-24, CL-25 · Plan §5.2
  - **Depende de:** T43
  - **Tests primero:** `tests/components/report-budgets.test.tsx`:
    - cada tope muestra gastado, tope, porcentaje, lo que queda y su estado
      con palabras;
    - `S003 CL-24:` al 100 % exacto dice «cerca del tope» y que queda $ 0;
    - `S003 CL-25:` un centavo por encima dice «te pasaste», aunque el
      porcentaje sea 100 %;
    - la suma de los topes y lo gastado sin tope;
    - sin topes explica para qué sirven, y solo en el mes en curso ofrece
      poner el primero;
    - en un mes terminado no se pueden cambiar.
  - **Hecho cuando:** el test pasa.
  - **En simple:** como el medidor de gasolina: cuánto llevas y cuánto te
    queda en cada categoría.
  - **Commit:** `feat(003): T44 lista de topes`

- [ ] **T45 · El tope en el detalle de la categoría**
  - **Cubre:** RF-7, RF-11, RF-12 · Plan §4.2, §5.6
  - **Depende de:** T44
  - **Tests primero:** `tests/components/category-report.test.tsx`:
    - una categoría de gasto con tope muestra su avance y «Cambiar»;
    - una activa sin tope ofrece ponerlo;
    - una de ingreso, o un mes terminado, no ofrece nada.
  - **Hecho cuando:** el test pasa.
  - **En simple:** desde la categoría misma puedes ver su tope y ajustarlo.
  - **Commit:** `feat(003): T45 tope en el detalle`

- [ ] **T46 · Los textos de los consejos**
  - **Cubre:** RF-13, CL-49 · Plan §5.4, §11 (A-3) (`lib/messages.ts`)
  - **Depende de:** T41
  - **Tests primero:** `tests/unit/tip-messages.test.ts`:
    - las seis frases de la tabla de RF-13, con pesos bien escritos;
    - `S003 CL-49:` «es el último día» y «falta 1 día»;
    - un ahorro de 0 % dice «menos del 1 %» (A-3);
    - un código desconocido no rompe la pantalla: ese consejo no se
      muestra.
  - **Hecho cuando:** el test pasa.
  - **En simple:** el núcleo dice «tope superado por 30.000» en su idioma, y
    la web lo convierte en una frase clara.
  - **Commit:** `feat(003): T46 textos de los consejos`

- [ ] **T47 · Consejos en Reportes**
  - **Cubre:** RF-13, CL-35 · Plan §5.2
  - **Depende de:** T46
  - **Tests primero:** `tests/components/report-tips.test.tsx`:
    - `S003 CL-35:` muestra los que manda el núcleo, máximo 3 y en su
      orden;
    - tocar uno sobre una categoría abre su detalle; los demás no se pueden
      tocar;
    - sin consejos, la sección no existe.
  - **Hecho cuando:** el test pasa.
  - **En simple:** máximo tres avisos, y solo cuando hay algo que decir.
  - **Commit:** `feat(003): T47 consejos en reportes`

- [ ] **T48 · «Ahorro» y un consejo en Inicio**
  - **Cubre:** RF-14 · Plan §5.5
  - **Depende de:** T47
  - **Tests primero:** `tests/components/home.test.tsx` y
    `tests/components/movement-list.test.tsx`:
    - Inicio dice «Ahorro» y Movimientos sigue diciendo «Neto»;
    - muestra solo el primer consejo, con acceso al reporte;
    - si el reporte falla, los saldos y los movimientos se ven igual y no
      aparece ningún error.
  - **Hecho cuando:** los tests pasan.
  - **En simple:** al abrir la app ves el aviso más importante, sin que
    estorbe para registrar un gasto.
  - **Commit:** `feat(003): T48 ahorro y consejo en inicio`

- [ ] **T49 · Del tope al consejo, de punta a punta**
  - **Cubre:** RF-11, RF-13, RF-14, CL-33 · Plan §7 · Spec §8.3
  - **Depende de:** T45, T48
  - **Tests primero:** `tests/e2e/budgets.spec.ts`, con una categoría propia
    de la prueba:
    - pongo un tope, registro un gasto que lo supera y veo «te pasaste» y
      el consejo;
    - `S003 CL-33:` ese gasto se guarda en 3 toques, sin bloqueos;
    - `tests/e2e/quick-register.spec.ts` sigue pasando sin cambios.
  - **Hecho cuando:** pasa en los navegadores que corren en este computador.
  - **En simple:** el robot hace todo el recorrido: pone un tope, se pasa y
    comprueba que la app avisa, pero no lo frena.
  - **Commit:** `test(003): T49 e2e de topes y consejos`

- [ ] **T50 · Topes y consejos para todos los ojos y dedos**
  - **Cubre:** RNF-5, RNF-6, CL-47 · Plan §7
  - **Depende de:** T49
  - **Tests primero:** `tests/e2e/a11y.spec.ts`, en los dos temas: la lista
    de topes, el diálogo, los consejos e Inicio con un consejo. Sin fallos
    de axe, sin desplazamiento horizontal a 360 px, con controles de al
    menos 44 px y montos enormes completos.
  - **Hecho cuando:** pasa en los navegadores que corren en este computador.
  - **En simple:** revisamos que lo nuevo se lea bien y se pueda tocar sin
    apuntar con cuidado.
  - **Commit:** `test(003): T50 accesibilidad de topes y consejos`

- [ ] **T51 · Versión 0.4.0 y fusión (tú)**
  - **Cubre:** RF-13 · Plan §7 (P-3), §8 · AGENTS.md regla 8
  - **Depende de:** T42 a T50
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - la versión es `0.4.0`, hay un PR con T42–T51 y el resultado de P-2, y
      la CI está en verde;
    - tú lo fusionaste, actualizaste la app y Más dice 0.4.0;
    - P-3: leíste los consejos y describen hechos, sin juzgarte. El
      resultado se escribe en la rama de la fase 5.
  - **En simple:** ya puedes poner tus topes de verdad y recibir consejos.
  - **Commit:** `chore(003): T51 versión 0.4.0`

---

## Fase 5 — Saldos pasados y cierre (0.5.0)

**Rama:** `003-fase-5-cierre`

- [ ] **T52 · Pantalla de saldos en una fecha**
  - **Cubre:** RF-15 · Plan §5.1, §5.4 (`PastBalancesScreen`)
  - **Depende de:** T51
  - **Tests primero:** `tests/components/past-balances.test.tsx`:
    - se llega desde Cuentas;
    - elegir un día muestra cada cuenta, los subtotales por banco y el
      total de ese día;
    - no deja elegir una fecha futura;
    - registrar o corregir un movimiento vuelve a pedir esos saldos.
  - **Hecho cuando:** el test pasa.
  - **En simple:** eliges un día y la app te dice cuánta plata tenías al
    acostarte.
  - **Commit:** `feat(003): T52 saldos en una fecha`

- [ ] **T53 · Que no se confunda con hoy**
  - **Cubre:** RF-15, CL-40, CL-41, CL-43 · Plan §5.1
  - **Depende de:** T52
  - **Tests primero:** `tests/components/past-balances.test.tsx`:
    - siempre se ve de qué fecha son los saldos, y hay un botón para volver
      a hoy;
    - `S003 CL-40:` dice cuántas cuentas quedaron por fuera;
    - `S003 CL-41:` antes de todas las cuentas lo explica, sin un total de
      $ 0;
    - `S003 CL-43:` la cuenta archivada aparece marcada.
  - **Hecho cuando:** el test pasa.
  - **En simple:** un letrero claro de «esto es del 15 de enero», para que
    no creas que es tu saldo actual.
  - **Commit:** `feat(003): T53 avisos de saldos pasados`

- [ ] **T54 · Saldos pasados en un navegador de verdad**
  - **Cubre:** RF-15, RNF-5, RNF-6 · Plan §7
  - **Depende de:** T53
  - **Tests primero:** E2E con Playwright:
    - `tests/e2e/past-balances.spec.ts`: con un movimiento ayer y otro hoy,
      los saldos de ayer no incluyen el de hoy;
    - `tests/e2e/a11y.spec.ts`: la pantalla, en los dos temas.
  - **Hecho cuando:** pasa en los navegadores que corren en este computador.
  - **En simple:** el robot viaja a ayer y comprueba que la plata de hoy aún
    no está.
  - **Commit:** `test(003): T54 e2e de saldos pasados`

- [ ] **T55 · Ningún caso sin prueba**
  - **Cubre:** RNF-8 · Plan §7
  - **Depende de:** T54
  - **Tests primero:** `frontend/tests/traceability.test.ts` exige los 49
    casos de esta spec, en el backend o en la web, y que la lista termine
    donde termina la de la spec. Lo que ya exige para la 002 no cambia.
  - **Hecho cuando:** el test pasa. Si faltaba algún caso, se escribe su
    prueba en esta misma tarea.
  - **En simple:** un robot pasa lista: los 49 casos deben levantar la mano.
  - **Commit:** `test(003): T55 trazabilidad de los 49 casos`

- [ ] **T56 · Versión 0.5.0 y guía al día**
  - **Cubre:** RNF-8 · Plan §9 · AGENTS.md
  - **Depende de:** T55
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - la versión es `0.5.0`;
    - `AGENTS.md` menciona `docs/review-003.md`, sin cambiar reglas;
    - `docs/deploy.md` no dice nada que esta spec haya vuelto falso;
    - el PR con T52–T56 y el resultado de P-3 está abierto.
  - **En simple:** dejamos los papeles en orden antes de entregar.
  - **Commit:** `chore(003): T56 versión 0.5.0`

- [ ] **T57 · Fusionar la fase 5 (tú)**
  - **Cubre:** AGENTS.md regla 8 · Plan §8
  - **Depende de:** T56
  - **Tests primero:** no aplica.
  - **Hecho cuando:** la CI está en verde, tú lo fusionaste, actualizaste la
    app y Más dice 0.5.0.
  - **En simple:** la última parte llega a tu celular.
  - **Commit:** no aplica.

- [ ] **T58 · Revisión final y cierre (tú)**
  - **Cubre:** RF-13, RNF-6, RNF-7, RNF-8 · Spec §8 · Plan §7
  - **Depende de:** T57
  - **Tests primero:** no aplica.
  - **Hecho cuando:**
    - P-1, P-2 y P-3 tienen fecha y resultado en `docs/review-003.md`, sin
      montos ni comercios;
    - se revisan uno por uno los seis criterios de la spec §8. Lo que no se
      pudo comprobar queda escrito como tal;
    - la spec pasa a «Implementada» en un PR que fusionas tú.
  - **En simple:** repasamos la lista completa antes de dar la 003 por
    terminada. Después decidimos M-1.
  - **Commit:** `chore(003): T58 cerrar la spec 003`

---

## Verificación de cobertura

Cada requisito y caso límite de la spec aparece en al menos una tarea.

| Requisito | Tareas |
|-----------|--------|
| RF-1 | T1, T6, T14, T15 |
| RF-2 | T4 |
| RF-3 | T2, T3 |
| RF-4 | T1, T18, T29, T30 |
| RF-5 | T6, T15, T18, T31 |
| RF-6 | T6, T18, T33, T34 |
| RF-7 | T7, T15, T19, T37, T38, T45 |
| RF-8 | T5, T24, T29, T32, T33 |
| RF-9 | T4, T24, T36 |
| RF-10 | T7, T35, T36 |
| RF-11 | T10, T12, T13, T20, T42, T43, T45, T49 |
| RF-12 | T3, T6, T18, T44, T45 |
| RF-13 | T8, T9, T24, T46, T47, T49, T51, T58 |
| RF-14 | T48, T49 |
| RF-15 | T21, T22, T52, T53, T54 |
| RF-16 | T18, T28, T39 |
| RNF-1 | T2, T24 |
| RNF-2 | T25 |
| RNF-3 | T26 |
| RNF-4 | T10, T12, T14, T23 |
| RNF-5 | T33, T35, T40, T44, T50, T54 |
| RNF-6 | T30, T40, T41, T50, T54, T58 |
| RNF-7 | T10, T11, T16, T17, T58 |
| RNF-8 | T55, T56, T58 |

| Caso límite | Tareas |
|-------------|--------|
| CL-1, CL-2 | T6, T31 |
| CL-3 | T15, T32, T39 |
| CL-4 | T6, T39 |
| CL-5 | T5, T32 |
| CL-6, CL-7 | T5 |
| CL-8 | T4, T32 |
| CL-9 | T4 |
| CL-10 | T4, T7, T35 |
| CL-11 | T4, T36 |
| CL-12, CL-13 | T4 |
| CL-14 | T2 |
| CL-15 | T5 |
| CL-16 | T5, T33 |
| CL-17 | T6 |
| CL-18 | T2 |
| CL-19 | T6, T33 |
| CL-20, CL-21, CL-22 | T15 |
| CL-23 | T3 |
| CL-24, CL-25 | T3, T44 |
| CL-26 | T12, T20 |
| CL-27, CL-28, CL-29 | T12 |
| CL-30, CL-31, CL-32 | T13 |
| CL-33 | T49 |
| CL-34 | T9 |
| CL-35 | T9, T47 |
| CL-36 | T9 |
| CL-37 | T8 |
| CL-38 | T1 |
| CL-39 | T21 |
| CL-40, CL-41 | T21, T53 |
| CL-42 | T22 |
| CL-43 | T21, T53 |
| CL-44 | T12, T19, T23 |
| CL-45 | T18, T19 |
| CL-46 | T38 |
| CL-47 | T40, T50 |
| CL-48 | T8 |
| CL-49 | T8, T46 |

| Criterio de finalización (spec §8) | Tareas |
|------------------------------------|--------|
| 1. Pruebas y revisiones de todos los RF y CL | T55, T58 |
| 2. Valores exactos, coherencia y rendimiento | T24, T25, T26 |
| 3. E2E del registro en 3 toques y del tope | T49 |
| 4. CI en verde con cobertura | T17, T27, T41, T51, T57 |
| 5. Publicada, datos iguales y revisión en el iPhone | T16, T17, T41, T51, T58 |
| 6. Sin datos reales en el repositorio | T16, T58 |

**Requisitos sin tarea:** ninguno. Los 16 RF, los 8 RNF y los 49 casos
límite están cubiertos, y la prueba de T55 vigilará los casos de forma
automática.
