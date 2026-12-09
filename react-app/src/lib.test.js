import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCSV, loadBathrooms, summarize, validateEvent, score, walkMinutes } from './lib.js';

test('walkMinutes: a bathroom one floor away in your building beats one across campus', () => {
  const me = { building: 'Butler Library', floor: '3', lat: 40.8064, lng: -73.9632 };
  const sameBldg = walkMinutes(me, { building: 'Butler Library', floor: '2', lat: 40.8064, lng: -73.9632 });
  const across = walkMinutes(me, { building: 'Pupin Hall', floor: '1', lat: 40.81, lng: -73.9612 });
  assert.equal(sameBldg, 1);
  assert.ok(across > 4);
});

test('parseCSV handles quotes, commas, CRLF and BOM', () => {
  const rows = parseCSV('﻿a,b\r\n"x, ""y""",2\r\n\r\n');
  assert.deepEqual(rows, [{ a: 'x, "y"', b: '2' }]);
});

test('bathrooms.csv loads with unique ids', () => {
  const list = loadBathrooms(readFileSync(new URL('../public/bathrooms.csv', import.meta.url), 'utf8'));
  assert.ok(list.length > 40);
  assert.equal(new Set(list.map((b) => b.id)).size, list.length);
  assert.ok(list.every((b) => Number.isFinite(b.lat) && Number.isFinite(b.lng)));
});

test('blank id is generated from building, floor and where', () => {
  const [b] = loadBathrooms('id,building,floor,where,lat,lng\n,Lerner Hall,3,By the ramp,40.8,-73.9\n');
  assert.equal(b.id, 'lerner-hall-3-by-the-ramp');
});

test('summarize uses only the last 3 hours for "right now"', () => {
  const now = 10 * 3600e3;
  const events = [
    { type: 'rate', id: 'x', clean: 3, line: 0, tp: 0, t: now - 60e3 },
    { type: 'report', id: 'x', tp: 2, t: now - 30e3 },
    { type: 'rate', id: 'x', clean: 1, line: 2, tp: 2, t: now - 5 * 3600e3 },
    { type: 'go', id: 'x', t: now },
  ];
  const s = summarize(events, 'x', now);
  assert.equal(s.count, 2);
  assert.equal(s.clean, 3);
  assert.equal(s.line, 0);
  assert.equal(s.tp, 2);
  assert.equal(s.updated, now - 30e3);
});

test('score prefers a clean, line-free bathroom over a closer crowded one', () => {
  const good = score({}, { clean: 3, line: 0, tp: 0 }, 4);
  const crowded = score({}, { clean: 2, line: 2, tp: 0 }, 2);
  assert.ok(good < crowded);
});

test('validateEvent accepts good input and rejects bad input', () => {
  assert.deepEqual(validateEvent({ type: 'rate', id: 'butler-library-5', clean: 3, line: 0, tp: 1, p: 'P2' }),
    { type: 'rate', id: 'butler-library-5', clean: 3, line: 0, tp: 1, p: 'P2' });
  assert.deepEqual(validateEvent({ type: 'go', id: 'lerner-5', extra: 'dropped' }), { type: 'go', id: 'lerner-5' });
  assert.equal(validateEvent({ type: 'rate', id: 'x', clean: 3, line: 0 }), null); // missing tp
  assert.equal(validateEvent({ type: 'rate', id: 'x', clean: 4, line: 0, tp: 0 }), null);
  assert.equal(validateEvent({ type: 'rate', id: 'x', clean: '3', line: 0, tp: 0 }), null);
  assert.equal(validateEvent({ type: 'go', id: '<script>' }), null);
  assert.equal(validateEvent({ type: 'go', id: 'x', p: 'Jane Doe' }), null);
  assert.equal(validateEvent({ type: 'delete', id: 'x' }), null);
  assert.equal(validateEvent(null), null);
});
