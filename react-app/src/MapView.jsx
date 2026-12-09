import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { summarize } from './lib.js';
import { LOW_LIBRARY, floorText, esc } from './ui.js';

export default function MapView({ bathrooms, events, pos }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const centered = useRef(false);

  useEffect(() => {
    map.current = L.map(el.current, { zoomControl: false }).setView([LOW_LIBRARY.lat, LOW_LIBRARY.lng], 16);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    return () => map.current.remove();
  }, []);

  useEffect(() => {
    if (pos && !centered.current) { centered.current = true; map.current.setView([pos.lat, pos.lng], 17); }
  }, [pos]);

  useEffect(() => {
    layer.current.clearLayers();
    const now = Date.now();
    const groups = new Map();
    for (const b of bathrooms) {
      const key = `${b.lat},${b.lng}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(b);
    }
    for (const list of groups.values()) {
      const sums = list.map((b) => summarize(events, b.id, now));
      const bad = sums.every((s) => s.line > 0 || s.tp === 2) && sums.some((s) => s.count);
      const icon = L.divIcon({
        className: '',
        html: `<div class="pin ${bad ? 'warn' : ''}">${list.length}</div>`,
        iconSize: [28, 28], iconAnchor: [14, 14],
      });
      const links = list.map((b) => `<a href="#/b/${b.id}">${esc(floorText(b) || b.building)}</a>`).join('<br>');
      L.marker([list[0].lat, list[0].lng], { icon, title: list[0].building }).bindPopup(`<b>${esc(list[0].building)}</b><br>${links}`).addTo(layer.current);
    }
    if (pos) L.circleMarker([pos.lat, pos.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#2563EB', fillOpacity: 1 }).addTo(layer.current);
  }, [bathrooms, events, pos]);

  return <div id="map" ref={el} role="region" aria-label="Campus map of bathrooms" />;
}
