import { validateEvent, LABELS } from '../lib.js';

// Set automatically when an Upstash Redis database is connected to the Vercel project.
const DB_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const DB_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(command) {
  const r = await fetch(DB_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${DB_TOKEN}` },
    body: JSON.stringify(command),
  });
  if (!r.ok) throw new Error(`Redis error ${r.status}`);
  return (await r.json()).result;
}

const noDb = () => Response.json({ error: 'Ratings database not connected' }, { status: 503 });

export async function GET(request) {
  if (!DB_URL) return noDb();
  // shortcut: only the newest 5000 events are read; fine for a class study, page through LRANGE if it grows.
  const events = (await redis(['LRANGE', 'events', '0', '4999'])).map((s) => JSON.parse(s));

  if (new URL(request.url).searchParams.has('csv')) {
    const head = 'time,participant,type,bathroom,clean,line,tp';
    const rows = events.map((e) => [
      new Date(e.t).toISOString(), e.p ?? '', e.type, e.id,
      LABELS.clean[e.clean] ?? '', LABELS.line[e.line] ?? '', LABELS.tp[e.tp] ?? '',
    ].join(','));
    return new Response([head, ...rows].join('\n'), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': 'attachment; filename="cu-on-the-loo-events.csv"',
      },
    });
  }
  return Response.json({ events }, { headers: { 'cache-control': 'no-store' } });
}

export async function POST(request) {
  if (!DB_URL) return noDb();
  let body = null;
  try { body = await request.json(); } catch {}
  const event = validateEvent(body);
  if (!event) return Response.json({ error: 'Invalid rating' }, { status: 400 });
  event.t = Date.now();
  // shortcut: no rate limiting or auth; fine for a short study with a private link.
  await redis(['LPUSH', 'events', JSON.stringify(event)]);
  return Response.json({ ok: true, event });
}
