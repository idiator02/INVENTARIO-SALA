import { useRef, useState } from 'react';
import ProductPicker from './ProductPicker';
import StockQuantity from './StockQuantity';
import { formatStock, isSoftDrink } from '../domain/softDrinks';
import { adjustInventory } from '../data/movements';
import { parseQuantity, round, ZONAS_REALES } from '../domain/inventory';
import type { ProductoDB } from '../domain/inventory';
interface Props { products: ProductoDB[]; stock: Record<string, number>; favorites: string[]; toggle(id: string): void; ready: boolean }
export default function InventoryPage({ products, stock, favorites, toggle, ready }: Props) {
  const [zone, setZone] = useState(ZONAS_REALES[0]);
  const [product, setProduct] = useState('');
  const [quantity, setQuantity] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const category = products.find(p => p.nombre === product)?.categoria;
  const amount = parseQuantity(quantity);
  const current = stock[`${product}-${zone}`] ?? 0;
  async function save() {
    if (lock.current || !ready) return;
    lock.current = true; setBusy(true); setMessage(''); setError('');
    try {
      if (!products.some(p => p.nombre === product)) throw new Error('Selecciona un producto disponible.');
      await adjustInventory(product, zone, amount);
      setQuantity(''); setMessage('Inventario actualizado.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se ha podido guardar. Comprueba la conexión.'); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="sala-card">
    <div className="section-heading"><span className="eyebrow">EXISTENCIAS</span><h2>Ajustar inventario</h2><p>Añade o retira unidades de una ubicación.</p></div>
    <fieldset disabled={busy || !ready} className="form-stack">
      <label className="field-label">Barra o almacén<select className="sala-input" value={zone} onChange={e => { setZone(e.target.value); setMessage(''); setError(''); }}>{ZONAS_REALES.map(z => <option key={z}>{z}</option>)}</select></label>
      <div><p className="field-label">Producto</p><ProductPicker products={products} value={product} onChange={p => { setProduct(p); setMessage(''); setError(''); }} favorites={favorites} toggle={toggle} disabled={busy || !ready} /></div>
      <div><p className="field-label text-center">Cantidad a añadir o retirar</p><StockQuantity category={category} value={quantity} onChange={v => { setQuantity(v); setMessage(''); setError(''); }} signed disabled={busy || !ready} />{!isSoftDrink(category) && <p className="field-help">Usa − para retirar unidades. Admite decimales.</p>}</div>
      <div className="stock-panel"><span>{zone}: <strong>{formatStock(current, category)} uds</strong></span>{product && Number.isFinite(amount) && <span className={current + amount < 0 ? 'stock-error' : 'stock-next'}>Después: {formatStock(round(current + amount), category)} uds</span>}</div>
      {error && <p role="alert" className="error-message">{error}</p>}{message && <p role="status" className="success-message">{message}</p>}
      <button type="button" className="primary-button" disabled={busy || !ready || !product || !Number.isFinite(amount) || amount === 0} onClick={save}>{busy ? 'Guardando…' : 'Aceptar'}</button>
    </fieldset>
  </section>;
}
