import { summarize, score, cleanWord, ago, LABELS, walkMinutes, floorNum } from './lib.js';

export const LOW_LIBRARY = { lat: 40.808, lng: -73.962 }; // used until the browser shares a location
export const TP_TEXT = ['Toilet paper stocked', 'Toilet paper low', 'Out of toilet paper'];
export const FLOORS = ['B', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];

export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

// Only for HTML strings handed to Leaflet; React escapes everything else.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const floorText = (b) => (b.floor ? (/^\d+$/.test(b.floor) ? `Floor ${b.floor}` : b.floor === 'B' ? 'Basement' : `Level ${b.floor}`) : '');
export const name = (b) => [b.building, floorText(b)].filter(Boolean).join(' · ');
const genderText = { 'all-gender': 'All-gender', women: "Women's", men: "Men's" };
export const facts = (b) => [genderText[b.gender] || 'Gender not checked', b.stalls === 'single' ? 'Single stall' : b.stalls === 'multi' ? 'Multiple stalls' : '', b.access].filter(Boolean).join(' · ');
export const updated = (s, now) => (s.updated ? `Updated ${ago(s.updated, now)}` : 'Not rated yet');

export function chips(s) {
  const out = [];
  if (s.clean != null) out.push({ text: cleanWord(s.clean), warn: s.clean < 2.5 });
  if (s.line != null) out.push({ text: s.line === 0 ? 'No line' : `${LABELS.line[s.line]} line`, warn: s.line > 0 });
  if (s.tp != null) out.push({ text: TP_TEXT[s.tp], warn: s.tp > 0 });
  if (!out.length) out.push({ text: 'No recent ratings', none: true });
  return out;
}

function hint(o, b, walk) {
  if (o.building !== b.building) return `${walk} min walk`;
  const d = floorNum(b.floor) - floorNum(o.floor);
  return d === 0 ? 'Your floor' : `${Math.abs(d)} floor${Math.abs(d) === 1 ? '' : 's'} ${d > 0 ? 'up' : 'down'}`;
}

// Bathrooms that pass the filters, best first, measured from the student's building (or their GPS spot).
export function ranked({ bathrooms, events, filters, pos }, now, w) {
  const b0 = w && bathrooms.find((x) => x.building === w.building);
  const o = b0 ? { ...w, lat: b0.lat, lng: b0.lng } : { ...(pos || LOW_LIBRARY), building: null, floor: '1' };
  return bathrooms
    .map((b) => {
      const s = summarize(events, b.id, now);
      const walk = walkMinutes(o, b);
      return { b, s, hint: hint(o, b, walk), score: score(b, s, walk) };
    })
    .filter(({ b, s }) =>
      (!filters.has('noline') || !(s.line > 0)) &&
      (!filters.has('allgender') || b.gender === 'all-gender') &&
      (!filters.has('single') || b.stalls === 'single') &&
      (!filters.has('open') || !b.access))
    .sort((a, b) => a.score - b.score);
}
