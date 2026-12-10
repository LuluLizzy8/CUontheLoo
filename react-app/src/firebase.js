import { initializeApp } from 'firebase/app';
import { getFirestore, collection, addDoc, serverTimestamp, query, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { validateEvent } from './lib.js';

// Firebase web config is public by design: firestore.rules decide who can read and write.
const db = getFirestore(initializeApp({
  apiKey: 'AIzaSyCZfH-I37mnUbqQ-kP6PismiGg1uiEfrjE',
  authDomain: 'cu-on-the-loo-ed2e7.firebaseapp.com',
  projectId: 'cu-on-the-loo-ed2e7',
  storageBucket: 'cu-on-the-loo-ed2e7.firebasestorage.app',
  messagingSenderId: '3754182311',
  appId: '1:3754182311:web:c7ee9e68a015a35df1bd82',
}));

// Calls onEvents with every event, newest first, and again whenever someone posts.
export function watchEvents(onEvents, onError) {
  // shortcut: only the newest 5000 events are read, same as the Vercel mock; page through them if it grows.
  const q = query(collection(db, 'events'), orderBy('t', 'desc'), limit(5000));
  return onSnapshot(q, (snap) => onEvents(snap.docs.map((d) => {
    const e = d.data({ serverTimestamps: 'estimate' });
    return { ...e, t: e.t.toMillis() };
  })), onError);
}

export async function postEvent(raw) {
  const e = validateEvent(raw);
  if (!e) return false;
  await addDoc(collection(db, 'events'), { ...e, t: serverTimestamp() });
  return true;
}
