import { formatoNum, parseQuantity, round } from './inventory.ts';
export const BOTTLES_PER_BOX = 24;
export const isSoftDrink = (category?: string) => category === 'Refrescos';
export function splitBottles(total: number) {
  const boxes = Math.trunc(total / BOTTLES_PER_BOX);
  return { boxes, loose: round(total - boxes * BOTTLES_PER_BOX) };
}
export function combineBottles(boxesText: string, looseText: string) {
  const boxes = boxesText.trim() === '' ? 0 : parseQuantity(boxesText);
  const loose = looseText.trim() === '' ? 0 : parseQuantity(looseText);
  if (!Number.isInteger(boxes) || !Number.isFinite(loose)) return NaN;
  const total = round(boxes * BOTTLES_PER_BOX + loose);
  return Math.abs(total) <= 1e9 ? total : NaN;
}
export function formatStock(total: number, category?: string) {
  if (!isSoftDrink(category)) return formatoNum(total);
  const { boxes, loose } = splitBottles(Math.abs(total));
  const breakdown = `${formatoNum(boxes)}-${formatoNum(loose)}`;
  return `${total < 0 ? `−(${breakdown})` : breakdown} = ${formatoNum(total)}`;
}
