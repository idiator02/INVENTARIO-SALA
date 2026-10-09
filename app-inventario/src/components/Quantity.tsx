import { formatoNum, parseQuantity, round } from '../domain/inventory';
interface Props { value: string; onChange(value: string): void; signed?: boolean; disabled?: boolean }
export default function Quantity({ value, onChange, signed = false, disabled }: Props) {
  function step(delta: number) {
    const next = round((parseQuantity(value) || 0) + delta);
    onChange(formatoNum(signed ? next : Math.max(0, next)));
  }
  return <div className="quantity-control">
    <button type="button" aria-label="Restar una unidad" disabled={disabled} onClick={() => step(-1)}>−</button>
    <input aria-label={signed ? 'Cantidad a ajustar' : 'Cantidad a mover'} type="text" inputMode="decimal" value={value} placeholder="0" disabled={disabled} onChange={e => { if ((signed ? /^-?\d*[.,]?\d{0,6}$/ : /^\d*[.,]?\d{0,6}$/).test(e.target.value)) onChange(e.target.value); }} />
    <button type="button" aria-label="Sumar una unidad" disabled={disabled} onClick={() => step(1)}>+</button>
  </div>;
}
