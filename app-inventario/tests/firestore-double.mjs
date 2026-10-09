// Optimistic transaction double: validates read versions before committing,
// retries conflicts, and applies all buffered writes atomically.
const store = new Map(); let serial = 0;
export const db = {};
export function seed(values) { store.clear(); serial = 0; for (const [key, value] of Object.entries(values)) store.set(key, { version: 1, value: structuredClone(value) }); }
export function data(key) { return structuredClone(store.get(key)?.value); }
export function documents(prefix) { return [...store].filter(([key]) => key.startsWith(prefix)).map(([key, record]) => ({ id: key.split('/').at(-1), ...structuredClone(record.value) })); }
export const collection = (_db, path) => ({ path });
export function doc(parent, path, id) { const key = id !== undefined ? `${path}/${id}` : `${parent.path}/${path ?? `auto${++serial}`}`; return { path: key, id: key.split('/').at(-1) }; }
export const serverTimestamp = () => ({ seconds: 1 });
export async function runTransaction(_db, callback) {
 for (let attempt = 0; attempt < 20; attempt++) {
  const reads = new Map(); const writes = [];
  const tx = {
   async get(ref) {
    if (writes.length) throw Error('Transaction read after write');
    const record = store.get(ref.path); reads.set(ref.path, record?.version ?? 0);
    const value = structuredClone(record?.value);
    return { ref, id: ref.id, exists: () => value !== undefined, data: () => structuredClone(value) };
   },
   set(ref, value, options) { writes.push({ ref, value, merge: options?.merge }); },
   update(ref, value) { writes.push({ ref, value, merge: true }); }
  };
  const result = await callback(tx);
  if ([...reads].some(([key, version]) => (store.get(key)?.version ?? 0) !== version)) continue;
  for (const { ref, value, merge } of writes) {
   const old = store.get(ref.path);
   store.set(ref.path, { version: (old?.version ?? 0) + 1, value: merge ? { ...old?.value, ...value } : value });
  }
  return result;
 }
 throw Error('Too many conflicts');
}
