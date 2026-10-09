import { useState } from 'react';
import { formatoNum, parseQuantity } from '../domain/inventory';
import { BOTTLES_PER_BOX, combineBottles, isSoftDrink, splitBottles } from '../domain/softDrinks';
import Quantity from './Quantity';
interface Props { value: string; onChange(value: string): void; category?: string; signed?: boolean; disabled?: boolean }
function initialDraft(value: string) {
  const total = parseQuantity(value);
  const { boxes, loose } = splitBottles(Number.isFinite(total) ? total : 0);
  return { value, boxes: value ? formatoNum(boxes) : '', loose: value ? formatoNum(loose) : '' };
}
function BoxQuantity({ value, onChange, signed = false, disabled }: Props) {
  const [draft, setDraft] = useState(() => initialDraft(value));
  // Parent resets after save and when opening another movement must clear both
  // fields. While typing, keep the entered split (e.g. 0 boxes + 30 loose).
  if (draft.value !== value) setDraft(initialDraft(value));
  function update(field: 'boxes' | 'loose', text: string) {
    const next = { ...draft, [field]: text };
    const amount = combineBottles(next.boxes, next.loose);
    next.value = Number.isFinite(amount) ? formatoNum(amount) : '';
    setDraft(next); onChange(next.value);
  }
  return <div className="box-quantity">
    <div className="box-quantity-grid">{(['boxes', 'loose'] as const).map(field => {
      const title = field === 'boxes' ? 'Cajas' : 'Sueltas';
      return <div className="box-field" key={field}>
        <label><span className="field-label">{title}{field === 'boxes' ? ` (${BOTTLES_PER_BOX} uds)` : ''}</span>
          <input aria-label={title} type="text" inputMode={field === 'boxes' ? 'numeric' : 'decimal'} placeholder="0" value={draft[field]} disabled={disabled} onChange={e => {
            const pattern = field === 'boxes' ? (signed ? /^-?\d*$/ : /^\d*$/) : (signed ? /^-?\d*[.,]?\d{0,6}$/ : /^\d*[.,]?\d{0,6}$/);
            if (pattern.test(e.target.value)) update(field, e.target.value);
          }} />
        </label>
        <div className="box-step-buttons"><button type="button" aria-label={`Restar ${field === 'boxes' ? 'una caja' : 'una suelta'}`} disabled={disabled} onClick={() => { const next = (parseQuantity(draft[field]) || 0) - 1; update(field, formatoNum(signed ? next : Math.max(0, next))); }}>−</button><button type="button" aria-label={`Sumar ${field === 'boxes' ? 'una caja' : 'una suelta'}`} disabled={disabled} onClick={() => update(field, formatoNum((parseQuantity(draft[field]) || 0) + 1))}>+</button></div>
      </div>;
    })}</div>
    <p className="box-total" aria-live="polite">Total: <strong>{Number.isFinite(parseQuantity(value)) ? formatoNum(parseQuantity(value)) : '—'} botellines</strong></p>
    <p className="field-help">Cajas × 24 + sueltas.{signed ? ' Para retirar, introduce cantidades negativas.' : ''}</p>
  </div>;
}
export default function StockQuantity(props: Props) {
  return isSoftDrink(props.category) ? <BoxQuantity {...props} /> : <Quantity {...props} />;
}
