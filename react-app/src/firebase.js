import { initializeApp } from 'firebase/app';
import { getFirestore, collection, addDoc, serverTimestamp, query, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { validateEvent } from './lib.js';

// Values come from .env (see .env.example). Leave them blank and the app runs with ratings offline.
const env = import.meta.env;
const db = env.VITE_FIREBASE_PROJECT_ID
  ? getFirestore(initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  }))
  : null;
export const connected = !!db;

// Calls onEvents with every event, newest first, and again whenever someone posts.
export function watchEvents(onEvents, onError) {
  if (!db) { onError(); return () => {}; }
  // shortcut: only the newest 5000 events are read, same as the Vercel mock; page through them if it grows.
  const q = query(collection(db, 'events'), orderBy('t', 'desc'), limit(5000));
  return onSnapshot(q, (snap) => onEvents(snap.docs.map((d) => {
    const e = d.data({ serverTimestamps: 'estimate' });
    return { ...e, t: e.t.toMillis() };
  })), onError);
}

export async function postEvent(raw) {
  const e = validateEvent(raw);
  if (!db || !e) return false;
  await addDoc(collection(db, 'events'), { ...e, t: serverTimestamp() });
  return true;
}
