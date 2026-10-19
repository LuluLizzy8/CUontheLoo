import { loadBathrooms, summarize, distanceM, score, cleanWord, ago, LABELS, walkMinutes, floorNum } from './lib.js';

const LOW_LIBRARY = { lat: 40.808, lng: -73.962 }; // used until the browser shares a location
const VISIT_PROMPT_MS = 90 * 60 * 1000;

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const code = new URLSearchParams(location.search).get('p');
if (code && /^P\d{1,3}$/.test(code)) store.set('participant', code);

let bathrooms = [], events = [], pos = null, ratingsOnline = true;
let where = store.get('where'); // { building, floor } the student picked
const TP_TEXT = ['Toilet paper stocked', 'Toilet paper low', 'Out of toilet paper'];
const FLOORS = ['B', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
const filters = new Set();
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const byId = (id) => bathrooms.find((b) => b.id === id);
const floorText = (b) => (b.floor ? (/^\d+$/.test(b.floor) ? `Floor ${b.floor}` : b.floor === 'B' ? 'Basement' : `Level ${b.floor}`) : '');
const name = (b) => [b.building, floorText(b)].filter(Boolean).join(' · ');
const genderText = { 'all-gender': 'All-gender', women: "Women's", men: "Men's" };
const facts = (b) => [genderText[b.gender] || 'Gender not checked yet', b.stalls === 'single' ? 'Single stall' : b.stalls === 'multi' ? 'Multiple stalls' : '', b.access].filter(Boolean).join(' · ');

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(() => (t.hidden = true), 2500);
}

async function post(event, quiet = false) {
  const p = store.get('participant');
  const r = await fetch('/api/ratings', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(p ? { ...event, p } : event),
  }).catch(() => null);
  if (!r?.ok) {
    if (!quiet) toast(r?.status === 503 ? "Ratings aren't connected yet. Nothing was saved." : 'Could not send. Check your connection and try again.');
    return false;
  }
  events.unshift((await r.json()).event);
  return true;
}

async function refreshEvents() {
  const r = await fetch('/api/ratings', { cache: 'no-store' }).catch(() => null);
  ratingsOnline = !!r?.ok;
  if (ratingsOnline) events = (await r.json()).events;
  render();
}

function chips(s) {
  const out = [];
  if (s.clean != null) out.push({ text: `${cleanWord(s.clean)}`, warn: s.clean < 2.5 });
  if (s.line != null) out.push({ text: s.line === 0 ? 'No line' : `${LABELS.line[s.line]} line`, warn: s.line > 0 });
  if (s.tp != null) out.push({ text: TP_TEXT[s.tp], warn: s.tp > 0 });
  if (!out.length) out.push({ text: 'No recent ratings', none: true });
  return out.map((c) => `<span class="chip ${c.warn ? 'warn' : ''} ${c.none ? 'none' : ''}">${esc(c.text)}</span>`).join('');
}
const updated = (s, now) => (s.updated ? `Updated ${ago(s.updated, now)}` : 'Not rated yet');

function origin(w) {
  const b = w && bathrooms.find((x) => x.building === w.building);
  return b ? { ...w, lat: b.lat, lng: b.lng } : { ...(pos || LOW_LIBRARY), building: null, floor: '1' };
}

function hint(o, b, walk) {
  if (o.building !== b.building) return `${walk} min walk`;
  const d = floorNum(b.floor) - floorNum(o.floor);
  return d === 0 ? 'Your floor' : `${Math.abs(d)} floor${Math.abs(d) === 1 ? '' : 's'} ${d > 0 ? 'up' : 'down'}`;
}

function ranked(now, w) {
  const o = origin(w);
  return bathrooms
    .map((b) => {
      const s = summarize(events, b.id, now);
      const walk = walkMinutes(o, b);
      return { b, s, walk, hint: hint(o, b, walk), score: score(b, s, walk) };
    })
    .filter(({ b, s }) =>
      (!filters.has('noline') || !(s.line > 0)) &&
      (!filters.has('allgender') || b.gender === 'all-gender') &&
      (!filters.has('single') || b.stalls === 'single') &&
      (!filters.has('open') || !b.access))
    .sort((a, b) => a.score - b.score);
}

// ---------- map ----------
let map, layer;
function drawMap() {
  if (!window.L) return;
  if (!map) {
    map = L.map('map', { zoomControl: false, attributionControl: true }).setView([LOW_LIBRARY.lat, LOW_LIBRARY.lng], 16);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    layer = L.layerGroup().addTo(map);
  }
  layer.clearLayers();
  const now = Date.now();
  const groups = new Map();
  for (const b of bathrooms) {
    const key = `${b.lat},${b.lng}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(b);
  }
  for (const list of groups.values()) {
    const bad = list.every((b) => { const s = summarize(events, b.id, now); return s.line > 0 || s.tp === 2; }) && list.some((b) => summarize(events, b.id, now).count);
    const icon = L.divIcon({
      className: '',
      html: `<div style="width:28px;height:28px;border-radius:14px;background:${bad ? 'var(--pin-warn)' : 'var(--accent)'};color:#fff;font:700 12px 'DM Sans',sans-serif;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 3px #fff">${list.length}</div>`,
      iconSize: [28, 28], iconAnchor: [14, 14],
    });
    const links = list.map((b) => `<a href="#/b/${b.id}">${esc(floorText(b) || b.building)}</a>`).join('<br>');
    L.marker([list[0].lat, list[0].lng], { icon, title: list[0].building }).bindPopup(`<b>${esc(list[0].building)}</b><br>${links}`).addTo(layer);
  }
  if (pos) L.circleMarker([pos.lat, pos.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#2563EB', fillOpacity: 1 }).addTo(layer);
}

// ---------- screens ----------
function renderHome() {
  const now = Date.now();
  $('#near').textContent = where ? `You're in ${where.building} · ${floorText(where)}` : 'Tell us where you are for a best pick';
  // GPS only suggests a building; the student confirms it.
  const suggested = where?.building ?? (pos && bathrooms.slice().sort((a, b) => distanceM(pos, a) - distanceM(pos, b))[0]?.building);
  const buildings = [...new Set(bathrooms.map((b) => b.building))].sort();

  const pending = store.get('pending');
  const pb = pending && now - pending.t < VISIT_PROMPT_MS && byId(pending.id);
  $('#banner').innerHTML = pb ? `
    <div class="banner">
      <a href="#/rate/${pb.id}" class="grow" style="color:inherit;text-decoration:none">
        <span style="font-weight:600;font-size:14px">Back from ${esc(name(pb))}?</span>
        <small>Rate it in 3 taps. No typing.</small>
      </a>
      <button id="dismiss" aria-label="Dismiss">×</button>
    </div>` : '';
  $('#dismiss')?.addEventListener('click', () => { store.set('pending', null); render(); });

  const active = where || (suggested && { building: suggested, floor: "1" });
  const rows = ranked(now, active);
  const [best, ...rest] = rows;
  const filterBtn = (key, label) => `<button class="filter" data-filter="${key}" aria-pressed="${filters.has(key)}">${label}</button>`;
  $('#home-body').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:12px">
      <div class="card">
        <span class="title" style="font-size:16px">Where are you?</span>
        <div style="display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:10px">
          <label class="field">Building
            <select id="w-building">
              <option value="" ${suggested ? '' : 'selected'} disabled>Choose…</option>
              ${buildings.map((n) => `<option ${n === suggested ? 'selected' : ''}>${esc(n)}</option>`).join('')}
            </select>
          </label>
          <label class="field">Floor
            <select id="w-floor">${FLOORS.map((f) => `<option value="${f}" ${f === (where?.floor ?? '1') ? 'selected' : ''}>${f === 'B' ? 'Basement' : f}</option>`).join('')}</select>
          </label>
        </div>
        ${!where && suggested ? '<span class="sub">Suggested from your location. Change it if it\'s wrong.</span>' : ''}
      </div>
      ${!active ? '<div class="card"><span class="sub">Pick your building and floor to get a suggestion.</span></div>' : best ? `
      <div class="card">
        <div class="row"><span class="eyebrow blue">Best pick for you</span><span class="sub">${updated(best.s, now)}</span></div>
        <a href="#/b/${best.b.id}" style="color:inherit;text-decoration:none;display:flex;flex-direction:column;gap:2px">
          <span class="title">${esc(name(best.b))}</span>
          <span class="sub">${esc(facts(best.b))} · ${esc(best.hint)}</span>
        </a>
        <div class="chips">${chips(best.s)}</div>
        <button class="btn primary" data-go="${best.b.id}">Take me there →</button>
      </div>` : '<div class="card"><span class="sub">No bathrooms match these filters.</span></div>'}
      <div class="filters" role="group" aria-label="Filters">
        ${filterBtn('noline', 'No line')}${filterBtn('allgender', 'All-gender')}${filterBtn('single', 'Single stall')}${filterBtn('open', 'No swipe needed')}
      </div>
      ${(active ? rest : rows).length ? `<div class="list">${(active ? rest : rows).slice(0, 25).map(({ b, s, hint: h }) => `
        <a class="item" href="#/b/${b.id}">
          <span class="grow">
            <span class="name">${esc(name(b))}</span>
            <span class="sub">${esc(facts(b))} · ${esc(h)} · ${updated(s, now).toLowerCase()}</span>
          </span>
          ${chips(s).split('</span>')[0]}</span>
        </a>`).join('')}</div>` : ''}
      <p class="note">${ratingsOnline ? 'Ratings from students in the last 3 hours.' : 'Ratings are offline right now. Showing bathroom locations only.'}</p>
    </div>`;
  document.querySelectorAll('[data-filter]').forEach((el) => el.addEventListener('click', () => {
    const k = el.dataset.filter;
    filters.has(k) ? filters.delete(k) : filters.add(k);
    render();
  }));
  document.querySelectorAll('#home [data-go]').forEach((el) => el.addEventListener('click', () => go(byId(el.dataset.go))));
  const saveWhere = () => {
    const building = $('#w-building').value;
    if (!building) return;
    where = { building, floor: $('#w-floor').value };
    store.set('where', where);
    render();
  };
  $('#w-building').addEventListener('change', saveWhere);
  $('#w-floor').addEventListener('change', saveWhere);
  drawMap();
}

function tile(label, value, warn) {
  return `<div class="tile ${value == null ? 'none' : warn ? 'warn' : ''}"><span>${label}</span><b>${value ?? '—'}</b></div>`;
}

function renderDetail(b) {
  const now = Date.now();
  const s = summarize(events, b.id, now);
  const recent = s.recent.map((e) => {
    const parts = e.type === 'report' ? [`Reported: ${TP_TEXT[e.tp].toLowerCase()}`]
      : [LABELS.clean[e.clean], e.line === 0 ? 'No line' : `${LABELS.line[e.line]} line`, TP_TEXT[e.tp]];
    return `<div class="row" style="font-size:13px"><span>${parts.join(' · ')}</span><span class="sub">${ago(e.t, now)}</span></div>`;
  }).join('');
  $('#page').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:14px">
      <a href="#/" class="back" aria-label="Back to home"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"></path></svg></a>
      <div style="display:flex;flex-direction:column;gap:4px;padding:0 4px">
        <h1 style="font-size:26px">${esc(name(b))}</h1>
        <span class="sub" style="font-size:14px">${esc(facts(b))}</span>
      </div>
      ${b.where || b.notes ? `<div class="card">
        <span class="eyebrow">Where &amp; what people say</span>
        ${b.where ? `<span style="font-size:15px">${esc(b.where)}</span>` : ''}
        ${b.notes ? `<span class="sub">${esc(b.notes)}</span>` : ''}
        <span class="sub" style="font-size:12px">Source: ${esc(b.source || 'our team')}${b.scouted ? ` · checked by our team ${esc(b.scouted)}` : ''}</span>
      </div>` : ''}
      <div class="card">
        <div class="row"><span class="eyebrow">Right now</span><span class="sub">${s.count ? `${s.count} rating${s.count === 1 ? '' : 's'} in the last 3 hr` : 'No ratings in the last 3 hr'}</span></div>
        <div class="tiles">
          ${tile('Clean', s.clean == null ? null : cleanWord(s.clean), s.clean < 2.5)}
          ${tile('Line', s.line == null ? null : LABELS.line[s.line], s.line > 0)}
          ${tile('Toilet paper', s.tp == null ? null : LABELS.tp[s.tp], s.tp > 0)}
        </div>
        ${recent || '<span class="sub">Be the first to rate it.</span>'}
      </div>
      <button class="btn primary" data-go="${b.id}">Take me there →</button>
      <a class="btn" href="#/rate/${b.id}">Rate it</a>
      <button class="btn" id="report">Report: out of toilet paper</button>
    </div>`;
  $('#page [data-go]').addEventListener('click', () => go(b));
  $('#report').addEventListener('click', async () => {
    if (await post({ type: 'report', id: b.id, tp: 2 })) { toast('Reported. Thanks!'); render(); }
  });
}

function renderRate(b) {
  const picked = renderRate.picked?.id === b.id ? renderRate.picked : (renderRate.picked = { id: b.id });
  const q = (key, title, values) => `
    <div class="q"><h3>${title}</h3><div class="opts">
      ${values.map(([v, label]) => `<button class="opt" data-k="${key}" data-v="${v}" aria-pressed="${picked[key] === v}">${label}</button>`).join('')}
    </div></div>`;
  const left = ['clean', 'line', 'tp'].filter((k) => picked[k] == null).length;
  $('#page').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:16px">
      <a href="#/b/${b.id}" class="back" aria-label="Back"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"></path></svg></a>
      <div><h1>How was ${esc(name(b))}?</h1><p class="sub" style="margin:4px 0 0">Help the next person. No typing.</p></div>
      <div class="card" style="gap:18px">
        ${q('clean', 'How clean?', [[1, 'Gross'], [2, 'OK'], [3, 'Clean']])}
        ${q('line', 'Any line?', [[0, 'None'], [1, 'Short'], [2, 'Long']])}
        ${q('tp', 'Toilet paper?', [[0, 'Yes'], [1, 'Some stalls'], [2, 'Out']])}
      </div>
      <button class="btn primary" id="send" ${left ? 'disabled' : ''}>Post rating</button>
      <a class="btn" href="#/" style="border:0;background:none;color:var(--accent)">Not now</a>
    </div>`;
  document.querySelectorAll('.opt').forEach((el) => el.addEventListener('click', () => {
    picked[el.dataset.k] = Number(el.dataset.v);
    renderRate(b);
  }));
  $('#send').addEventListener('click', async () => {
    $('#send').disabled = true;
    const ok = await post({ type: 'rate', id: b.id, clean: picked.clean, line: picked.line, tp: picked.tp });
    if (!ok) { $('#send').disabled = false; return; }
    if (store.get('pending')?.id === b.id) store.set('pending', null);
    renderRate.picked = null;
    toast("Thanks! It's live for everyone.");
    location.hash = `#/b/${b.id}`;
  });
}

function go(b) {
  post({ type: 'go', id: b.id }, true);
  store.set('pending', { id: b.id, t: Date.now() });
  window.open(`https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}&travelmode=walking`, '_blank', 'noopener');
  toast(`Head to ${floorText(b) || 'the bathroom'}${b.where ? `: ${b.where}` : ''}`);
  render();
}

function render() {
  const [, view, id] = location.hash.split('/');
  const b = id && byId(id);
  const onHome = !b || (view !== 'b' && view !== 'rate');
  $('#home').hidden = !onHome;
  $('#page').hidden = onHome;
  if (onHome) renderHome();
  else if (view === 'rate') renderRate(b);
  else renderDetail(b);
  if (onHome) map?.invalidateSize();
}

// Leaving or re-entering a screen starts the rating form fresh.
window.addEventListener('hashchange', () => { renderRate.picked = null; render(); window.scrollTo(0, 0); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshEvents(); });
navigator.geolocation?.watchPosition(
  (p) => { const first = !pos; pos = { lat: p.coords.latitude, lng: p.coords.longitude }; if (first && map) map.setView([pos.lat, pos.lng], 17); render(); },
  () => {}, { enableHighAccuracy: true, maximumAge: 30000 },
);

bathrooms = loadBathrooms(await (await fetch('bathrooms.csv', { cache: 'no-store' })).text());
render();
refreshEvents();
setInterval(refreshEvents, 60000);
