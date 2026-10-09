import { useId, useRef, useState } from 'react';
import type { ProductoDB } from '../domain/inventory';
import { normalize } from '../domain/inventory';
interface Props { products: ProductoDB[]; value: string; onChange(value: string): void; favorites: string[]; toggle(id: string): void; disabled?: boolean }
export default function ProductPicker({ products, value, onChange, favorites, toggle, disabled }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState('');
  const titleId = useId();
  const list = products.filter(p => normalize(p.nombre).includes(normalize(filter))).sort((a, b) => Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)) || a.nombre.localeCompare(b.nombre, 'es'));
  return <div className="product-picker">
    <button type="button" className="picker-trigger" disabled={disabled} aria-haspopup="dialog" onClick={() => { setFilter(''); dialog.current?.showModal(); search.current?.focus(); }}>
      <span>{value || 'Seleccionar producto'}</span><span aria-hidden="true">⌄</span>
    </button>
    <dialog ref={dialog} className="picker-dialog" aria-labelledby={titleId} onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div className="picker-panel">
        <div className="picker-heading"><h3 id={titleId}>Selecciona producto</h3><button type="button" aria-label="Cerrar productos" onClick={() => dialog.current?.close()}>✕</button></div>
        <input ref={search} type="search" aria-label="Buscar producto" placeholder="Buscar producto…" value={filter} onChange={e => setFilter(e.target.value)} className="sala-input" autoComplete="off" />
        <p className="picker-hint">Marca ★ para tener tus favoritos al principio.</p>
        <div className="picker-results">
          {list.length === 0 && <p className="empty-note">No se han encontrado productos.</p>}
          {list.map(p => <div key={p.id} className={`picker-row ${value === p.nombre ? 'selected' : ''}`}>
            <button type="button" className="picker-option" onClick={() => { onChange(p.nombre); dialog.current?.close(); }}>{p.nombre}{value === p.nombre && <span aria-hidden="true">✓</span>}</button>
            <button type="button" className={`favorite ${favorites.includes(p.id) ? 'active' : ''}`} aria-label={`${favorites.includes(p.id) ? 'Quitar de' : 'Añadir a'} favoritos ${p.nombre}`} aria-pressed={favorites.includes(p.id)} onClick={() => toggle(p.id)}>{favorites.includes(p.id) ? '★' : '☆'}</button>
          </div>)}
        </div>
      </div>
    </dialog>
  </div>;
}
