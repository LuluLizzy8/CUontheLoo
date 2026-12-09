import { useEffect, useState } from 'react';
import { loadBathrooms, summarize, distanceM, cleanWord, ago, LABELS } from './lib.js';
import { watchEvents, postEvent, connected } from './firebase.js';
import { store, TP_TEXT, FLOORS, floorText, name, facts, updated, chips, ranked } from './ui.js';
import MapView from './MapView.jsx';

const VISIT_PROMPT_MS = 90 * 60 * 1000;
const code = new URLSearchParams(location.search).get('p');
if (code && /^P\d{1,3}$/.test(code)) store.set('participant', code);

const Back = ({ href }) => (
  <a href={href} className="back" aria-label="Back">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
  </a>
);

const Chip = ({ c }) => <span className={`chip ${c.warn ? 'warn' : ''} ${c.none ? 'none' : ''}`}>{c.text}</span>;

export default function App() {
  const [bathrooms, setBathrooms] = useState([]);
  const [events, setEvents] = useState([]);
  const [online, setOnline] = useState(null); // null = ratings still loading
  const [csv, setCsv] = useState('loading');
  const [pos, setPos] = useState(null);
  const [hash, setHash] = useState(location.hash);
  const [msg, setMsg] = useState(null);
  const [filters, setFilters] = useState(new Set());
  const [where, setWhereState] = useState(() => store.get('where'));
  const [pending, setPendingState] = useState(() => store.get('pending'));
  const setWhere = (v) => { store.set('where', v); setWhereState(v); };
  const setPending = (v) => { store.set('pending', v); setPendingState(v); };

  useEffect(() => {
    fetch('/bathrooms.csv', { cache: 'no-store' })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then((t) => { setBathrooms(loadBathrooms(t)); setCsv('ok'); })
      .catch(() => setCsv('error'));
  }, []);
  useEffect(() => watchEvents((e) => { setEvents(e); setOnline(true); }, () => setOnline(false)), []);
  useEffect(() => {
    const f = () => { setHash(location.hash); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  useEffect(() => {
    const id = navigator.geolocation?.watchPosition(
      (p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => {}, { enableHighAccuracy: true, maximumAge: 30000 });
    return () => id != null && navigator.geolocation.clearWatch(id);
  }, []);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 2500); return () => clearTimeout(t); }, [msg]);

  async function post(event, quiet = false) {
    const p = store.get('participant');
    try { if (await postEvent(p ? { ...event, p } : event)) return true; } catch {}
    if (!quiet) setMsg(connected ? "Couldn't send. Check your connection and try again." : "Ratings aren't connected. Nothing was saved.");
    return false;
  }

  function go(b) {
    post({ type: 'go', id: b.id }, true);
    setPending({ id: b.id, t: Date.now() });
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}&travelmode=walking`, '_blank', 'noopener');
    setMsg(`Head to ${floorText(b) || 'the bathroom'}${b.where ? `: ${b.where}` : ''}`);
  }

  const [, view, id] = hash.split('/');
  const b = id && bathrooms.find((x) => x.id === id);
  const shared = { bathrooms, events, pos, filters, online };
  let page;
  if (b && view === 'rate') page = <Rate key={b.id} b={b} post={post} done={() => { if (pending?.id === b.id) setPending(null); setMsg('Thanks for rating'); location.hash = `#/b/${b.id}`; }} />;
  else if (b && view === 'b') page = <Detail b={b} events={events} online={online} go={go} post={post} toast={setMsg} />;
  else if (csv !== 'ok') page = <div className="stack"><h1>CU on the Loo</h1><p className="note" role="status">{csv === 'loading' ? 'Loading bathrooms…' : "Couldn't load bathrooms. Check your connection and refresh."}</p></div>;
  else page = <Home {...shared} where={where} setWhere={setWhere} go={go} pending={pending} dismiss={() => setPending(null)}
    toggle={(k) => setFilters((f) => { const n = new Set(f); n.has(k) ? n.delete(k) : n.add(k); return n; })} />;

  return (
    <div className="app">
      {page}
      {msg && <div className="toast" role="status">{msg}</div>}
    </div>
  );
}

function Home({ where, setWhere, go, pending, dismiss, toggle, ...shared }) {
  const { bathrooms, events, pos, filters, online } = shared;
  const now = Date.now();
  // GPS only suggests a building; the student confirms it.
  const suggested = where?.building ?? (pos && [...bathrooms].sort((a, b) => distanceM(pos, a) - distanceM(pos, b))[0]?.building);
  const buildings = [...new Set(bathrooms.map((b) => b.building))].sort();
  const pb = pending && now - pending.t < VISIT_PROMPT_MS && bathrooms.find((b) => b.id === pending.id);
  const active = where || (suggested && { building: suggested, floor: '1' });
  const rows = ranked(shared, now, active);
  const [best, ...rest] = rows;
  const list = (active ? rest : rows).slice(0, 25);
  const filterBtn = (k, label) => <button key={k} className="filter" aria-pressed={filters.has(k)} onClick={() => toggle(k)}>{label}</button>;

  return (
    <div className="stack">
      <header>
        <h1>CU on the Loo</h1>
        {where && <div className="near">{where.building} · {floorText(where)}</div>}
      </header>
      {pb && (
        <div className="banner">
          <a href={`#/rate/${pb.id}`} className="grow">
            <span>Back from {name(pb)}?</span>
            <small>Rate it</small>
          </a>
          <button onClick={dismiss} aria-label="Dismiss">×</button>
        </div>
      )}
      <MapView bathrooms={bathrooms} events={events} pos={pos} />
      <div className="card">
        <span className="title small">Where are you?</span>
        <div className="where">
          <label className="field">Building
            <select value={suggested ?? ''} onChange={(e) => setWhere({ building: e.target.value, floor: where?.floor ?? '1' })}>
              <option value="" disabled>Choose…</option>
              {buildings.map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
          <label className="field">Floor
            <select value={where?.floor ?? '1'} onChange={(e) => suggested && setWhere({ building: suggested, floor: e.target.value })}>
              {FLOORS.map((f) => <option key={f} value={f}>{f === 'B' ? 'Basement' : f}</option>)}
            </select>
          </label>
        </div>
        {!where && suggested && <span className="sub">Suggested from your location</span>}
      </div>
      {active && (best ? (
        <div className="card">
          <div className="row"><span className="eyebrow blue">Best pick</span><span className="sub">{updated(best.s, now)}</span></div>
          <a href={`#/b/${best.b.id}`} className="pick">
            <span className="title">{name(best.b)}</span>
            <span className="sub">{facts(best.b)} · {best.hint}</span>
          </a>
          <div className="chips">{chips(best.s).map((c) => <Chip key={c.text} c={c} />)}</div>
          <button className="btn primary" onClick={() => go(best.b)}>Take me there</button>
        </div>
      ) : <div className="card"><span className="sub">No bathrooms match these filters.</span></div>)}
      <div className="filters" role="group" aria-label="Filters">
        {filterBtn('noline', 'No line')}{filterBtn('allgender', 'All-gender')}{filterBtn('single', 'Single stall')}{filterBtn('open', 'No swipe needed')}
      </div>
      {list.length > 0 && (
        <div className="list">
          {list.map(({ b, s, hint }) => (
            <a key={b.id} className="item" href={`#/b/${b.id}`}>
              <span className="grow">
                <span className="name">{name(b)}</span>
                <span className="sub">{facts(b)} · {hint} · {updated(s, now).toLowerCase()}</span>
              </span>
              <Chip c={chips(s)[0]} />
            </a>
          ))}
        </div>
      )}
      {online === null && <p className="note" role="status">Loading live ratings…</p>}
      {online === false && <p className="note" role="status">Ratings are offline. Showing locations only.</p>}
    </div>
  );
}

const Tile = ({ label, value, warn }) => (
  <div className={`tile ${value == null ? 'none' : warn ? 'warn' : ''}`}><span>{label}</span><b>{value ?? '—'}</b></div>
);

function Detail({ b, events, online, go, post, toast }) {
  const now = Date.now();
  const [reporting, setReporting] = useState(false);
  const s = summarize(events, b.id, now);
  return (
    <div className="stack">
      <Back href="#/" />
      <div className="head">
        <h1 className="big">{name(b)}</h1>
        <span className="sub">{facts(b)}</span>
      </div>
      {(b.where || b.notes) && (
        <div className="card">
          <span className="eyebrow">Where</span>
          {b.where && <span>{b.where}</span>}
          {b.notes && <span className="sub">{b.notes}</span>}
          <span className="sub tiny">Source: {b.source || 'our team'}{b.scouted && ` · checked ${b.scouted}`}</span>
        </div>
      )}
      <div className="card">
        <div className="row"><span className="eyebrow">Right now</span><span className="sub">{s.count ? `${s.count} rating${s.count === 1 ? '' : 's'} in 3 hr` : 'No ratings in 3 hr'}</span></div>
        <div className="tiles">
          <Tile label="Clean" value={s.clean == null ? null : cleanWord(s.clean)} warn={s.clean < 2.5} />
          <Tile label="Line" value={s.line == null ? null : LABELS.line[s.line]} warn={s.line > 0} />
          <Tile label="Toilet paper" value={s.tp == null ? null : LABELS.tp[s.tp]} warn={s.tp > 0} />
        </div>
        {s.recent.length ? s.recent.map((e) => (
          <div key={e.t + e.type} className="row small">
            <span>{e.type === 'report' ? `Reported: ${TP_TEXT[e.tp].toLowerCase()}`
              : [LABELS.clean[e.clean], e.line === 0 ? 'No line' : `${LABELS.line[e.line]} line`, TP_TEXT[e.tp]].join(' · ')}</span>
            <span className="sub">{ago(e.t, now)}</span>
          </div>
        )) : <span className="sub">{online === null ? 'Loading ratings…' : online ? 'No ratings yet' : "Ratings are offline right now"}</span>}
      </div>
      <button className="btn primary" onClick={() => go(b)}>Take me there</button>
      <a className="btn" href={`#/rate/${b.id}`}>Rate it</a>
      <button className="btn" disabled={reporting} onClick={async () => {
        setReporting(true);
        if (await post({ type: 'report', id: b.id, tp: 2 })) toast('Reported. Thanks!');
        setReporting(false);
      }}>{reporting ? 'Sending…' : 'Report: out of toilet paper'}</button>
    </div>
  );
}

function Rate({ b, post, done }) {
  const [picked, setPicked] = useState({});
  const [sending, setSending] = useState(false);
  const q = (key, title, values) => (
    <div className="q"><h3>{title}</h3><div className="opts">
      {values.map(([v, label]) => <button key={v} className="opt" aria-pressed={picked[key] === v} onClick={() => setPicked((p) => ({ ...p, [key]: v }))}>{label}</button>)}
    </div></div>
  );
  const ready = ['clean', 'line', 'tp'].every((k) => picked[k] != null);
  async function send() {
    setSending(true);
    if (await post({ type: 'rate', id: b.id, ...picked })) done();
    else setSending(false);
  }
  return (
    <div className="stack">
      <Back href={`#/b/${b.id}`} />
      <h1>How was {name(b)}?</h1>
      <div className="card roomy">
        {q('clean', 'How clean?', [[1, 'Gross'], [2, 'OK'], [3, 'Clean']])}
        {q('line', 'Any line?', [[0, 'None'], [1, 'Short'], [2, 'Long']])}
        {q('tp', 'Toilet paper?', [[0, 'Yes'], [1, 'Some stalls'], [2, 'Out']])}
      </div>
      <button className="btn primary" disabled={!ready || sending} onClick={send}>{sending ? 'Posting…' : 'Post rating'}</button>
      <a className="btn link" href="#/">Not now</a>
    </div>
  );
}
