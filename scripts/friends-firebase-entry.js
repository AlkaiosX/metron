// Bundled locally; Analytics, Storage, AI and Functions are deliberately absent.
export { initializeApp, getApps } from 'firebase/app';
export {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged,
  setPersistence, browserLocalPersistence, inMemoryPersistence
} from 'firebase/auth';
export {
  getFirestore, doc, collection, query, where, onSnapshot,
  getDocFromServer, getDocsFromServer, runTransaction, writeBatch,
  serverTimestamp, Timestamp
} from 'firebase/firestore';
