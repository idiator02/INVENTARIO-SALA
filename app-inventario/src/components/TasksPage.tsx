import { useRef, useState } from 'react';
import { changeTransfer, completeTransfer, finishTransfers } from '../data/movements';
import { effects, formatoNum, mergeEffects, parseQuantity, round, searchTasks, ZONAS } from '../domain/inventory';
import type { MovimientoLog, ProductoDB } from '../domain/inventory';
import ProductPicker from './ProductPicker';
import StockQuantity from './StockQuantity';
import { formatStock } from '../domain/softDrinks';
interface Props { tasks: MovimientoLog[]; products: ProductoDB[]; favorites: string[]; toggle(id: string): void; stock: Record<string, number>; ready: boolean }
export default function TasksPage({ tasks, products, favorites, toggle, stock, ready }: Props) {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const searching = search.trim().length > 0;
  const [editing, setEditing] = useState<MovimientoLog | null>(null);
  const [undoing, setUndoing] = useState<MovimientoLog | null>(null);
  const [product, setProduct] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [quantity, setQuantity] = useState('');
  const editor = useRef<HTMLDialogElement>(null);
  const undoDialog = useRef<HTMLDialogElement>(null);
  const active = searchTasks(tasks, '');
  const visible = searchTasks(tasks, search);
  const completed = active.filter(t => t.completado);
  const replacement = { producto: product, origen: origin, destino: destination, cantidad: parseQuantity(quantity) };
  let preview: Record<string, number> = {};
  if (editing && Number.isFinite(replacement.cantidad) && replacement.cantidad > 0 && origin !== destination) preview = mergeEffects(effects(editing, -1), effects(replacement));
  async function run(action: () => Promise<void>, success: string) {
    if (lock.current || !ready) return;
    lock.current = true; setBusy(true); setError(''); setNotice('');
    try { await action(); setNotice(success); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se ha podido guardar. Revisa la conexión.'); }
    finally { lock.current = false; setBusy(false); }
  }
  function startEdit(task: MovimientoLog) {
    setEditing(task); setProduct(task.producto); setOrigin(task.origen); setDestination(task.destino); setQuantity(formatoNum(task.cantidad)); setError(''); editor.current?.showModal();
  }
  return <section className="sala-card tasks-page">
    <div className="section-heading"><span className="eyebrow">EQUIPO DE SALA</span><h2>Tareas</h2><p>{active.length - completed.length} pendientes · {completed.length} completadas</p></div>
    <div className="task-search">
      <label className="field-label" htmlFor="task-history-search">Buscar producto en el historial</label>
      <div className="task-search-row"><input id="task-history-search" className="sala-input" type="search" placeholder="Ej.: Absolut, ron…" value={search} onChange={e => setSearch(e.target.value)} aria-describedby="task-search-help" autoComplete="off" />{search && <button type="button" className="secondary-button" onClick={() => setSearch('')}>Limpiar</button>}</div>
      <p id="task-search-help" className="field-help">Busca también en los movimientos terminados para editarlos o anularlos.</p>
      {searching && <p role="status" className="field-help">{visible.length} {visible.length === 1 ? 'movimiento encontrado' : 'movimientos encontrados'}</p>}
    </div>
    {error && !editing && !undoing && <p role="alert" className="error-message">{error}</p>}
    {notice && <p role="status" className="success-message">{notice}</p>}
    {!visible.length && <p className="empty-note">{searching ? 'No hay movimientos de ese producto en el historial.' : 'No hay tareas pendientes ni recientes.'}</p>}
    <div className="task-list">{visible.map(task => <article key={task.id} className={`task-card ${task.completado ? 'completed' : ''}`}>
      <button type="button" className={`task-main ${task.archivado || task.anulado ? 'historical' : ''}`} disabled={busy || !ready || task.archivado || task.anulado} aria-label={`${task.anulado ? 'Movimiento anulado' : task.archivado ? 'Movimiento terminado' : task.completado ? 'Marcar pendiente' : 'Completar'}: ${task.producto}, ${task.destino}`} aria-pressed={task.archivado || task.anulado ? undefined : task.completado} onClick={() => run(() => completeTransfer(task), task.completado ? 'Tarea pendiente. El movimiento se mantiene.' : 'Entrega completada.')}>
        <span className="task-check" aria-hidden="true">{task.anulado ? '×' : task.completado ? '✓' : ''}</span><span className="task-content"><strong>{formatStock(task.cantidad, products.find(p => p.nombre === task.producto)?.categoria)} × {task.producto}</strong><span>{task.origen} → <b>{task.destino}</b></span><small>{task.fecha?.toDate().toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) ?? 'Guardando fecha…'}</small><small className="task-state">{task.anulado ? 'Anulado · sin efecto en inventario' : task.archivado ? 'Terminado · disponible para corregir' : task.completado ? 'Completado' : 'Pendiente'}</small></span>
      </button>
      {!task.anulado && <div className="task-actions"><button type="button" disabled={busy || !ready} onClick={() => startEdit(task)}>Editar</button><button type="button" className="danger-link" disabled={busy || !ready} onClick={() => { setUndoing(task); setError(''); undoDialog.current?.showModal(); }}>Anular movimiento</button></div>}
    </article>)}</div>
    {!searching && !!completed.length && <button type="button" className="primary-button finish-button" disabled={busy || !ready} onClick={() => run(() => finishTransfers(completed), 'Tareas terminadas. El inventario se mantiene.')}>{busy ? 'Guardando…' : `Terminar tareas completadas (${completed.length})`}</button>}
    <dialog ref={editor} onClose={() => { setEditing(null); setError(''); }} className="edit-dialog" onCancel={e => { if (busy) e.preventDefault(); }} aria-labelledby="edit-title">
      <h3 id="edit-title">Editar traspaso</h3><p className="field-help">Se corregirá este movimiento, sin duplicarlo.</p>
      <fieldset disabled={busy} className="form-stack">
        <ProductPicker products={products} value={product} onChange={setProduct} favorites={favorites} toggle={toggle} disabled={busy} />
        <label className="field-label">Origen<select className="sala-input" value={origin} onChange={e => setOrigin(e.target.value)}>{ZONAS.map(z => <option key={z}>{z}</option>)}</select></label>
        <label className="field-label">Destino<select className="sala-input" value={destination} onChange={e => setDestination(e.target.value)}>{ZONAS.map(z => <option key={z}>{z}</option>)}</select></label>
        <StockQuantity category={products.find(p => p.nombre === product)?.categoria} value={quantity} onChange={setQuantity} disabled={busy} />
        <div className="edit-preview">{Object.entries(preview).map(([key, delta]) => <p key={key}>{key}: {formatoNum(stock[key] ?? 0)} → <strong className={(stock[key] ?? 0) + delta < 0 ? 'stock-error' : ''}>{formatoNum(round((stock[key] ?? 0) + delta))}</strong></p>)}</div>
        {error && <p role="alert" className="error-message">{error}</p>}
        <div className="dialog-actions"><button type="button" className="secondary-button" onClick={() => { editor.current?.close(); setEditing(null); setError(''); }}>Cancelar</button><button type="button" className="primary-button" disabled={!ready || busy || !product || !Number.isFinite(replacement.cantidad) || replacement.cantidad <= 0} onClick={() => run(async () => { if (!editing) return; if (!products.some(p => p.nombre === product) && product !== editing.producto) throw new Error('Selecciona un producto disponible.'); await changeTransfer(editing, replacement); editor.current?.close(); setEditing(null); }, 'Traspaso corregido.')}>{busy ? 'Guardando…' : 'Guardar cambios'}</button></div>
      </fieldset>
    </dialog>
    <dialog ref={undoDialog} onClose={() => { setUndoing(null); setError(''); }} className="edit-dialog" aria-labelledby="undo-title" onCancel={e => { if (busy) e.preventDefault(); }}>
      <h3 id="undo-title">¿Anular este movimiento?</h3><p className="field-help">{undoing && `${formatoNum(undoing.cantidad)} × ${undoing.producto}: ${undoing.origen} → ${undoing.destino}`}</p><p>Se devolverán las unidades al origen y se descontarán del destino. Si falta stock, no se anulará.</p>
      {error && <p role="alert" className="error-message">{error}</p>}
      <div className="dialog-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => { undoDialog.current?.close(); setUndoing(null); setError(''); }}>Cancelar</button><button type="button" className="primary-button" disabled={busy || !ready} onClick={() => run(async () => { if (undoing) await changeTransfer(undoing); undoDialog.current?.close(); setUndoing(null); }, 'Movimiento anulado y existencias restauradas.')}>{busy ? 'Guardando…' : 'Anular movimiento'}</button></div>
    </dialog>
  </section>;
}
