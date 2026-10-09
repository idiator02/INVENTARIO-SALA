export const ZONAS = ['Pedidos Externos', 'Bacardi', 'Legendario', 'Barceló', 'Alm. Barcelo', 'VIP', 'Reservados'];
export const ZONAS_REALES = ZONAS.filter(z => z !== 'Pedidos Externos');
export const CATEGORIAS = ['Refrescos', 'Alcohol', 'Extras', 'Joven', 'Menaje'] as const;
export type Categoria = typeof CATEGORIAS[number];
export interface ProductoDB { id: string; nombre: string; categoria: Categoria }
export interface Transfer { producto: string; origen: string; destino: string; cantidad: number }
export interface MovimientoLog extends Transfer {
  id: string;
  fecha: { toDate(): Date } | null;
  completado: boolean;
  archivado?: boolean;
  anulado?: boolean;
  revision?: number;
}
export const formatoNum = (value: number) => value.toLocaleString('es-ES', { maximumFractionDigits: 6, useGrouping: false });
export const round = (value: number) => Math.round(value * 1e6) / 1e6;
export const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
export function parseQuantity(text: string): number {
  if (!/^-?\d+(?:[.,]\d{0,6})?$/.test(text.trim())) return NaN;
  const value = Number(text.replace(',', '.'));
  return Number.isFinite(value) && Math.abs(value) <= 1e9 ? value : NaN;
}
export function validateTransfer(t: Transfer) {
  if (!t.producto.trim() || !ZONAS.includes(t.origen) || !ZONAS.includes(t.destino)) throw new Error('Selecciona producto, origen y destino.');
  if (t.origen === t.destino) throw new Error('El origen y el destino deben ser diferentes.');
  if (!Number.isFinite(t.cantidad) || t.cantidad <= 0 || t.cantidad > 1e9) throw new Error('Introduce una cantidad mayor que cero.');
}
export function effects(t: Transfer, sign = 1): Record<string, number> {
  validateTransfer(t);
  const result: Record<string, number> = {};
  if (t.origen !== 'Pedidos Externos') result[`${t.producto}-${t.origen}`] = -t.cantidad * sign;
  if (t.destino !== 'Pedidos Externos') result[`${t.producto}-${t.destino}`] = t.cantidad * sign;
  return result;
}
export function mergeEffects(...entries: Record<string, number>[]) {
  const result: Record<string, number> = {};
  for (const entry of entries) for (const [key, amount] of Object.entries(entry)) result[key] = round((result[key] ?? 0) + amount);
  return result;
}
export function applyEffects(stock: Record<string, number>, changes: Record<string, number>) {
  const result: Record<string, number> = {};
  for (const [key, delta] of Object.entries(changes)) {
    const current = stock[key] ?? 0;
    if (!Number.isFinite(current) || !Number.isFinite(delta)) throw new Error('Hay una cantidad no válida. Revisa el inventario.');
    const next = round(current + delta);
    if (next < 0) throw new Error(`Stock insuficiente en ${key}. Disponible: ${formatoNum(current)} uds. No se ha guardado ningún cambio.`);
    result[key] = next;
  }
  return result;
}
export function assertCurrent(current: MovimientoLog | undefined, expected: MovimientoLog, allowArchived = false) {
  if (!current || (current.archivado && !allowArchived) || current.anulado) throw new Error('Esta tarea ya se ha terminado o anulado.');
  if (!!current.archivado !== !!expected.archivado || (current.revision ?? 0) !== (expected.revision ?? 0) || current.completado !== expected.completado || current.producto !== expected.producto || current.origen !== expected.origen || current.destino !== expected.destino || current.cantidad !== expected.cantidad) {
    throw new Error('La tarea ha cambiado desde otro dispositivo. Revisa sus datos y vuelve a intentarlo.');
  }
}

// Empty search preserves the working queue; product searches cover all retained
// history, including archived and cancelled movements, without reactivating it.
export function searchTasks(tasks: MovimientoLog[], search: string) {
  const term = normalize(search.trim());
  return term
    ? tasks.filter(task => normalize(task.producto).includes(term))
    : tasks.filter(task => !task.archivado && !task.anulado).sort((a, b) => Number(a.completado) - Number(b.completado));
}
