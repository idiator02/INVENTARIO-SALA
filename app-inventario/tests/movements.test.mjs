import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const double = new URL('./firestore-double.mjs', import.meta.url).href;
registerHooks({ resolve(specifier, context, next) { if (specifier === 'firebase/firestore' || specifier === '../firebase.ts') return { url: double, shortCircuit: true }; return next(specifier, context); } });
const repo = await import('../src/data/movements.ts');
const domain = await import('../src/domain/inventory.ts');
const mock = await import(double);
const transfer = { producto: 'Absolut', origen: 'Bacardi', destino: 'VIP', cantidad: 3 };
const stock = (a = 10, b = 0) => ({ 'inventario/Absolut-Bacardi': { cantidad: a }, 'inventario/Absolut-VIP': { cantidad: b } });
const qty = zone => mock.data(`inventario/Absolut-${zone}`)?.cantidad ?? 0;
const current = () => mock.documents('movimientos/')[0];
test('positive and negative decimal adjustments create no tasks', async () => {
 mock.seed(stock()); await repo.adjustInventory('Absolut', 'Bacardi', 1.5); await repo.adjustInventory('Absolut', 'Bacardi', -2.25);
 assert.equal(qty('Bacardi'), 9.25); assert.deepEqual(mock.documents('movimientos/'), []);
});
test('an adjustment cannot make stock negative', async () => {
 mock.seed(stock(1)); await assert.rejects(repo.adjustInventory('Absolut', 'Bacardi', -2), /Stock insuficiente/); assert.equal(qty('Bacardi'), 1);
});
test('transfer updates stock at creation, completion changes no stock', async () => {
 mock.seed(stock()); await repo.createTransfer(transfer); assert.equal(qty('Bacardi'), 7); assert.equal(qty('VIP'), 3);
 await repo.completeTransfer(current()); assert.equal(current().completado, true); assert.equal(qty('Bacardi'), 7); assert.equal(qty('VIP'), 3);
 await repo.completeTransfer(current()); assert.equal(current().completado, false); assert.equal(qty('VIP'), 3);
});
test('insufficient transfer writes neither stock nor task', async () => {
 mock.seed(stock(2)); await assert.rejects(repo.createTransfer(transfer), /Stock insuficiente/); assert.equal(qty('Bacardi'), 2); assert.equal(qty('VIP'), 0); assert.equal(current(), undefined);
});
test('two concurrent phones cannot spend the same stock', async () => {
 mock.seed(stock(3)); const results = await Promise.allSettled([repo.createTransfer(transfer), repo.createTransfer(transfer)]);
 assert.equal(results.filter(r => r.status === 'fulfilled').length, 1); assert.equal(qty('Bacardi'), 0); assert.equal(qty('VIP'), 3); assert.equal(mock.documents('movimientos/').length, 1);
});
test('concurrent adjustments are accumulated, not overwritten', async () => {
 mock.seed(stock()); await Promise.all([repo.adjustInventory('Absolut', 'Bacardi', 2), repo.adjustInventory('Absolut', 'Bacardi', 1.5)]); assert.equal(qty('Bacardi'), 13.5);
});
test('edit applies the net difference, keeping one movement', async () => {
 mock.seed(stock()); await repo.createTransfer(transfer); await repo.changeTransfer(current(), { ...transfer, cantidad: 4.5 });
 assert.equal(qty('Bacardi'), 5.5); assert.equal(qty('VIP'), 4.5); assert.equal(mock.documents('movimientos/').length, 1);
});
test('edit supports a different product, origin and destination', async () => {
 mock.seed({ ...stock(), 'inventario/Ron-Barceló': { cantidad: 8 } }); await repo.createTransfer(transfer);
 await repo.changeTransfer(current(), { producto: 'Ron', origen: 'Barceló', destino: 'Reservados', cantidad: 1.5 });
 assert.equal(qty('Bacardi'), 10); assert.equal(qty('VIP'), 0); assert.equal(mock.data('inventario/Ron-Barceló').cantidad, 6.5); assert.equal(mock.data('inventario/Ron-Reservados').cantidad, 1.5);
});
test('edit failure leaves original stock and movement intact', async () => {
 mock.seed(stock()); await repo.createTransfer(transfer); const before = current(); await assert.rejects(repo.changeTransfer(before, { ...transfer, cantidad: 11 }), /Stock insuficiente/);
 assert.deepEqual(current(), before); assert.equal(qty('Bacardi'), 7); assert.equal(qty('VIP'), 3);
});
test('undo restores stock and keeps archived cancelled record', async () => {
 mock.seed(stock()); await repo.createTransfer(transfer); await repo.changeTransfer(current()); assert.equal(qty('Bacardi'), 10); assert.equal(qty('VIP'), 0); assert.equal(current().anulado, true);
 await assert.rejects(repo.changeTransfer(current()), /terminado o anulado/); assert.equal(qty('Bacardi'), 10);
});
test('undo is blocked if destination stock was moved elsewhere', async () => {
 mock.seed(stock()); await repo.createTransfer(transfer); const first = current(); await repo.createTransfer({ ...transfer, origen: 'VIP', destino: 'Barceló' });
 await assert.rejects(repo.changeTransfer(first), /Stock insuficiente/); assert.equal(qty('Bacardi'), 7); assert.equal(qty('VIP'), 0); assert.equal(current().anulado, undefined);
});
test('unchanged edit works after onward transfer', async () => {
 mock.seed(stock()); await repo.createTransfer(transfer); const first = current(); await repo.createTransfer({ ...transfer, origen: 'VIP', destino: 'Barceló' }); await repo.changeTransfer(first, transfer); assert.equal(qty('Bacardi'), 7); assert.equal(qty('VIP'), 0);
});
test('stale edits from another device are rejected', async () => {
 mock.seed(stock()); await repo.createTransfer(transfer); const first = current(); await repo.changeTransfer(first, { ...transfer, cantidad: 2 }); await assert.rejects(repo.changeTransfer(first), /otro dispositivo/); assert.equal(qty('Bacardi'), 8);
});
test('simultaneous undo only reverses once', async () => {
 mock.seed(stock()); await repo.createTransfer(transfer); const item = current(); const results = await Promise.allSettled([repo.changeTransfer(item), repo.changeTransfer(item)]); assert.equal(results.filter(r => r.status === 'fulfilled').length, 1); assert.equal(qty('Bacardi'), 10);
});
test('finish archives only completed tasks without changing stock', async () => {
 mock.seed(stock()); await repo.createTransfer(transfer); await repo.completeTransfer(current()); await repo.finishTransfers(mock.documents('movimientos/')); assert.equal(current().archivado, true); assert.equal(qty('Bacardi'), 7); assert.equal(qty('VIP'), 3);
});
test('finish does not archive a task reopened on another phone', async () => {
 mock.seed(stock()); await repo.createTransfer(transfer); await repo.completeTransfer(current()); const list = mock.documents('movimientos/'); await repo.completeTransfer(current()); await repo.finishTransfers(list); assert.equal(current().archivado, false);
});
test('external orders remain virtual and can supply inventory', async () => {
 mock.seed(stock(0)); await repo.createTransfer({ ...transfer, origen: 'Pedidos Externos' }); assert.equal(qty('VIP'), 3); assert.equal(mock.data('inventario/Absolut-Pedidos Externos'), undefined); await repo.changeTransfer(current()); assert.equal(qty('VIP'), 0);
});
test('outgoing external order can be undone', async () => {
 mock.seed(stock()); await repo.createTransfer({ ...transfer, destino: 'Pedidos Externos' }); assert.equal(qty('Bacardi'), 7); await repo.changeTransfer(current()); assert.equal(qty('Bacardi'), 10);
});
test('legacy tasks without revision remain editable', async () => {
 mock.seed({ ...stock(7, 3), 'movimientos/old': { ...transfer, completado: false, archivado: false } }); await repo.changeTransfer(current(), { ...transfer, cantidad: 2 }); assert.equal(qty('Bacardi'), 8); assert.equal(qty('VIP'), 2);
});
test('decimal arithmetic and invalid input', () => {
 assert.equal(domain.parseQuantity('1,5'), 1.5); assert.ok(Number.isNaN(domain.parseQuantity('2abc'))); assert.ok(Number.isNaN(domain.parseQuantity('')));
 assert.equal(domain.applyEffects({ x: 0.3 }, { x: -0.1 }).x, 0.2);
 assert.throws(() => domain.effects({ ...transfer, cantidad: -1 })); assert.throws(() => domain.effects({ ...transfer, destino: transfer.origen }));
});
test('product search includes archived and cancelled movements, ignoring accents and case', () => {
 const items = [{ ...transfer, id: '1', producto: 'Ron Barceló', completado: true, archivado: true }, { ...transfer, id: '2', producto: 'Ron Barceló', completado: false, archivado: true, anulado: true }, { ...transfer, id: '3', completado: false }];
 assert.deepEqual(domain.searchTasks(items, ' BARCELO ').map(t => t.id), ['1', '2']);
 assert.deepEqual(domain.searchTasks(items, '').map(t => t.id), ['3']);
 assert.deepEqual(domain.searchTasks(items, 'no existe'), []);
});
test('archived movement can be corrected without reactivating or duplicating it', async () => {
 mock.seed(stock()); await repo.createTransfer(transfer); await repo.completeTransfer(current()); await repo.finishTransfers([current()]);
 await repo.changeTransfer(current(), { ...transfer, cantidad: 1.5 });
 assert.equal(qty('Bacardi'), 8.5); assert.equal(qty('VIP'), 1.5); assert.equal(current().archivado, true); assert.equal(current().completado, true); assert.equal(mock.documents('movimientos/').length, 1);
 await assert.rejects(repo.completeTransfer(current()), /terminado o anulado/);
});
test('archived movement can be annulled only once', async () => {
 mock.seed(stock()); await repo.createTransfer(transfer); await repo.completeTransfer(current()); await repo.finishTransfers([current()]);
 await repo.changeTransfer(current()); assert.equal(qty('Bacardi'), 10); assert.equal(qty('VIP'), 0); assert.equal(current().anulado, true);
 await assert.rejects(repo.changeTransfer(current(), transfer), /terminado o anulado/);
});
test('historical correction still blocks insufficient stock', async () => {
 mock.seed(stock()); await repo.createTransfer(transfer); await repo.completeTransfer(current()); await repo.finishTransfers([current()]);
 const before = current(); await assert.rejects(repo.changeTransfer(before, { ...transfer, cantidad: 11 }), /Stock insuficiente/); assert.deepEqual(current(), before); assert.equal(qty('VIP'), 3);
});
const soda = await import('../src/domain/softDrinks.ts');
test('soft drinks use 24 bottles per box with exact loose units', () => {
 assert.equal(soda.combineBottles('4', '12'), 108);
 assert.equal(soda.formatStock(108, 'Refrescos'), '4-12 = 108');
 assert.equal(soda.formatStock(48, 'Refrescos'), '2-0 = 48');
 assert.equal(soda.formatStock(0, 'Refrescos'), '0-0 = 0');
 assert.equal(soda.formatStock(23, 'Refrescos'), '0-23 = 23');
 assert.equal(soda.formatStock(24, 'Refrescos'), '1-0 = 24');
 assert.equal(soda.formatStock(soda.combineBottles('0', '30'), 'Refrescos'), '1-6 = 30');
 assert.equal(soda.formatStock(1.5, 'Alcohol'), '1,5');
 assert.equal(soda.formatStock(24.5, 'Refrescos'), '1-0,5 = 24,5');
});
test('box adjustments allow negatives without losing units', async () => {
 mock.seed({ 'inventario/Coca Cola-Bacardi': { cantidad: 108 } });
 await repo.adjustInventory('Coca Cola', 'Bacardi', soda.combineBottles('-1', '-12'));
 assert.equal(mock.data('inventario/Coca Cola-Bacardi').cantidad, 72);
 await assert.rejects(repo.adjustInventory('Coca Cola', 'Bacardi', soda.combineBottles('-4', '0')), /Stock insuficiente/);
 assert.equal(mock.data('inventario/Coca Cola-Bacardi').cantidad, 72);
 assert.ok(Number.isNaN(soda.combineBottles('-', '2')));
 assert.ok(Number.isNaN(soda.combineBottles('1,5', '2')));
});
test('box transfer and correction preserve stored bottle totals', async () => {
 mock.seed({ 'inventario/Coca Cola-Bacardi': { cantidad: 108 }, 'inventario/Coca Cola-VIP': { cantidad: 24 } });
 const value = { ...transfer, producto: 'Coca Cola', cantidad: soda.combineBottles('2', '3') };
 await repo.createTransfer(value);
 assert.equal(mock.data('inventario/Coca Cola-Bacardi').cantidad, 57);
 assert.equal(mock.data('inventario/Coca Cola-VIP').cantidad, 75);
 await repo.changeTransfer(current(), { ...value, cantidad: soda.combineBottles('1', '1') });
 assert.equal(mock.data('inventario/Coca Cola-Bacardi').cantidad, 83);
 assert.equal(mock.data('inventario/Coca Cola-VIP').cantidad, 49);
 assert.equal(soda.formatStock(83 + 49, 'Refrescos'), '5-12 = 132');
});
