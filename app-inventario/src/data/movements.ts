import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import type { Transaction } from 'firebase/firestore';
import { db } from '../firebase.ts';
import { applyEffects, assertCurrent, effects, mergeEffects, ZONAS_REALES } from '../domain/inventory.ts';
import type { MovimientoLog, Transfer } from '../domain/inventory.ts';

// All stock reads occur inside the same transaction as the writes. Firestore
// retries on concurrent edits, so no movement can overwrite another phone.
async function readStock(tx: Transaction, changes: Record<string, number>) {
  const entries = await Promise.all(Object.keys(changes).map(async key => {
    const snap = await tx.get(doc(db, 'inventario', key));
    return [key, snap.exists() ? snap.data().cantidad ?? 0 : 0] as const;
  }));
  return Object.fromEntries(entries);
}
function writeStock(tx: Transaction, stock: Record<string, number>) {
  for (const [key, cantidad] of Object.entries(stock)) tx.set(doc(db, 'inventario', key), { cantidad }, { merge: true });
}
export async function adjustInventory(producto: string, zona: string, amount: number) {
  if (!producto || !ZONAS_REALES.includes(zona) || !Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1e9) throw new Error('Selecciona producto y ubicación e introduce un ajuste distinto de cero.');
  const changes = { [`${producto}-${zona}`]: amount };
  await runTransaction(db, async tx => {
    const stock = await readStock(tx, changes);
    writeStock(tx, applyEffects(stock, changes));
  });
}
export async function createTransfer(value: Transfer) {
  const changes = effects(value);
  const ref = doc(collection(db, 'movimientos'));
  await runTransaction(db, async tx => {
    const stock = await readStock(tx, changes);
    writeStock(tx, applyEffects(stock, changes));
    tx.set(ref, { ...value, completado: false, archivado: false, revision: 1, fecha: serverTimestamp() });
  });
}
export async function changeTransfer(expected: MovimientoLog, replacement?: Transfer) {
  if (replacement) effects(replacement);
  await runTransaction(db, async tx => {
    const ref = doc(db, 'movimientos', expected.id);
    const snapshot = await tx.get(ref);
    const current = snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } as MovimientoLog : undefined;
    assertCurrent(current, expected, true);
    // Calculate the net difference first: an unchanged transfer remains editable
    // even after its original destination stock has been moved elsewhere.
    const changes = mergeEffects(effects(current!, -1), replacement ? effects(replacement) : {});
    const stock = await readStock(tx, changes);
    writeStock(tx, applyEffects(stock, changes));
    tx.update(ref, replacement
      ? { ...replacement, revision: (current!.revision ?? 0) + 1, modificado: serverTimestamp() }
      : { anulado: true, archivado: true, revision: (current!.revision ?? 0) + 1, modificado: serverTimestamp() });
  });
}
export async function completeTransfer(expected: MovimientoLog) {
  await runTransaction(db, async tx => {
    const ref = doc(db, 'movimientos', expected.id);
    const snap = await tx.get(ref);
    const current = snap.exists() ? { ...snap.data(), id: snap.id } as MovimientoLog : undefined;
    assertCurrent(current, expected);
    tx.update(ref, { completado: !current!.completado, revision: (current!.revision ?? 0) + 1 });
  });
}
export async function finishTransfers(items: MovimientoLog[]) {
  // A bounded group keeps each transaction below Firestore's write limit.
  for (let start = 0; start < items.length; start += 200) {
    await runTransaction(db, async tx => {
      const refs = items.slice(start, start + 200).map(item => doc(db, 'movimientos', item.id));
      const snapshots = await Promise.all(refs.map(ref => tx.get(ref)));
      snapshots.forEach(snap => {
        const value = snap.data();
        // Do not finish a task another phone has reopened while we were waiting.
        if (value?.completado && !value.archivado && !value.anulado) tx.update(snap.ref, { archivado: true, revision: (value.revision ?? 0) + 1 });
      });
    });
  }
}
