# Revisión manual de la spec 003

Lo que un robot no puede comprobar: se revisa con la app ya publicada. Cómo hacer y
comprobar una copia está en [deploy.md](deploy.md#copias-de-seguridad).

**Cómo llenarla**

- Escribe la fecha y «cumple» o «no cumple». Si algo no cumple, describe qué pasó en
  «Notas».
- **Nunca** escribas aquí montos, saldos, cuántas cuentas o movimientos tienes, nombres
  de comercios, contraseñas ni cadenas de conexión: este archivo está en git.

## Qué se revisa

| # | Qué se revisa | Spec | Tarea | Fecha | Resultado |
|---|---------------|------|-------|-------|-----------|
| P-1 | Tras la migración 0006, el saldo total y el número de movimientos son los mismos de antes | RNF-7 | T17 | 2027-01-02 | cumple |
| P-2 | Los gráficos se entienden de un vistazo en el iPhone 16, en tema claro y oscuro | RNF-6 | T58 | | |
| P-3 | Los consejos describen hechos y montos, sin juzgar ni inventar causas | RF-13 | T58 | | |

## Pasos de P-1

La fase 1 agrega una tabla a la base publicada. Estos pasos comprueban que no cambió
nada más. Hazlos **el mismo día** y no registres ni corrijas nada en la app entre el
paso 1 y el 6.

**Antes de fusionar (T16)**

1. Mira el saldo total en la app.
2. Haz una copia con `backup.py create`.
3. Compruébala con `backup.py check`. El saldo total debe ser el que viste en la app.
4. Guarda el resumen **para ti**. No va en este archivo, ni en el pull request, ni en un
   chat.

Si `check` falla o el saldo no coincide, **no fusiones**.

**Después de fusionar (T17)**

5. Espera a que Render quede en «Live».
6. Haz una segunda copia, compruébala y compara los dos resúmenes:

   | Línea del resumen | Qué debe pasar |
   |-------------------|----------------|
   | Migraciones | pasa de `0005` a `0006` |
   | Cuentas | igual |
   | Movimientos | igual |
   | Saldo total | igual, y también es el de la app |

7. Escribe solo la fecha y «cumple» en la fila P-1. Se guarda en la rama de la fase 2.

**Si algo sale mal**

- **Render no queda en «Live»:** la migración se deshace completa y la base queda como
  estaba. No hay que restaurar nada; se revisa el registro de Render.
- **Un número no coincide:** no registres nada más en la app y conserva las dos copias.
  Antes de restaurar se busca la causa.
- **Hay que volver atrás:** basta revertir el código. El núcleo anterior funciona aunque
  la tabla nueva exista.

## Notas
