import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

// La configuración exacta de tu proyecto inventario-sala
const firebaseConfig = {
  apiKey: "AIzaSyBBkO7rZZTtKVkSViBKPwniGjLTGBIP4b0",
  authDomain: "inventario-sala-41162.firebaseapp.com",
  projectId: "inventario-sala-41162",
  storageBucket: "inventario-sala-41162.firebasestorage.app",
  messagingSenderId: "44237180075",
  appId: "1:44237180075:web:8b3f7ab6bc9f75d91f7bee"
};

// Inicializamos Firebase con tus datos
const app = initializeApp(firebaseConfig);

// Exportamos la base de datos para poder usarla en nuestra App
export const db = getFirestore(app);