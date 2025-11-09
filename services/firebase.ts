

// FIX: Corrected Firebase initialization to use the modular v9+ SDK syntax. The namespace import `* as firebase` is part of the older v8 compat library.
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// Your web app's Firebase configuration
export const firebaseConfig = {
  apiKey: "AIzaSyADxFKL4tSV8zgG0gy-EdhnliiZAibxfME",
  authDomain: "oxford-e128c.firebaseapp.com",
  databaseURL: "https://oxford-e128c-default-rtdb.firebaseio.com",
  projectId: "oxford-e128c",
  storageBucket: "oxford-e128c.firebasestorage.app",
  messagingSenderId: "27556464595",
  appId: "1:27556464595:web:c1a753a0a0a81edaa39126",
  measurementId: "G-V0FNVQCXX0"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

export { auth, db };