import { useState } from 'react';
export function useFavorites() {
  const [favorites, setFavorites] = useState<string[]>(() => {
    try { const value: unknown = JSON.parse(localStorage.getItem('sala:favorite-products') ?? '[]'); return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []; } catch { return []; }
  });
  function toggle(id: string) {
    setFavorites(current => {
      const next = current.includes(id) ? current.filter(item => item !== id) : [...current, id];
      try { localStorage.setItem('sala:favorite-products', JSON.stringify(next)); } catch { /* Still usable if storage is unavailable. */ }
      return next;
    });
  }
  return { favorites, toggle };
}
