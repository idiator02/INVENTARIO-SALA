# Inventario Sala — actualización

Este proyecto actualiza tu app existente y conserva su conexión al proyecto Firebase `inventario-sala-41162`.

## Cómo instalarlo y subirlo

1. Guarda una copia de tu carpeta antigua `app-inventario`.
2. Descomprime este ZIP. Dentro de `INVENTARIO SALA` está la carpeta `app-inventario` actualizada. Puedes trabajar directamente desde ella: incluye el proyecto completo, sin `node_modules` ni compilaciones antiguas.
3. Abre una terminal PowerShell dentro de esa carpeta `app-inventario`, donde están `package.json` y `firebase.json`.
4. Ejecuta, por orden, y continúa solo si el anterior termina sin errores:

```powershell
npm ci
npm run build
firebase deploy --only hosting --project inventario-sala-41162 --config firebase.json
```

Si Firebase solicita iniciar sesión, ejecuta `firebase login` con la cuenta que tiene acceso a ese proyecto y repite el despliegue.

La dirección habitual del hosting es https://inventario-sala-41162.web.app. El comando de despliegue indicará la dirección efectiva.

Después de subir, cierra y vuelve a abrir la app en los móviles para que todos utilicen la versión nueva. En el ordenador puedes recargar con Ctrl+F5. La protección de concurrencia funciona entre clientes actualizados: una versión antigua aún abierta sigue utilizando su lógica anterior.

No se incluyen cambios en las reglas de Firebase ni un reinicio de datos. Publicar el hosting no borra el inventario. La aplicación sigue utilizando `productos`, `inventario`, `movimientos` y `menaje_status`.

## Cambios

- Todos los productos de Refrescos se introducen con dos campos: Cajas (24 unidades) y Sueltas. Se aplica en Inventario, Traspasos y edición de tareas, incluidas las terminadas.
- Global y el Excel muestran `cajas-sueltas = total`, por ejemplo `4-12 = 108`, tanto por barra como en el total. No se redondea a medias cajas.
- Las cantidades de Firebase siguen siendo botellines. Los datos existentes se muestran desglosados sin multiplicarlos ni migrarlos. En Inventario, para retirar 1 caja y 12 sueltas introduce `-1` y `-12` (total `-36`).

- Inventario es la primera pantalla. Permite sumar o restar cantidades con decimales (hasta seis), y bloquea ajustes que dejarían stock negativo. No crea tareas.
- Inventario y Traspasos comparten un selector de productos con búsqueda inmediata y favoritos guardados en el navegador de cada móvil. Menaje mantiene exclusivamente su funcionamiento anterior.
- Traspasos muestra origen y destino antes y después. No se puede mover más de lo disponible. Pedidos Externos conserva su función de entrada/salida virtual sin stock propio.
- El inventario se actualiza al registrar un traspaso, como antes. Completar una tarea confirma la entrega sin aplicar nuevamente el movimiento.
- El buscador de Tareas filtra por nombre de producto en tiempo real, sin distinguir mayúsculas ni tildes. Incluye movimientos terminados y anulados. Los terminados se pueden editar o anular sin reabrirlos; los anulados se muestran solo como consulta. Al limpiar la búsqueda vuelve la cola habitual.
- Las tareas pendientes aparecen primero, las completadas al final. Se pueden editar o anular. Anular revierte las existencias y conserva el registro marcado como anulado.
- Editar aplica únicamente la diferencia respecto del movimiento anterior. Si otro dispositivo ha modificado la misma tarea, se pide revisarla antes de guardar.
- No se permite editar o anular si la operación deja una ubicación con stock negativo.
- Terminar tareas completadas las archiva sin cambiar el inventario ni borrar su registro. Desaparece la pantalla Completado.
- Se eliminan las notificaciones de tareas. Se mantienen los mensajes dentro de la app y el contador de pendientes.
- Global conserva su tabla, categorías, totales, columna de producto y cabeceras fijas, así como la vista horizontal de pantalla completa. Se añade búsqueda.
- Productos, checklist de Menaje, exportación de inventario y reinicio conservan su funcionamiento.

## Código y comprobaciones

La lógica de cantidades está en `src/domain/inventory.ts`; las operaciones transaccionales de Firebase, en `src/data/movements.ts`. Los nuevos formularios y selectores están separados en `src/components`.

Las transacciones leen y escriben stock de forma conjunta: Firestore vuelve a comprobarlo si otro dispositivo modifica esos documentos. No sustituyen cantidades a partir de una copia antigua cargada en la pantalla.

Se incluyen pruebas de ajustes, decimales, stock insuficiente, ediciones, anulaciones, tareas antiguas, pedidos externos y operaciones concurrentes. Las pruebas de repositorio utilizan un simulador de transacciones; no acceden a Firebase. Para ejecutarlas usa Node.js 24:

```powershell
npm test
npm run lint
npm run build
```

La verificación no modifica datos reales. Los movimientos antiguos se interpretan según las cantidades que ya tienen guardadas: no se reconstruyen ni corrigen automáticamente posibles descuadres históricos.
