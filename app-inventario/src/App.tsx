import { useState, useEffect, Fragment } from 'react';
import { collection, doc, onSnapshot, writeBatch } from 'firebase/firestore';
import { db } from './firebase'; 

const ZONAS = ['Pedidos Externos', 'Bacardi', 'Legendario', 'Barceló', 'VIP', 'Reservados'];
const ZONAS_REALES = ZONAS.filter(z => z !== 'Pedidos Externos'); 

const PRODUCTOS = {
  'Refrescos': [
    'Agua', 'Coca Cola', 'Coca Cola Zero', 'Fanta Limón', 'Fanta Naranja', 
    'Limón & Nada', 'Monster', 'Power', 'Sprite', 'Tónica', 'Tónica Fresa', 
    'Zumo Naranja', 'Zumo Piña'
  ],
  'Alcohol': [
    'Absolut', 'Absolut Tabasco', 'Alpha', 'Bacardí', "Ballantine's", "Ballantine's 10", 
    'Barceló', 'Beefeater', 'Beefeater Pink', 'Beluga 0,7L', 'Beluga 1,75L', 
    'Belvedere', 'Belvedere 1,75L', 'Belvedere 3L', 'Belvedere 6L', 'Black Label', 
    'Blue Label', 'Brugal', 'DYC 8', 'Eristoff Black', 'Havana', "Jack Daniel's", 
    'Larios 12', 'Legendario', 'Licor 43', 'Malavita', 'Red Label', 'Rives', 
    'Seagram', 'Seagram 0,0', 'Vodka Lobo', 'White Label'
  ],
  'Extras': [
    'Anís del Mono', 'Fireball', 'Jägermeister', 'Lobo Amarillo', 'Lobo Azul', 
    'Lobo Naranja', 'Lobo Rojo', 'Lobo Rosa', 'Lobo Verde', 'Malibú', 'Moet', 
    'Moet Ice', 'Ponchito', 'Teq.Cal. Chocolate', 'Teq.Cal. Rosa', 'Tequila Olmeca'
  ],
  'Joven': [
    'Blue Tropic', 'Granadina', 'Lima', 'Manzana', 'Mora'
  ]
};

type Categoria = keyof typeof PRODUCTOS;

export default function App() {
  const [vistaActiva, setVistaActiva] = useState<'movimientos' | 'global'>('movimientos');

  const [categoriaActiva, setCategoriaActiva] = useState<Categoria>('Refrescos');
  const [producto, setProducto] = useState(PRODUCTOS['Refrescos'][0]);
  const [origen, setOrigen] = useState(ZONAS[0]); 
  const [destino, setDestino] = useState(ZONAS[4]); 
  const [movimiento, setMovimiento] = useState(0);
  const [estadoBoton, setEstadoBoton] = useState<'normal' | 'guardando' | 'exito'>('normal');

  const [inventario, setInventario] = useState<Record<string, number>>({});

  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'inventario'), (snapshot) => {
      const inventarioNube: Record<string, number> = {};
      snapshot.forEach((documento) => {
        inventarioNube[documento.id] = documento.data().cantidad || 0;
      });
      setInventario(inventarioNube);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    setProducto(PRODUCTOS[categoriaActiva][0]);
    setMovimiento(0);
  }, [categoriaActiva]);

  const getStockActual = (prod: string, zona: string) => {
    if (zona === 'Pedidos Externos') return 0;
    return inventario[`${prod}-${zona}`] || 0;
  };

  const stockInicial = getStockActual(producto, origen);
  const esNegativo = origen !== 'Pedidos Externos' && (stockInicial - movimiento < 0);
  
  let stockTrasMovimiento = stockInicial - movimiento;
  if (origen === 'Pedidos Externos' || stockTrasMovimiento < 0) {
    stockTrasMovimiento = 0;
  }

  const registrarMovimiento = async () => {
    if (movimiento === 0 || estadoBoton !== 'normal') return;
    if (origen === destino) {
      alert('⚠️ El origen y el destino no pueden ser la misma barra.');
      return;
    }

    setEstadoBoton('guardando');

    try {
      const batch = writeBatch(db);
      const refOrigen = doc(db, 'inventario', `${producto}-${origen}`);
      const refDestino = doc(db, 'inventario', `${producto}-${destino}`);

      const nuevoStockOrigen = esNegativo ? 0 : stockInicial - movimiento;
      const stockDestinoActual = getStockActual(producto, destino);
      const nuevoStockDestino = stockDestinoActual + movimiento;

      if (origen !== 'Pedidos Externos') {
        batch.set(refOrigen, { cantidad: nuevoStockOrigen }, { merge: true });
      }
      if (destino !== 'Pedidos Externos') {
        batch.set(refDestino, { cantidad: nuevoStockDestino }, { merge: true });
      }

      await batch.commit();

      setMovimiento(0);
      setEstadoBoton('exito');
      setTimeout(() => setEstadoBoton('normal'), 1500);
      
    } catch (error) {
      console.error("Error conectando con Firebase:", error);
      alert("❌ Error al guardar. Revisa la conexión.");
      setEstadoBoton('normal');
    }
  };

  const productosAgrupados = PRODUCTOS[categoriaActiva].reduce((acc, prod) => {
    const letra = prod.charAt(0).toUpperCase();
    if (!acc[letra]) acc[letra] = [];
    acc[letra].push(prod);
    return acc;
  }, {} as Record<string, string[]>);

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 font-sans pb-10">
      <header className="bg-slate-800 p-4 shadow-md sticky top-0 z-20 border-b border-slate-700">
        <h1 className="text-xl font-bold text-center text-amber-500 mb-4">INVENTARIO SALA</h1>
        
        <div className="flex bg-slate-900 rounded-lg p-1">
          <button 
            onClick={() => setVistaActiva('movimientos')}
            className={`flex-1 py-2 text-sm font-bold rounded-md transition-all ${vistaActiva === 'movimientos' ? 'bg-amber-500 text-slate-900' : 'text-slate-400'}`}
          >
            Traspasos
          </button>
          <button 
            onClick={() => setVistaActiva('global')}
            className={`flex-1 py-2 text-sm font-bold rounded-md transition-all ${vistaActiva === 'global' ? 'bg-amber-500 text-slate-900' : 'text-slate-400'}`}
          >
            Estado Global
          </button>
        </div>
      </header>

      <main className="p-4 max-w-md mx-auto">
        
        {vistaActiva === 'movimientos' && (
          <>
            <div className="flex flex-wrap bg-slate-800 rounded-lg p-1 mb-6 shadow-inner gap-1">
              {(Object.keys(PRODUCTOS) as Categoria[]).map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoriaActiva(cat)}
                  className={`flex-1 min-w-[75px] py-2 px-1 text-xs sm:text-sm font-bold rounded-md transition-all ${
                    categoriaActiva === cat ? 'bg-slate-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="bg-slate-800 rounded-xl p-5 shadow-xl border border-slate-700">
              <h2 className="text-lg font-bold mb-4 border-b border-slate-700 pb-2">Registrar Traspaso</h2>

              <div className="mb-4">
                <label className="block text-sm text-slate-400 mb-1">Producto</label>
                <select 
                  value={producto} 
                  onChange={(e) => setProducto(e.target.value)} 
                  className="w-full bg-slate-900 border border-slate-600 rounded-lg p-3 text-white focus:outline-none focus:border-amber-500"
                >
                  {Object.entries(productosAgrupados).map(([letra, prods]) => (
                    <optgroup key={letra} label={`— ${letra} —`} className="text-amber-500 font-bold bg-slate-800">
                      {prods.map((prod) => (
                        <option key={prod} value={prod} className="text-white font-normal bg-slate-900">
                          {prod}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-6">
                <div>
                  <label className="block text-sm text-slate-400 mb-1">De (Origen)</label>
                  <select value={origen} onChange={(e) => setOrigen(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded-lg p-3 text-white focus:outline-none focus:border-amber-500">
                    {ZONAS.map((zona) => <option key={`origen-${zona}`} value={zona}>{zona}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm text-slate-400 mb-1">A (Destino)</label>
                  <select value={destino} onChange={(e) => setDestino(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded-lg p-3 text-white focus:outline-none focus:border-amber-500">
                    {ZONAS.map((zona) => <option key={`destino-${zona}`} value={zona}>{zona}</option>)}
                  </select>
                </div>
              </div>

              <div className="mb-6">
                <label className="block text-sm text-slate-400 mb-2 text-center">Cantidad a Mover</label>
                <div className="flex items-center justify-center gap-4">
                  <button onClick={() => setMovimiento(m => Math.max(0, m - 1))} className="bg-slate-700 hover:bg-slate-600 active:scale-95 w-14 h-14 rounded-full text-3xl font-bold flex items-center justify-center transition-all shadow-md shrink-0">-</button>
                  <input
                    type="number"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    min="0"
                    placeholder="0"
                    value={movimiento === 0 ? '' : movimiento}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setMovimiento(isNaN(val) ? 0 : Math.max(0, val));
                    }}
                    className="w-24 bg-slate-900 border border-slate-600 rounded-xl py-2 text-4xl font-bold text-center tabular-nums text-amber-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
                  />
                  <button onClick={() => setMovimiento(m => m + 1)} className="bg-slate-700 hover:bg-slate-600 active:scale-95 w-14 h-14 rounded-full text-3xl font-bold flex items-center justify-center transition-all shadow-md shrink-0">+</button>
                </div>
              </div>

              <div className="bg-slate-900 p-4 rounded-lg flex justify-between items-center border border-slate-700">
                <div className="text-sm text-slate-400">
                  <p>En {origen}: <span className="text-white font-semibold">{stockInicial}</span></p>
                  <p>Moviendo: <span className="text-white font-semibold">{movimiento > 0 ? `+${movimiento}` : movimiento}</span></p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Tras movimiento</p>
                  <p className={`text-3xl font-bold tabular-nums ${esNegativo ? 'text-red-500' : 'text-emerald-400'}`}>{stockTrasMovimiento}</p>
                </div>
              </div>
              
              <button 
                onClick={registrarMovimiento}
                className={`w-full font-bold py-4 px-4 rounded-xl mt-6 transition-colors shadow-lg text-lg ${
                  estadoBoton === 'exito' ? 'bg-amber-500 text-slate-900 shadow-amber-900/50' : 'bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white shadow-emerald-900/50'
                }`}
              >
                {estadoBoton === 'guardando' ? 'Guardando...' : estadoBoton === 'exito' ? '¡Traspaso Registrado!' : 'Confirmar Movimiento'}
              </button>
            </div>
          </>
        )}

        {vistaActiva === 'global' && (
          <div className="bg-slate-800 rounded-xl shadow-xl border border-slate-700 overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-700 bg-slate-800 shrink-0">
              <h2 className="text-lg font-bold">Resumen de Sala</h2>
              <p className="text-xs text-slate-400">Desliza la tabla hacia abajo o a los lados para ver todo el stock.</p>
            </div>
            
            <div className="overflow-auto max-h-[65vh]">
              <table className="w-full text-sm text-left whitespace-nowrap">
                <thead>
                  <tr>
                    <th className="p-3 sticky left-0 top-0 bg-slate-900 z-30 border-r border-b border-slate-700 text-slate-400 shadow-sm">Producto</th>
                    {ZONAS_REALES.map(zona => (
                      <th key={zona} className="p-3 font-medium sticky top-0 bg-slate-900 z-20 border-b border-slate-700 text-slate-400 shadow-sm">{zona}</th>
                    ))}
                    <th className="p-3 text-amber-500 font-bold sticky top-0 bg-slate-900 z-20 border-b border-slate-700 shadow-sm">TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {(Object.keys(PRODUCTOS) as Categoria[]).map(cat => {
                    const agrupadosGlobal = PRODUCTOS[cat].reduce((acc, prod) => {
                      const letra = prod.charAt(0).toUpperCase();
                      if (!acc[letra]) acc[letra] = [];
                      acc[letra].push(prod);
                      return acc;
                    }, {} as Record<string, string[]>);

                    return (
                      <Fragment key={cat}>
                        <tr className="bg-slate-700">
                          <td colSpan={ZONAS_REALES.length + 2} className="p-2 pl-3 font-bold text-amber-400 uppercase text-xs sticky left-0 bg-slate-700 z-10">
                            {cat}
                          </td>
                        </tr>
                        
                        {Object.entries(agrupadosGlobal).map(([letra, prods]) => (
                          <Fragment key={`${cat}-${letra}`}>
                            <tr className="bg-slate-900/80">
                              <td colSpan={ZONAS_REALES.length + 2} className="p-1 pl-4 font-bold text-slate-500 text-[10px] sticky left-0 bg-slate-900/80 z-10 border-y border-slate-800">
                                — {letra} —
                              </td>
                            </tr>

                            {prods.map(prod => {
                              let total = 0;
                              return (
                                <tr key={prod} className="border-b border-slate-700/50 hover:bg-slate-700/30">
                                  <td className="p-3 pl-6 sticky left-0 bg-slate-800 font-medium z-10 border-r border-slate-700 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.3)] text-slate-200">
                                    {prod}
                                  </td>
                                  {ZONAS_REALES.map(zona => {
                                    const stock = getStockActual(prod, zona);
                                    total += stock;
                                    return (
                                      <td key={zona} className={`p-3 text-center ${stock > 0 ? 'text-white font-semibold' : 'text-slate-600'}`}>
                                        {stock}
                                      </td>
                                    );
                                  })}
                                  <td className="p-3 text-center text-amber-500 font-bold bg-slate-800/50">
                                    {total}
                                  </td>
                                </tr>
                              );
                            })}
                          </Fragment>
                        ))}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}