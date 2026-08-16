import { useState, useEffect, Fragment } from 'react';
import { collection, doc, onSnapshot, writeBatch, serverTimestamp, query, orderBy, updateDoc, deleteDoc } from 'firebase/firestore';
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

interface MovimientoLog {
  id: string;
  producto: string;
  origen: string;
  destino: string;
  cantidad: number;
  fecha: any; 
  completado: boolean;
  archivado?: boolean; 
}

export default function App() {
  const [vistaActiva, setVistaActiva] = useState<'traspasos' | 'global' | 'movimientos' | 'auditoria'>('traspasos');

  const [categoriaActiva, setCategoriaActiva] = useState<Categoria>('Refrescos');
  const [producto, setProducto] = useState(PRODUCTOS['Refrescos'][0]);
  const [origen, setOrigen] = useState(ZONAS[0]); 
  const [destino, setDestino] = useState(ZONAS[4]); 
  const [movimiento, setMovimiento] = useState(0);
  
  const [estadoBoton, setEstadoBoton] = useState<'normal' | 'guardando' | 'exito' | 'error-igual' | 'error-red'>('normal');

  const [inventario, setInventario] = useState<Record<string, number>>({});
  const [historial, setHistorial] = useState<MovimientoLog[]>([]);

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
    const q = query(collection(db, 'movimientos'), orderBy('fecha', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const logs: MovimientoLog[] = [];
      snapshot.forEach((docSnap) => {
        logs.push({ id: docSnap.id, ...docSnap.data() } as MovimientoLog);
      });
      setHistorial(logs);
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
    if (movimiento === 0 || estadoBoton === 'guardando') return;
    
    if (origen === destino) {
      setEstadoBoton('error-igual');
      setTimeout(() => setEstadoBoton('normal'), 2500);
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

      const refHistorial = doc(collection(db, 'movimientos'));
      batch.set(refHistorial, {
        producto,
        origen,
        destino,
        cantidad: movimiento,
        completado: false,
        archivado: false, 
        fecha: serverTimestamp() 
      });

      await batch.commit();

      setMovimiento(0);
      setEstadoBoton('exito');
      setTimeout(() => setEstadoBoton('normal'), 1500);
      
    } catch (error) {
      console.error("Error conectando con Firebase:", error);
      setEstadoBoton('error-red');
      setTimeout(() => setEstadoBoton('normal'), 2500);
    }
  };

  const toggleCompletado = async (id: string, estadoActual: boolean) => {
    try {
      await updateDoc(doc(db, 'movimientos', id), { completado: !estadoActual });
    } catch (error) {
      console.error("Error al actualizar estado:", error);
    }
  };

  const archivarCompletados = async () => {
    const completados = historial.filter(h => h.completado && !h.archivado);
    if (completados.length === 0) return;
    
    try {
      const batch = writeBatch(db);
      completados.forEach(log => {
        batch.update(doc(db, 'movimientos', log.id), { archivado: true });
      });
      await batch.commit();
    } catch (error) {
      console.error("Error archivando historial:", error);
    }
  };

  const rescatarMovimiento = async (id: string) => {
    try {
      await updateDoc(doc(db, 'movimientos', id), { archivado: false });
    } catch (error) {
      console.error("Error al rescatar:", error);
    }
  };

  const borrarMovimientoPermanente = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'movimientos', id));
    } catch (error) {
      console.error("Error al borrar:", error);
    }
  };

  const formatearFechaHora = (fechaFirebase: any) => {
    if (!fechaFirebase) return '...';
    const date = fechaFirebase.toDate();
    const fechaFormateada = date.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const horaFormateada = date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    return `${fechaFormateada} - ${horaFormateada}`;
  };

  const productosAgrupados = PRODUCTOS[categoriaActiva].reduce((acc, prod) => {
    const letra = prod.charAt(0).toUpperCase();
    if (!acc[letra]) acc[letra] = [];
    acc[letra].push(prod);
    return acc;
  }, {} as Record<string, string[]>);

  const tareasActivas = historial.filter(h => !h.archivado);
  const tareasArchivadas = historial.filter(h => h.archivado);
  const pendientesCount = tareasActivas.filter(h => !h.completado).length;

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 font-sans pb-10">
      <header className="bg-slate-800 p-4 md:p-6 shadow-md sticky top-0 z-20 border-b border-slate-700">
        <div className="max-w-2xl mx-auto">
          <h1 className="text-xl md:text-3xl font-bold text-center text-amber-500 mb-4 md:mb-6">Inventario Sala Chocolatt</h1>
          
          <div className="flex bg-slate-900 rounded-lg p-1 overflow-x-auto hide-scrollbar snap-x">
            <button 
              onClick={() => setVistaActiva('traspasos')}
              className={`flex-1 min-w-[80px] py-2 md:py-3 text-[11px] sm:text-sm font-bold transition-all snap-start whitespace-nowrap px-1 ${vistaActiva === 'traspasos' ? 'bg-amber-500 text-slate-900 rounded shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Traspasos
            </button>
            <button 
              onClick={() => setVistaActiva('global')}
              className={`flex-1 min-w-[80px] py-2 md:py-3 text-[11px] sm:text-sm font-bold transition-all snap-start whitespace-nowrap px-1 ${vistaActiva === 'global' ? 'bg-amber-500 text-slate-900 rounded shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Global
            </button>
            <button 
              onClick={() => setVistaActiva('movimientos')}
              className={`flex-1 min-w-[90px] py-2 md:py-3 text-[11px] sm:text-sm font-bold transition-all relative snap-start whitespace-nowrap px-1 ${vistaActiva === 'movimientos' ? 'bg-amber-500 text-slate-900 rounded shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Tareas
              {/* Aquí está de vuelta la burbuja roja de notificaciones */}
              {pendientesCount > 0 && (
                <span className="absolute top-1 right-1 sm:top-2 sm:right-2 bg-red-500 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold shadow-sm">
                  {pendientesCount}
                </span>
              )}
            </button>
            <button 
              onClick={() => setVistaActiva('auditoria')}
              className={`flex-1 min-w-[80px] py-2 md:py-3 text-[11px] sm:text-sm font-bold transition-all snap-start whitespace-nowrap px-1 ${vistaActiva === 'auditoria' ? 'bg-amber-500 text-slate-900 rounded shadow-md' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Auditoría
            </button>
          </div>
        </div>
      </header>

      <main className={`p-4 md:p-6 mx-auto transition-all duration-500 ease-in-out ${vistaActiva === 'global' ? 'max-w-7xl' : 'max-w-2xl'}`}>
        
        {/* PESTAÑA 1: TRASPASOS */}
        {vistaActiva === 'traspasos' && (
          <div className="animate-fade-in">
            <div className="flex flex-wrap bg-slate-800 rounded-lg p-1 mb-6 md:mb-8 shadow-inner gap-1">
              {(Object.keys(PRODUCTOS) as Categoria[]).map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoriaActiva(cat)}
                  className={`flex-1 min-w-[75px] md:min-w-[120px] py-2 px-1 md:py-3 text-xs sm:text-sm md:text-base font-bold rounded-md transition-all ${
                    categoriaActiva === cat ? 'bg-slate-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="bg-slate-800 rounded-xl p-5 md:p-8 shadow-xl border border-slate-700">
              <h2 className="text-lg md:text-xl font-bold mb-4 md:mb-6 border-b border-slate-700 pb-2">Registrar Traspaso</h2>

              <div className="mb-4 md:mb-6">
                <label className="block text-sm md:text-base text-slate-400 mb-1">Producto</label>
                <select 
                  value={producto} 
                  onChange={(e) => setProducto(e.target.value)} 
                  className="w-full bg-slate-900 border border-slate-600 rounded-lg p-3 md:p-4 text-white md:text-lg focus:outline-none focus:border-amber-500 transition-colors"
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

              <div className="grid grid-cols-2 gap-4 md:gap-6 mb-6 md:mb-8">
                <div>
                  <label className="block text-sm md:text-base text-slate-400 mb-1">De (Origen)</label>
                  <select value={origen} onChange={(e) => setOrigen(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded-lg p-3 md:p-4 text-white md:text-lg focus:outline-none focus:border-amber-500 transition-colors">
                    {ZONAS.map((zona) => <option key={`origen-${zona}`} value={zona}>{zona}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm md:text-base text-slate-400 mb-1">A (Destino)</label>
                  <select value={destino} onChange={(e) => setDestino(e.target.value)} className="w-full bg-slate-900 border border-slate-600 rounded-lg p-3 md:p-4 text-white md:text-lg focus:outline-none focus:border-amber-500 transition-colors">
                    {ZONAS.map((zona) => <option key={`destino-${zona}`} value={zona}>{zona}</option>)}
                  </select>
                </div>
              </div>

              <div className="mb-6 md:mb-8">
                <label className="block text-sm md:text-base text-slate-400 mb-3 text-center">Cantidad a Mover</label>
                <div className="flex items-center justify-center gap-4 md:gap-6">
                  <button onClick={() => setMovimiento(m => Math.max(0, m - 1))} className="bg-slate-700 hover:bg-slate-600 active:scale-95 w-14 h-14 md:w-16 md:h-16 rounded-full text-3xl md:text-4xl font-bold flex items-center justify-center transition-all shadow-md shrink-0">-</button>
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
                    className="w-24 md:w-32 bg-slate-900 border border-slate-600 rounded-xl py-2 md:py-3 text-4xl md:text-5xl font-bold text-center tabular-nums text-amber-400 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 transition-all"
                  />
                  <button onClick={() => setMovimiento(m => m + 1)} className="bg-slate-700 hover:bg-slate-600 active:scale-95 w-14 h-14 md:w-16 md:h-16 rounded-full text-3xl md:text-4xl font-bold flex items-center justify-center transition-all shadow-md shrink-0">+</button>
                </div>
              </div>

              <div className="bg-slate-900 p-4 md:p-5 rounded-lg flex justify-between items-center border border-slate-700">
                <div className="text-sm md:text-base text-slate-400">
                  <p>En {origen}: <span className="text-white font-semibold">{stockInicial}</span></p>
                  <p>Moviendo: <span className="text-white font-semibold">{movimiento > 0 ? `+${movimiento}` : movimiento}</span></p>
                </div>
                <div className="text-right">
                  <p className="text-xs md:text-sm text-slate-400 uppercase tracking-wider mb-1">Tras movimiento</p>
                  <p className={`text-3xl md:text-4xl font-bold tabular-nums ${esNegativo ? 'text-red-500' : 'text-emerald-400'}`}>{stockTrasMovimiento}</p>
                </div>
              </div>
              
              <button 
                onClick={registrarMovimiento}
                className={`w-full font-bold py-4 md:py-5 px-4 rounded-xl mt-6 md:mt-8 transition-colors shadow-lg text-lg md:text-xl ${
                  estadoBoton === 'exito' ? 'bg-amber-500 text-slate-900 shadow-amber-900/50' : 
                  estadoBoton.startsWith('error') ? 'bg-red-500 text-white shadow-red-900/50' : 
                  'bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white shadow-emerald-900/50'
                }`}
              >
                {estadoBoton === 'guardando' ? 'Guardando...' : 
                 estadoBoton === 'exito' ? '¡Traspaso Registrado!' : 
                 estadoBoton === 'error-igual' ? '⚠️ Las barras deben ser diferentes' : 
                 estadoBoton === 'error-red' ? '❌ Error de conexión' : 
                 'Confirmar Movimiento'}
              </button>
            </div>
          </div>
        )}

        {/* PESTAÑA 2: GLOBAL */}
        {vistaActiva === 'global' && (
          <div className="animate-fade-in bg-slate-800 rounded-xl shadow-xl border border-slate-700 overflow-hidden flex flex-col">
            <div className="p-4 md:p-6 border-b border-slate-700 bg-slate-800 shrink-0 flex justify-between items-center">
              <div>
                <h2 className="text-lg md:text-xl font-bold">Resumen de Sala</h2>
              </div>
            </div>
            <div className="overflow-auto max-h-[65vh] md:max-h-[75vh] overscroll-none scroll-smooth">
              <table className="w-full text-sm md:text-base text-left border-collapse" style={{ tableLayout: 'fixed' }}>
                <thead>
                  <tr>
                    <th className="p-3 md:p-4 sticky left-0 top-0 bg-slate-900 z-30 border-r border-b border-slate-700 text-slate-400 shadow-sm w-36 md:w-56">Producto</th>
                    {ZONAS_REALES.map(zona => (
                      <th key={zona} className="p-3 md:p-4 font-medium sticky top-0 bg-slate-900 z-20 border-b border-slate-700 text-slate-400 shadow-sm text-center w-24">{zona}</th>
                    ))}
                    <th className="p-3 md:p-4 text-amber-500 font-bold sticky top-0 bg-slate-900 z-20 border-b border-slate-700 shadow-sm text-center w-20">TOTAL</th>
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
                          <td colSpan={ZONAS_REALES.length + 2} className="p-2 md:p-3 pl-3 md:pl-4 font-bold text-amber-400 uppercase text-xs md:text-sm sticky left-0 bg-slate-700 z-10">{cat}</td>
                        </tr>
                        {Object.entries(agrupadosGlobal).map(([letra, prods]) => (
                          <Fragment key={`${cat}-${letra}`}>
                            <tr className="bg-slate-900/80">
                              <td colSpan={ZONAS_REALES.length + 2} className="p-1 md:p-2 pl-4 md:pl-5 font-bold text-slate-500 text-[10px] md:text-xs sticky left-0 bg-slate-900/80 z-10 border-y border-slate-800">— {letra} —</td>
                            </tr>
                            {prods.map(prod => {
                              let total = 0;
                              return (
                                <tr key={prod} className="border-b border-slate-700/50 hover:bg-slate-700/30">
                                  <td className="p-3 md:p-4 pl-6 md:pl-8 sticky left-0 bg-slate-800 font-medium z-10 border-r border-slate-700 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.3)] text-slate-200">{prod}</td>
                                  {ZONAS_REALES.map(zona => {
                                    const stock = getStockActual(prod, zona);
                                    total += stock;
                                    return <td key={zona} className={`p-3 md:p-4 text-center ${stock > 0 ? 'text-white font-semibold' : 'text-slate-600'}`}>{stock}</td>;
                                  })}
                                  <td className="p-3 md:p-4 text-center text-amber-500 font-bold bg-slate-800/50 md:text-lg">{total}</td>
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

        {/* PESTAÑA 3: TAREAS */}
        {vistaActiva === 'movimientos' && (
          <div className="animate-fade-in bg-slate-800 rounded-xl shadow-xl border border-slate-700 overflow-hidden flex flex-col min-h-[50vh]">
            
            <div className="p-4 md:p-6 border-b border-slate-700 bg-slate-800 flex justify-between items-center sticky top-0 z-10">
              <div>
                <h2 className="text-lg md:text-xl font-bold">Cola de Trabajo</h2>
                <p className="text-xs md:text-sm text-slate-400 mt-1">Registros en proceso</p>
              </div>
              
              {tareasActivas.filter(h => h.completado).length > 0 && (
                <button 
                  onClick={archivarCompletados}
                  className="bg-slate-700 hover:bg-slate-600 active:scale-95 text-slate-200 text-xs font-bold py-2 px-3 rounded transition-all shadow"
                >
                  Archivar Completados
                </button>
              )}
            </div>
            
            <div className="p-2 md:p-4 flex-1 overflow-y-auto max-h-[60vh]">
              {tareasActivas.length === 0 ? (
                <div className="text-center text-slate-500 mt-10">
                  <p className="text-4xl mb-2">🧊</p>
                  <p>No hay tareas pendientes ni recientes.</p>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {tareasActivas.map((log) => (
                    <div 
                      key={log.id} 
                      onClick={() => toggleCompletado(log.id, log.completado)}
                      className={`p-4 rounded-lg border cursor-pointer transition-all flex items-center gap-4 ${
                        log.completado 
                          ? 'bg-slate-900/50 border-slate-700 opacity-60' 
                          : 'bg-slate-700 border-amber-500/30 shadow-md shadow-amber-900/10'
                      }`}
                    >
                      <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                        log.completado ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-500' : 'border-slate-500 bg-slate-800'
                      }`}>
                        {log.completado && '✓'}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-start mb-1 gap-2">
                          <h3 className={`font-bold text-base md:text-lg truncate ${log.completado ? 'line-through text-slate-400' : 'text-amber-400'}`}>
                            {log.cantidad}x {log.producto}
                          </h3>
                          <span className="text-[10px] sm:text-xs font-mono text-slate-400 bg-slate-900 px-2 py-1 rounded shrink-0 whitespace-nowrap">
                            {formatearFechaHora(log.fecha)}
                          </span>
                        </div>
                        
                        <div className="flex items-center gap-2 text-sm truncate">
                          <span className={`truncate ${log.completado ? 'text-slate-500' : 'text-slate-300'}`}>{log.origen}</span>
                          <span className="text-slate-500 font-bold shrink-0">→</span>
                          <span className={`truncate ${log.completado ? 'text-slate-500' : 'text-white font-bold'}`}>{log.destino}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* PESTAÑA 4: AUDITORÍA */}
        {vistaActiva === 'auditoria' && (
          <div className="animate-fade-in bg-slate-800 rounded-xl shadow-xl border border-slate-700 overflow-hidden flex flex-col min-h-[50vh]">
            
            <div className="p-4 md:p-6 border-b border-slate-700 bg-slate-800 flex justify-between items-center sticky top-0 z-10">
              <div>
                <h2 className="text-lg md:text-xl font-bold">Auditoría Histórica</h2>
                <p className="text-xs md:text-sm text-slate-400 mt-1">
                  Registro permanente de movimientos pasados.
                </p>
              </div>
            </div>
            
            <div className="p-2 md:p-4 flex-1 overflow-y-auto max-h-[60vh]">
              {tareasArchivadas.length === 0 ? (
                <div className="text-center text-slate-500 mt-10">
                  <p className="text-4xl mb-2">📁</p>
                  <p>Aún no hay movimientos archivados.</p>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {tareasArchivadas.map((log) => (
                    <div key={log.id} className="p-4 rounded-lg bg-slate-900/80 border border-slate-700 flex flex-col gap-3">
                      
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <h3 className="font-bold text-base text-slate-300 truncate">
                            {log.cantidad}x {log.producto}
                          </h3>
                          <div className="flex items-center gap-2 text-sm mt-1">
                            <span className="text-slate-500">{log.origen}</span>
                            <span className="text-slate-600 font-bold">→</span>
                            <span className="text-slate-500">{log.destino}</span>
                          </div>
                        </div>
                        
                        <span className="text-[10px] sm:text-xs font-mono text-slate-500 bg-slate-800 px-2 py-1 rounded border border-slate-700 self-start sm:self-auto">
                          {formatearFechaHora(log.fecha)}
                        </span>
                      </div>
                      
                      <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
                        <button 
                          onClick={() => rescatarMovimiento(log.id)}
                          className="bg-amber-900/20 hover:bg-amber-900/50 active:scale-95 text-amber-500 text-xs py-1.5 px-3 rounded border border-amber-900/50 transition-all"
                        >
                          ↩️ Rescatar
                        </button>
                        <button 
                          onClick={() => borrarMovimientoPermanente(log.id)}
                          className="bg-red-900/20 hover:bg-red-900/50 active:scale-95 text-red-500 text-xs py-1.5 px-3 rounded border border-red-900/50 transition-all"
                        >
                          🗑️ Borrar
                        </button>
                      </div>
                      
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

      </main>
    </div>
  );
}