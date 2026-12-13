'use client';
// Geçmiş izi haritası: güzergâh çizgisi, duruşlar (büyüklük = süre), AirTag noktaları, zaman imleci.
import { useEffect, useRef } from 'react';
import maplibregl, { type Map as MlMap, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

const LIGHT = process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT || 'https://tiles.openfreemap.org/styles/positron';
export type TStop = { id: number; lng: number; lat: number; color: string; r: number; label: string; sel: boolean };
type Props = { line: [number, number][]; plan: [number, number][]; stops: TStop[]; tags: [number, number][]; cursor: [number, number] | null; fitKey: string; fly: [number, number] | null; onStop?: (id: number) => void };

const fc = (features: any[]) => ({ type: 'FeatureCollection' as const, features });
const ln = (c: [number, number][]) => fc(c.length > 1 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: c }, properties: {} }] : []);
const pts = (c: [number, number][]) => fc(c.map((x) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: x }, properties: {} })));

export default function TrackMap(p: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const latest = useRef(p); latest.current = p;
  const ready = useRef(false);

  const push = (m: MlMap) => {
    const P = latest.current;
    (m.getSource('plan') as GeoJSONSource)?.setData(ln(P.plan));
    (m.getSource('line') as GeoJSONSource)?.setData(ln(P.line));
    (m.getSource('tags') as GeoJSONSource)?.setData(pts(P.tags));
    (m.getSource('stops') as GeoJSONSource)?.setData(fc(P.stops.map((s) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [s.lng, s.lat] }, properties: { id: s.id, color: s.color, r: s.r, label: s.label, sel: s.sel ? 1 : 0 } }))));
    (m.getSource('cursor') as GeoJSONSource)?.setData(pts(P.cursor ? [P.cursor] : []));
  };
  const fit = (m: MlMap) => {
    const c = latest.current.line.length ? latest.current.line : latest.current.plan;
    if (!c.length) return;
    const b = new maplibregl.LngLatBounds(c[0], c[0]); c.forEach((x) => b.extend(x));
    m.fitBounds(b, { padding: 60, duration: 600, maxZoom: 9 });
  };

  useEffect(() => {
    if (!box.current) return;
    const m = new maplibregl.Map({ container: box.current, style: LIGHT, center: [35, 40], zoom: 3, attributionControl: { compact: true }, dragRotate: false });
    map.current = m;
    m.on('style.load', () => {
      m.addSource('plan', { type: 'geojson', data: ln([]) }); m.addSource('line', { type: 'geojson', data: ln([]) });
      m.addSource('tags', { type: 'geojson', data: pts([]) }); m.addSource('stops', { type: 'geojson', data: fc([]) }); m.addSource('cursor', { type: 'geojson', data: pts([]) });
      m.addLayer({ id: 'plan', type: 'line', source: 'plan', paint: { 'line-color': '#94A3B8', 'line-width': 2, 'line-dasharray': [2, 2] } });
      m.addLayer({ id: 'line', type: 'line', source: 'line', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#1D4ED8', 'line-width': 3.5 } });
      m.addLayer({ id: 'tags', type: 'circle', source: 'tags', paint: { 'circle-radius': 3.5, 'circle-color': '#EA580C', 'circle-opacity': 0.75, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 1 } });
      m.addLayer({ id: 'stops', type: 'circle', source: 'stops', paint: { 'circle-radius': ['get', 'r'], 'circle-color': ['get', 'color'], 'circle-opacity': 0.85, 'circle-stroke-color': ['case', ['==', ['get', 'sel'], 1], '#0F172A', '#FFFFFF'], 'circle-stroke-width': ['case', ['==', ['get', 'sel'], 1], 3, 1.5] } });
      m.addLayer({ id: 'cursor', type: 'circle', source: 'cursor', paint: { 'circle-radius': 9, 'circle-color': '#0F172A', 'circle-stroke-color': '#FACC15', 'circle-stroke-width': 3 } });
      ready.current = true; push(m); fit(m);
    });
    m.on('click', 'stops', (e) => { const id = e.features?.[0]?.properties?.id; if (id != null) latest.current.onStop?.(Number(id)); });
    m.on('mouseenter', 'stops', () => { m.getCanvas().style.cursor = 'pointer'; });
    m.on('mouseleave', 'stops', () => { m.getCanvas().style.cursor = ''; });
    const ro = new ResizeObserver(() => m.resize()); ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; ready.current = false; };
  }, []);

  useEffect(() => { const m = map.current; if (m && ready.current) push(m); }, [p.line, p.plan, p.stops, p.tags, p.cursor]);
  useEffect(() => { const m = map.current; if (m && ready.current) fit(m); }, [p.fitKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const m = map.current; if (m && p.fly) m.flyTo({ center: p.fly, zoom: Math.max(m.getZoom(), 8), duration: 700 }); }, [p.fly?.[0], p.fly?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="absolute inset-0"><div ref={box} className="h-full w-full" /></div>;
}
