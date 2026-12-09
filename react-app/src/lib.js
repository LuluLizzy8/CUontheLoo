// Pure helpers for the app. firestore.rules repeats validateEvent's checks on the server.

export const LABELS = {
  clean: { 1: 'Gross', 2: 'OK', 3: 'Clean' },
  line: { 0: 'None', 1: 'Short', 2: 'Long' },
  tp: { 0: 'Yes', 1: 'Some stalls', 2: 'Out' },
};

export const WINDOW_MS = 3 * 60 * 60 * 1000; // ratings older than 3 hours don't count as "right now"

export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head = [], ...body] = rows;
  const keys = head.map((h) => h.trim().toLowerCase());
  return body
    .filter((r) => r.some((v) => v.trim()))
    .map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// Rows without a building or valid coordinates are skipped; a blank id is made from building-floor-where.
export function loadBathrooms(text) {
  return parseCSV(text)
    .filter((r) => r.building && r.lat !== '' && r.lng !== '' && !isNaN(+r.lat) && !isNaN(+r.lng))
    .map((r) => ({ ...r, id: slug(r.id || `${r.building}-${r.floor}-${r.where}`), lat: +r.lat, lng: +r.lng }));
}

export function distanceM(a, b) {
  const rad = Math.PI / 180, R = 6371000;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const floorNum = (f) => (f === 'B' ? 0 : /^\d+$/.test(f) ? +f : 1);

// Rough minutes from where the student is (building + floor) to a bathroom: ~30 s per floor of stairs, 80 m/min outside.
export function walkMinutes(from, b) {
  const same = from.building === b.building;
  const floors = same
    ? Math.abs(floorNum(b.floor) - floorNum(from.floor))
    : Math.abs(floorNum(from.floor) - 1) + Math.abs(floorNum(b.floor) - 1);
  const outside = same ? 0 : distanceM(from, b) / 80;
  return Math.max(1, Math.round(outside + floors * 0.5));
}

export function summarize(events, id, now) {
  const mine = events.filter((e) => e.id === id && e.type !== 'go').sort((a, b) => b.t - a.t);
  const recent = mine.filter((e) => now - e.t < WINDOW_MS);
  const latest = (k) => recent.find((e) => e[k] != null)?.[k] ?? null;
  const cleans = recent.filter((e) => e.clean != null).map((e) => e.clean);
  return {
    count: recent.length,
    clean: cleans.length ? cleans.reduce((a, b) => a + b, 0) / cleans.length : null,
    line: latest('line'),
    tp: latest('tp'),
    updated: mine[0]?.t ?? null,
    recent: mine.slice(0, 3),
  };
}

// Lower is better: minutes of walking plus penalties for lines, missing toilet paper, dirt, no data and swipe-only access.
export function score(b, s, walkMin) {
  return walkMin
    + (s.line ?? 0) * 3
    + (s.tp ?? 0) * 2
    + (s.clean == null ? 1 : (3 - s.clean) * 2)
    + (b.access ? 3 : 0);
}

export const cleanWord = (avg) => (avg >= 2.5 ? 'Clean' : avg >= 1.75 ? 'OK' : 'Gross');

export function ago(t, now) {
  const m = Math.round((now - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} hr ago`;
  const d = Math.round(m / 1440);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

// Client-side check before writing; firestore.rules is the real trust boundary.
export function validateEvent(b) {
  if (!b || typeof b !== 'object') return null;
  if (!['go', 'rate', 'report'].includes(b.type) || typeof b.id !== 'string' || !/^[a-z0-9-]{1,60}$/.test(b.id)) return null;
  const e = { type: b.type, id: b.id };
  for (const k of ['clean', 'line', 'tp']) {
    if (b[k] == null) continue;
    if (!(String(b[k]) in LABELS[k]) || !Number.isInteger(b[k])) return null;
    e[k] = b[k];
  }
  if (b.type === 'rate' && (e.clean == null || e.line == null || e.tp == null)) return null;
  if (b.type === 'report' && e.tp == null) return null;
  if (b.p != null) {
    if (typeof b.p !== 'string' || !/^P\d{1,3}$/.test(b.p)) return null;
    e.p = b.p;
  }
  return e;
}
