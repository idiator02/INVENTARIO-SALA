import { useState, useEffect, Fragment, useRef } from 'react';
import { collection, doc, onSnapshot, writeBatch, query, orderBy, deleteDoc, getDocs, addDoc } from 'firebase/firestore';
import { db } from './firebase'; 

import { CATEGORIAS, ZONAS, ZONAS_REALES, formatoNum, normalize, parseQuantity, round } from './domain/inventory';
import type { Categoria, ProductoDB, MovimientoLog } from './domain/inventory';
import { createTransfer } from './data/movements';
import ProductPicker from './components/ProductPicker';
import { useFavorites } from './components/useFavorites';
import StockQuantity from './components/StockQuantity';
import { formatStock } from './domain/softDrinks';
import InventoryPage from './components/InventoryPage';
import TasksPage from './components/TasksPage';

const DEFAULT_PRODUCTOS: Record<Categoria, string[]> = {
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
  ],
  'Menaje': [
    'Trapos', 'Cubo de basura', 'Bolsa de basura', 'Rollo de papel', 'Pajitas'
  ]
};

export default function App() {
  const [vistaActiva, setVistaActiva] = useState<'inventario' | 'traspasos' | 'global' | 'movimientos' | 'productos' | 'menaje'>('inventario');

  const [listaProductos, setListaProductos] = useState<ProductoDB[]>([]);
  const [nuevoProducto, setNuevoProducto] = useState('');
  const [categoriaNuevo, setCategoriaNuevo] = useState<Categoria>('Refrescos');
  const [estadoBotonProd, setEstadoBotonProd] = useState<'normal' | 'guardando' | 'exito'>('normal');

  const [producto, setProducto] = useState('');
  const [origen, setOrigen] = useState(ZONAS[0]); 
  const [destino, setDestino] = useState(ZONAS[5]); // Ajustado por defecto a VIP tras añadir el nuevo
  
  const [movimientoTexto, setMovimientoTexto] = useState('');
  const movimiento = parseQuantity(movimientoTexto) || 0;
  const [estadoBoton, setEstadoBoton] = useState<'normal' | 'guardando' | 'exito' | 'error-igual' | 'error-red'>('normal');

  const [mostrarModalReset, setMostrarModalReset] = useState(false);
  const [textoConfirmacion, setTextoConfirmacion] = useState('');
  const [reseteando, setReseteando] = useState(false);

  const [menajeStatus, setMenajeStatus] = useState<Record<string, boolean>>({});
  const [confirmResetMenaje, setConfirmResetMenaje] = useState(false);

  const [inventario, setInventario] = useState<Record<string, number>>({});
  const [historial, setHistorial] = useState<MovimientoLog[]>([]);
  
  const { favorites, toggle } = useFavorites();
  const [globalSearch, setGlobalSearch] = useState('');
  const [transferError, setTransferError] = useState('');
  const [connectionError, setConnectionError] = useState('');
  const [loaded, setLoaded] = useState({ products: false, stock: false, tasks: false });
  const [online, setOnline] = useState(navigator.onLine);
  const transferLock = useRef(false);
  const ready = loaded.products && loaded.stock && loaded.tasks && online && !connectionError;
  const selectableProducts = listaProductos.filter(p => p.categoria !== 'Menaje');
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);

  useEffect(() => {
    const initCat = async () => {
      const snap = await getDocs(collection(db, 'productos'));
      
      if (snap.empty) {
        const batch = writeBatch(db);
        Object.entries(DEFAULT_PRODUCTOS).forEach(([c, prods]) => {
          prods.forEach(p => {
            const idUnicoSeguro = `${c}-${p}`.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
            const ref = doc(db, 'productos', idUnicoSeguro);
            batch.set(ref, { nombre: p, categoria: c });
          });
        });
        await batch.commit();
      } else {
        const hasMenaje = snap.docs.some(doc => doc.data().categoria === 'Menaje');
        if (!hasMenaje) {
          const batch = writeBatch(db);
          DEFAULT_PRODUCTOS['Menaje'].forEach(p => {
             const idUnicoSeguro = `menaje-${p}`.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
             const ref = doc(db, 'productos', idUnicoSeguro);
             batch.set(ref, { nombre: p, categoria: 'Menaje' });
          });
          await batch.commit();
        }
      }
    };
    initCat().catch(() => setConnectionError('No se ha podido cargar el catálogo. Revisa la conexión o los permisos de Firebase.'));

    const unsubscribe = onSnapshot(collection(db, 'productos'), (snapshot) => {
      const prods: ProductoDB[] = [];
      snapshot.forEach((docSnap) => {
        prods.push({ id: docSnap.id, ...docSnap.data() } as ProductoDB);
      });
      prods.sort((a, b) => a.nombre.localeCompare(b.nombre));
      setListaProductos(prods);
      setLoaded(current => ({ ...current, products: true }));
    }, () => setConnectionError('No se ha podido cargar el catálogo. Revisa la conexión o los permisos de Firebase.'));
    return () => unsubscribe();
  }, []);

  const catalogo: Record<string, string[]> = { 'Refrescos': [], 'Alcohol': [], 'Extras': [], 'Joven': [], 'Menaje': [] };
  listaProductos.forEach(p => {
    if (catalogo[p.categoria]) catalogo[p.categoria].push(p.nombre);
  });

  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'inventario'), (snapshot) => {
      const inventarioNube: Record<string, number> = {};
      snapshot.forEach((documento) => {
        inventarioNube[documento.id] = documento.data().cantidad || 0;
      });
      setInventario(inventarioNube);
      setLoaded(current => ({ ...current, stock: true }));
    }, () => setConnectionError('No se ha podido cargar el inventario. Revisa la conexión o los permisos de Firebase.'));
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'movimientos'), orderBy('fecha', 'desc'));
    const unsubscribe = onSnapshot(q, snapshot => {
      setHistorial(snapshot.docs.map(snap => ({ id: snap.id, ...snap.data() }) as MovimientoLog));
      setLoaded(current => ({ ...current, tasks: true }));
    }, () => setConnectionError('No se han podido cargar las tareas. Revisa la conexión o los permisos de Firebase.'));
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'menaje_status'), (snapshot) => {
      const statusNube: Record<string, boolean> = {};
      snapshot.forEach((docSnap) => {
        statusNube[docSnap.id] = docSnap.data().completado || false;
      });
      setMenajeStatus(statusNube);
    });
    return () => unsubscribe();
  }, []);

  const getStockActual = (prod: string, zona: string) => {
    if (zona === 'Pedidos Externos') return 0;
    return inventario[`${prod}-${zona}`] || 0;
  };

  const selectedCategory = listaProductos.find(p => p.nombre === producto)?.categoria;
  const stockInicial = getStockActual(producto, origen);
  const esNegativo = origen !== 'Pedidos Externos' && (stockInicial - movimiento < 0);
  
  const stockTrasMovimiento = origen === 'Pedidos Externos' ? null : round(stockInicial - movimiento);
  const stockDestino = getStockActual(producto, destino);
  const stockTrasDestino = destino === 'Pedidos Externos' ? null : round(stockDestino + movimiento);

  const handleAddProducto = async () => {
    if (!nuevoProducto.trim() || estadoBotonProd === 'guardando') return;
    setEstadoBotonProd('guardando');
    try {
      await addDoc(collection(db, 'productos'), {
        nombre: nuevoProducto.trim(),
        categoria: categoriaNuevo
      });
      setNuevoProducto('');
      setEstadoBotonProd('exito');
      setTimeout(() => setEstadoBotonProd('normal'), 1200);
    } catch (e) {
      console.error(e);
      setEstadoBotonProd('normal');
    }
  };

  const handleBorrarProducto = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'productos', id));
    } catch (error) {
      console.error("Error al borrar producto:", error);
    }
  };

  const registrarMovimiento = async () => {
    if (transferLock.current || !ready) return;
    transferLock.current = true;
    setEstadoBoton('guardando'); setTransferError('');
    try {
      if (!selectableProducts.some(p => p.nombre === producto)) throw new Error('Selecciona un producto disponible.');
      await createTransfer({ producto, origen, destino, cantidad: parseQuantity(movimientoTexto) });
      setMovimientoTexto(''); setEstadoBoton('exito');
    } catch (error) {
      setTransferError(error instanceof Error ? error.message : 'No se ha podido guardar. Revisa la conexión.');
      setEstadoBoton('normal');
    } finally { transferLock.current = false; }
  };

  const ejecutarReinicioTotal = async () => {
    if (textoConfirmacion.trim().toLowerCase() !== 'aceptar') return;
    setReseteando(true);

    try {
      const batch = writeBatch(db);
      const snapshotInventario = await getDocs(collection(db, 'inventario'));
      snapshotInventario.forEach((documento) => {
        batch.delete(documento.ref);
      });
      const snapshotMovimientos = await getDocs(collection(db, 'movimientos'));
      snapshotMovimientos.forEach((documento) => {
        batch.delete(documento.ref);
      });
      await batch.commit();

      setTextoConfirmacion('');
      setMostrarModalReset(false);
      setReseteando(false);
    } catch (error) {
      console.error("Error al reiniciar la base de datos:", error);
      setReseteando(false);
    }
  };

  const toggleMenajeItem = async (zona: string, producto: string, actual: boolean) => {
    try {
      const batch = writeBatch(db);
      const ref = doc(db, 'menaje_status', `${producto}-${zona}`);
      if (actual) {
        batch.delete(ref); 
      } else {
        batch.set(ref, { completado: true });
      }
      await batch.commit();
    } catch (e) {
      console.error("Error actualizando menaje:", e);
    }
  };

  const handleResetMenaje = async () => {
    if (!confirmResetMenaje) {
      setConfirmResetMenaje(true);
      setTimeout(() => setConfirmResetMenaje(false), 3000); 
      return;
    }
    try {
      const batch = writeBatch(db);
      const snapshot = await getDocs(collection(db, 'menaje_status'));
      snapshot.forEach(docSnap => {
        batch.delete(docSnap.ref);
      });
      await batch.commit();
      setConfirmResetMenaje(false);
    } catch (e) {
      console.error("Error reseteando menaje:", e);
    }
  };

  const exportarAExcel = () => {
    let tablaHTML = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="UTF-8"></head>
      <body>
        <table border="1" style="border-collapse: collapse;">
          <tr>
            <th style="background-color: #1e3a8a; color: white; font-weight: bold; padding: 10px; font-size: 14px;">PRODUCTO</th>
    `;

    ZONAS_REALES.forEach(zona => {
      tablaHTML += `<th style="background-color: #1e3a8a; color: white; font-weight: bold; padding: 10px; font-size: 14px;">${zona}</th>`;
    });
    tablaHTML += `<th style="background-color: #d97706; color: white; font-weight: bold; padding: 10px; font-size: 14px;">TOTAL</th></tr>`;

    CATEGORIAS.filter(c => c !== 'Menaje').forEach(cat => {
      const prodsCat = catalogo[cat] || [];
      if (prodsCat.length === 0) return;

      let bgColor = "#ffffff";
      if (cat === 'Refrescos') bgColor = "#ffedd5";      
      else if (cat === 'Alcohol') bgColor = "#e0f2fe";   
      else if (cat === 'Extras') bgColor = "#f3e8ff";    
      else if (cat === 'Joven') bgColor = "#dcfce7";     

      tablaHTML += `
        <tr>
          <td colspan="${ZONAS_REALES.length + 2}" style="background-color: #1e293b; color: #fbbf24; font-weight: bold; padding: 8px; text-align: left; font-size: 14px;">
            — ${cat.toUpperCase()} —
          </td>
        </tr>
      `;

      prodsCat.forEach(prod => {
        let fila = `<tr><td style="background-color: ${bgColor}; padding: 6px; border: 1px solid #ccc; font-weight: bold; color: #333;">${prod}</td>`;
        let total = 0;
        
        ZONAS_REALES.forEach(zona => {
          const stock = getStockActual(prod, zona);
          total += stock;
          fila += `<td style="background-color: ${bgColor}; padding: 6px; border: 1px solid #ccc; text-align: center; color: #333;">${formatStock(stock, cat)}</td>`;
        });
        
        fila += `<td style="background-color: ${bgColor}; padding: 6px; border: 1px solid #ccc; text-align: center; font-weight: bold; color: #b45309;">${formatStock(cat === 'Refrescos' ? round(total) : Math.round(total * 100) / 100, cat)}</td></tr>`;
        tablaHTML += fila;
      });
    });

    tablaHTML += `</table></body></html>`;

    const blob = new Blob([tablaHTML], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    
    const fechaActual = new Date().toISOString().split('T')[0];
    link.setAttribute("download", `Inventario_Chocolatte_${fechaActual}.xls`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const pendientesCount = historial.filter(h => !h.archivado && !h.anulado && !h.completado).length;

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 font-sans pb-20">
      
      <style>{`
        html, body {
          background-color: #0f172a !important; 
        }
        
        @media (max-height: 500px) and (orientation: landscape) {
          .hide-in-landscape { 
            display: none !important; 
          }
          .fullscreen-in-landscape {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            right: 0 !important;
            bottom: 0 !important;
            width: 100vw !important;
            height: 100dvh !important;
            max-height: 100dvh !important;
            z-index: 99999 !important;
            margin: 0 !important;
            padding: 0 !important;
            padding-left: env(safe-area-inset-left) !important;
            padding-right: env(safe-area-inset-right) !important;
            padding-bottom: env(safe-area-inset-bottom) !important;
            border-radius: 0 !important;
            border: none !important;
            background-color: #1e293b !important; 
          }
        }
      `}</style>

      <header className={`${vistaActiva === 'global' ? 'hide-in-landscape' : ''} bg-slate-800 p-4 shadow-md sticky top-0 z-20 border-b border-slate-700`}>
        <div className="max-w-2xl mx-auto">
          <div className="brand-row"><div><span className="brand-name">CHOCOLATTE</span><span className="brand-subtitle">INVENTARIO DE SALA</span></div><span className={`connection-dot ${ready ? "connected" : ""}`}>{ready ? "Conectado" : !online ? "Sin conexión" : connectionError ? "Error de conexión" : "Conectando…"}</span></div>
        </div>
      </header>

      <main className={`p-4 md:p-6 mx-auto transition-all duration-500 ease-in-out ${vistaActiva === 'global' ? 'max-w-7xl' : 'max-w-2xl'}`}>
        
        {(connectionError || !online) && <div role="alert" className="error-message">{connectionError || 'Sin conexión. Conéctate a internet para guardar cambios.'}{connectionError && <button className="secondary-button" onClick={() => window.location.reload()}>Reintentar conexión</button>}</div>}
        <div hidden={vistaActiva !== 'inventario'}><InventoryPage products={selectableProducts} stock={inventario} favorites={favorites} toggle={toggle} ready={ready} /></div>
        {/* PESTAÑA 1: TRASPASOS */}
        {vistaActiva === 'traspasos' && (
          <div className="animate-fade-in flex flex-col gap-6">
            <section className="sala-card">
              <div className="section-heading"><span className="eyebrow">MOVIMIENTOS</span><h2>Registrar traspaso</h2><p>Mueve existencias y crea una tarea de entrega.</p></div>
              <fieldset disabled={!ready || estadoBoton === 'guardando'} className="form-stack">
                <div><p className="field-label">Producto</p><ProductPicker products={selectableProducts} value={producto} onChange={p => { setProducto(p); setEstadoBoton('normal'); setTransferError(''); }} favorites={favorites} toggle={toggle} disabled={!ready || estadoBoton === 'guardando'} /></div>
                <div className="location-grid">
                  <label className="field-label">De (Origen)<select className="sala-input" value={origen} onChange={e => { setOrigen(e.target.value); setEstadoBoton('normal'); setTransferError(''); }}>{ZONAS.map(z => <option key={z}>{z}</option>)}</select></label>
                  <label className="field-label">A (Destino)<select className="sala-input" value={destino} onChange={e => { setDestino(e.target.value); setEstadoBoton('normal'); setTransferError(''); }}>{ZONAS.map(z => <option key={z}>{z}</option>)}</select></label>
                </div>
                <div><p className="field-label text-center">Cantidad a mover</p><StockQuantity category={selectedCategory} value={movimientoTexto} onChange={v => { setMovimientoTexto(v); setEstadoBoton('normal'); setTransferError(''); }} disabled={!ready || estadoBoton === 'guardando'} /></div>
                {producto && <div className="transfer-preview">
                  <div><span>Origen · {origen}</span><strong className={esNegativo ? 'stock-error' : ''}>{stockTrasMovimiento === null ? 'Entrada externa' : `${formatStock(stockInicial, selectedCategory)} → ${formatStock(stockTrasMovimiento, selectedCategory)} uds`}</strong></div>
                  <div><span>Destino · {destino}</span><strong>{stockTrasDestino === null ? 'Salida externa' : `${formatStock(stockDestino, selectedCategory)} → ${formatStock(stockTrasDestino, selectedCategory)} uds`}</strong></div>
                </div>}
                {esNegativo && <p role="alert" className="error-message">Stock insuficiente en {origen}. Disponible: {formatoNum(stockInicial)} uds.</p>}
                {transferError && <p role="alert" className="error-message">{transferError}</p>}
                {estadoBoton === 'exito' && <p role="status" className="success-message">Traspaso registrado y tarea creada.</p>}
                <button type="button" className="primary-button" disabled={!ready || !producto || movimiento <= 0 || esNegativo || origen === destino || estadoBoton === 'guardando'} onClick={registrarMovimiento}>{estadoBoton === 'guardando' ? 'Guardando…' : 'Confirmar movimiento'}</button>
                {origen === destino && <p role="alert" className="error-message">El origen y el destino deben ser diferentes.</p>}
              </fieldset>
            </section>

            {/* ZONA DE PELIGRO: REINICIAR INVENTARIO */}
            <div className="bg-slate-800/60 rounded-xl p-5 border border-red-900/30 flex flex-col gap-3">
              {!mostrarModalReset ? (
                <button 
                  onClick={() => { setTextoConfirmacion(''); setMostrarModalReset(true); }}
                  className="text-red-400 hover:text-red-300 text-xs font-semibold py-2 transition-colors self-center"
                >
                  ⚠️ Zona de peligro: Reestablecer inventario a 0
                </button>
              ) : (
                <div className="flex flex-col gap-3 p-3 bg-red-950/20 border border-red-900/50 rounded-lg animate-fade-in">
                  <p className="text-xs text-red-300 font-medium text-center">
                    ¿Estás seguro que quieres reestablecer el inventario a 0? Escribe <strong className="text-white underline">aceptar</strong> para habilitar el botón.
                  </p>
                  
                  <input 
                    type="text"
                    placeholder="Escribe aceptar aquí..."
                    value={textoConfirmacion}
                    onChange={(e) => setTextoConfirmacion(e.target.value)}
                    className="w-full bg-slate-900 border border-red-900/60 rounded-lg p-2 text-white text-sm text-center focus:outline-none focus:border-red-500"
                  />

                  <div className="flex gap-2">
                    <button 
                      onClick={() => setMostrarModalReset(false)}
                      className="flex-1 bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs font-bold py-2.5 rounded-lg transition-all"
                    >
                      Cancelar
                    </button>
                    
                    <button 
                      onClick={ejecutarReinicioTotal}
                      disabled={textoConfirmacion.trim().toLowerCase() !== 'aceptar' || reseteando}
                      className={`flex-1 text-xs font-bold py-2.5 rounded-lg transition-all ${
                        textoConfirmacion.trim().toLowerCase() === 'aceptar' && !reseteando
                          ? 'bg-red-600 hover:bg-red-500 active:scale-95 text-white shadow-lg shadow-red-900/50 cursor-pointer'
                          : 'bg-slate-800 text-slate-600 border border-slate-700 cursor-not-allowed opacity-50'
                      }`}
                    >
                      {reseteando ? 'Reiniciando...' : 'Reestablecer Todo'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* ZONA: EXPORTAR EXCEL */}
            <div className="bg-slate-800 rounded-xl p-5 border border-slate-700 shadow-xl">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-white font-bold">Exportar a Excel</h3>
                  <p className="text-xs text-slate-400 mt-1">Descarga el inventario Global.</p>
                </div>
                <button 
                  onClick={exportarAExcel}
                  className="bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white px-4 py-2 rounded-lg shadow-lg shadow-emerald-900/50 transition-all flex items-center gap-2 font-bold text-sm shrink-0"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  <span>EXCEL</span>
                </button>
              </div>
            </div>

          </div>
        )}

        {/* PESTAÑA 2: GLOBAL CON TABLA BORDER-SEPARATE */}
        {vistaActiva === 'global' && (
          <div className="animate-fade-in bg-slate-800 rounded-xl shadow-xl border border-slate-700 overflow-hidden flex flex-col">
            
            <div className="hide-in-landscape p-4 md:p-6 border-b border-slate-700 bg-slate-800 shrink-0 flex justify-between items-center">
              <div>
                <h2 className="text-lg md:text-xl font-bold">Resumen de Sala</h2><input className="sala-input global-search" type="search" aria-label="Buscar en Global" placeholder="Buscar producto…" value={globalSearch} onChange={e => setGlobalSearch(e.target.value)} />
              </div>
            </div>
            
            <div className="fullscreen-in-landscape overflow-auto max-h-[65dvh] lg:max-h-[75dvh] overscroll-none bg-slate-800">
              <table className="w-full min-w-max text-sm md:text-base text-left border-separate border-spacing-0">
                <thead>
                  <tr>
                    <th className="p-3 md:p-4 sticky left-0 top-0 bg-slate-900 z-40 border-r border-b border-slate-700 text-slate-400 shadow-sm min-w-[140px] md:min-w-[200px]">Producto</th>
                    {ZONAS_REALES.map(zona => (
                      <th key={zona} className="p-3 md:p-4 font-medium sticky top-0 bg-slate-900 z-30 border-b border-slate-700 text-slate-400 shadow-sm text-center min-w-[90px]">{zona}</th>
                    ))}
                    <th className="p-3 md:p-4 text-amber-500 font-bold sticky top-0 bg-slate-900 z-30 border-b border-slate-700 shadow-sm text-center min-w-[80px]">TOTAL</th>
                  </tr>
                </thead>
                {CATEGORIAS.filter(c => c !== 'Menaje').map(cat => {
                  const prodsCat = (catalogo[cat] || []).filter(p => normalize(p).includes(normalize(globalSearch)));
                  if (prodsCat.length === 0) return null;

                  const agrupadosGlobal = prodsCat.reduce((acc, prod) => {
                    const letra = prod.charAt(0).toUpperCase();
                    if (!acc[letra]) acc[letra] = [];
                    acc[letra].push(prod);
                    return acc;
                  }, {} as Record<string, string[]>);

                  return (
                    <tbody key={cat}>
                      <tr className="sticky top-[45px] md:top-[57px] z-20">
                        <td colSpan={ZONAS_REALES.length + 2} className="p-2 md:p-3 pl-3 md:pl-4 font-bold text-amber-400 uppercase text-xs md:text-sm sticky left-0 bg-slate-700 z-20 border-b border-slate-800 shadow-md">
                          {cat}
                        </td>
                      </tr>
                      
                      {Object.entries(agrupadosGlobal).map(([letra, prods]) => (
                        <Fragment key={`${cat}-${letra}`}>
                          <tr className="bg-slate-900/80">
                            <td colSpan={ZONAS_REALES.length + 2} className="p-1 md:p-2 pl-4 md:pl-5 font-bold text-slate-500 text-[10px] md:text-xs sticky left-0 bg-slate-900/80 z-10 border-y border-slate-800">— {letra} —</td>
                          </tr>
                          {prods.map(prod => {
                            let total = 0;
                            return (
                              <tr key={prod} className="hover:bg-slate-700/30 transition-colors">
                                <td className="p-3 md:p-4 pl-6 md:pl-8 sticky left-0 bg-slate-800 font-medium z-10 border-r border-b border-slate-700/50 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.3)] text-slate-200">
                                  {prod}
                                </td>
                                {ZONAS_REALES.map(zona => {
                                  const stock = getStockActual(prod, zona);
                                  total += stock;
                                  return (
                                    <td key={zona} className={`p-3 md:p-4 text-center whitespace-nowrap border-b border-slate-700/50 ${stock > 0 ? 'text-white font-semibold' : 'text-slate-600'}`}>
                                      {formatStock(stock, cat)}
                                    </td>
                                  );
                                })}
                                <td className="p-3 md:p-4 text-center whitespace-nowrap text-amber-500 font-bold bg-slate-800/50 md:text-lg border-b border-slate-700/50">
                                  {formatStock(cat === 'Refrescos' ? round(total) : Math.round(total * 100) / 100, cat)}
                                </td>
                              </tr>
                            );
                          })}
                        </Fragment>
                      ))}
                    </tbody>
                  );
                })}
              </table>
            </div>
          </div>
        )}

        {vistaActiva === 'movimientos' && <TasksPage tasks={historial} products={selectableProducts} favorites={favorites} toggle={toggle} stock={inventario} ready={ready} />}

        {/* PESTAÑA 5: PRODUCTOS */}
        {vistaActiva === 'productos' && (
          <div className="animate-fade-in bg-slate-800 rounded-xl shadow-xl border border-slate-700 overflow-hidden flex flex-col min-h-[50vh]">
            <div className="p-4 md:p-6 border-b border-slate-700 bg-slate-800 shrink-0">
              <h2 className="text-lg md:text-xl font-bold">Catálogo de Productos</h2>
              <p className="text-xs md:text-sm text-slate-400 mt-1">Añade o elimina bebidas y menaje de tu base de datos.</p>
            </div>

            <div className="p-4 md:p-6 bg-slate-800/50 border-b border-slate-700">
              <div className="flex flex-col sm:flex-row gap-3">
                <select
                  value={categoriaNuevo}
                  onChange={(e) => setCategoriaNuevo(e.target.value as Categoria)}
                  className="bg-slate-900 border border-slate-600 rounded-lg p-3 text-white focus:border-amber-500 focus:outline-none"
                >
                  {CATEGORIAS.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                
                <input
                  type="text"
                  placeholder="Nombre del nuevo producto..."
                  value={nuevoProducto}
                  onChange={(e) => setNuevoProducto(e.target.value)}
                  className="flex-1 bg-slate-900 border border-slate-600 rounded-lg p-3 text-white focus:border-amber-500 focus:outline-none placeholder-slate-500"
                />
                
                <button
                  onClick={handleAddProducto}
                  disabled={!nuevoProducto.trim() || estadoBotonProd === 'guardando'}
                  className={`font-bold py-3 px-6 rounded-lg text-white transition-all shadow-md ${
                    !nuevoProducto.trim() 
                      ? 'bg-slate-700 text-slate-500 cursor-not-allowed shadow-none' 
                      : estadoBotonProd === 'exito' 
                        ? 'bg-amber-500 text-slate-900 shadow-amber-900/50' 
                        : 'bg-emerald-600 hover:bg-emerald-500 active:scale-95 shadow-emerald-900/50'
                  }`}
                >
                  {estadoBotonProd === 'guardando' ? '...' : estadoBotonProd === 'exito' ? '¡Añadido!' : '+ Añadir'}
                </button>
              </div>
            </div>

            <div className="p-4 md:p-6 flex-1 overflow-y-auto max-h-[60vh]">
              {CATEGORIAS.map(cat => {
                const prods = listaProductos.filter(p => p.categoria === cat);
                if (prods.length === 0) return null;

                return (
                  <div key={cat} className="mb-6 last:mb-0 animate-fade-in">
                    <h3 className="text-amber-500 font-bold mb-3 border-b border-slate-700 pb-1">{cat}</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {prods.map(p => (
                        <div key={p.id} className="flex justify-between items-center bg-slate-900 p-3 rounded-lg border border-slate-700 group">
                          <span className="text-slate-200 font-medium truncate pr-2">{p.nombre}</span>
                          <button
                            onClick={() => handleBorrarProducto(p.id)}
                            className="text-slate-500 hover:text-red-500 hover:bg-red-500/10 p-2 rounded transition-colors shrink-0"
                            title="Eliminar producto"
                          >
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* PESTAÑA 6: MENAJE (CHECKLIST) */}
        {vistaActiva === 'menaje' && (
          <div className="animate-fade-in bg-slate-800 rounded-xl shadow-xl border border-slate-700 overflow-hidden flex flex-col min-h-[50vh]">
            <div className="p-4 md:p-6 border-b border-slate-700 bg-slate-800 flex justify-between items-center sticky top-0 z-10">
              <div>
                <h2 className="text-lg md:text-xl font-bold">Checklist de Menaje</h2>
                <p className="text-xs md:text-sm text-slate-400 mt-1">Control de material en barras.</p>
              </div>
              
              <button 
                onClick={handleResetMenaje}
                className={`text-xs font-bold py-2 px-3 rounded transition-all shadow ${
                  confirmResetMenaje ? 'bg-red-600 hover:bg-red-500 text-white shadow-red-900/50' : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                }`}
              >
                {confirmResetMenaje ? '¿Seguro? Toca de nuevo' : 'Desmarcar todo'}
              </button>
            </div>

            <div className="p-4 md:p-6 flex-1 overflow-y-auto max-h-[60vh] lg:max-h-[75vh]">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {ZONAS_REALES.map(zona => {
                  const productosMenaje = listaProductos.filter(p => p.categoria === 'Menaje');
                  
                  return (
                    <div key={zona} className="bg-slate-900/50 p-4 rounded-xl border border-slate-700 shadow-inner">
                      <h3 className="font-bold text-amber-500 mb-4 text-center border-b border-slate-700 pb-2 uppercase tracking-wide">{zona}</h3>
                      
                      <div className="flex flex-col gap-2">
                        {productosMenaje.length === 0 ? (
                          <p className="text-slate-500 text-sm text-center italic py-2">No hay menaje en el catálogo.</p>
                        ) : (
                          productosMenaje.map(prod => {
                            const isCompleted = menajeStatus[`${prod.nombre}-${zona}`] || false;
                            
                            return (
                              <div 
                                key={prod.id} 
                                onClick={() => toggleMenajeItem(zona, prod.nombre, isCompleted)} 
                                className={`p-3 rounded-lg border flex items-center justify-between cursor-pointer transition-all active:scale-95 ${
                                  isCompleted 
                                    ? 'bg-emerald-900/20 border-emerald-500/50 text-emerald-400 shadow-[inset_0_0_10px_rgba(16,185,129,0.1)]' 
                                    : 'bg-slate-800 border-slate-600 text-slate-300 hover:border-slate-500'
                                }`}
                              >
                                <span className={`font-medium ${isCompleted ? '' : ''}`}>{prod.nombre}</span>
                                <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${
                                  isCompleted ? 'bg-emerald-500 border-emerald-500 text-slate-900' : 'border-slate-500 bg-slate-900'
                                }`}>
                                  {isCompleted && (
                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                    </svg>
                                  )}
                                </div>
                              </div>
                            )
                          })
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

      </main>

      {/* MENÚ INFERIOR TIPO APP NATIVA */}
      <nav className={`fixed bottom-0 left-0 w-full bg-slate-800 border-t border-slate-700 z-50 pb-[env(safe-area-inset-bottom)] ${vistaActiva === 'global' ? 'hide-in-landscape' : ''}`}>
        <div className="max-w-2xl mx-auto flex justify-between items-center px-2 sm:px-6 h-16">
          
          <button aria-label="Inventario" aria-current={vistaActiva === 'inventario' ? 'page' : undefined} onClick={() => setVistaActiva('inventario')} className={`flex flex-col items-center justify-center w-full h-full transition-colors ${vistaActiva === 'inventario' ? 'text-amber-500' : 'text-slate-400 hover:text-slate-300'}`}>
            <svg className="w-5 h-5 sm:w-6 sm:h-6 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M4 5h16v15H4zM8 3v4m8-4v4M8 12h8m-8 4h5" /></svg>
            <span className="text-[9px] sm:text-[10px] font-bold">Inventario</span>
          </button>
          <button aria-label="Traspasos" aria-current={vistaActiva === 'traspasos' ? 'page' : undefined} onClick={() => setVistaActiva('traspasos')} className={`flex flex-col items-center justify-center w-full h-full transition-colors ${vistaActiva === 'traspasos' ? 'text-amber-500' : 'text-slate-400 hover:text-slate-300'}`}>
            <svg className="w-5 h-5 sm:w-6 sm:h-6 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
            </svg>
            <span className="text-[9px] sm:text-[10px] font-bold">Traspasos</span>
          </button>

          <button aria-label="Global" aria-current={vistaActiva === 'global' ? 'page' : undefined} onClick={() => setVistaActiva('global')} className={`flex flex-col items-center justify-center w-full h-full transition-colors ${vistaActiva === 'global' ? 'text-amber-500' : 'text-slate-400 hover:text-slate-300'}`}>
            <svg className="w-5 h-5 sm:w-6 sm:h-6 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
            <span className="text-[9px] sm:text-[10px] font-bold">Global</span>
          </button>

          <button aria-label="Tareas" aria-current={vistaActiva === 'movimientos' ? 'page' : undefined} onClick={() => setVistaActiva('movimientos')} className={`flex flex-col items-center justify-center w-full h-full transition-colors relative ${vistaActiva === 'movimientos' ? 'text-amber-500' : 'text-slate-400 hover:text-slate-300'}`}>
            <div className="relative">
              <svg className="w-5 h-5 sm:w-6 sm:h-6 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
              </svg>
              {pendientesCount > 0 && (
                <span className="absolute -top-1 -right-2 bg-red-500 text-white text-[9px] w-4 h-4 rounded-full flex items-center justify-center font-bold shadow-sm">
                  {pendientesCount}
                </span>
              )}
            </div>
            <span className="text-[9px] sm:text-[10px] font-bold">Tareas</span>
          </button>

          <button aria-label="Menaje" aria-current={vistaActiva === 'menaje' ? 'page' : undefined} onClick={() => setVistaActiva('menaje')} className={`flex flex-col items-center justify-center w-full h-full transition-colors ${vistaActiva === 'menaje' ? 'text-amber-500' : 'text-slate-400 hover:text-slate-300'}`}>
            <svg className="w-5 h-5 sm:w-6 sm:h-6 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
            </svg>
            <span className="text-[9px] sm:text-[10px] font-bold">Menaje</span>
          </button>

          <button aria-label="Productos" aria-current={vistaActiva === 'productos' ? 'page' : undefined} onClick={() => setVistaActiva('productos')} className={`flex flex-col items-center justify-center w-full h-full transition-colors ${vistaActiva === 'productos' ? 'text-amber-500' : 'text-slate-400 hover:text-slate-300'}`}>
            <svg className="w-5 h-5 sm:w-6 sm:h-6 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
            </svg>
            <span className="text-[9px] sm:text-[10px] font-bold">Productos</span>
          </button>

        </div>
      </nav>

    </div>
  );
}