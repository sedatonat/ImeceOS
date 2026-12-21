'use client';
// K34-10: the map provider sits behind an abstraction. Default is MapLibre + OpenFreeMap (no key).
// NEXT_PUBLIC_MAP_STYLE_LIGHT / _DARK can supply another style (e.g. MapTiler, or an interim layer when moving to Google).
import { useEffect, useRef } from 'react';
import maplibregl, { type Map as MlMap, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

const LIGHT = process.env.NEXT_PUBLIC_MAP_STYLE_LIGHT || 'https://tiles.openfreemap.org/styles/positron';
const DARK = process.env.NEXT_PUBLIC_MAP_STYLE_DARK || 'https://tiles.openfreemap.org/styles/dark';

export type MapPoint = { id: string; lng: number; lat: number; color: string; risk: boolean; plate: string; size: number; op: number; show: boolean };
export type MapRoute = { id: string; kind: 'sel' | 'hov' | 'all'; coords: [number, number][]; done: [number, number][] };
export type MapSite = { code: string; lng: number; lat: number };
export type Focus = { lng: number; lat: number; padRight: number; padBottom: number; zoom: number } | null;

type Props = {
  dark?: boolean; points: MapPoint[]; routes: MapRoute[]; sites: MapSite[]; focus: Focus; fit?: [number, number, number, number];
  interactive?: boolean; onHover?: (id: string | null) => void; onPick?: (id: string) => void; onMap?: (m: MlMap | null) => void; onMove?: () => void;
};

const fcPoints = (pts: MapPoint[]) => ({ type: 'FeatureCollection' as const, features: pts.map((p) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] }, properties: { id: p.id, color: p.color, risk: p.risk ? 1 : 0, plate: p.plate, size: p.size, op: p.op, show: p.show ? 1 : 0 } })) });
const fcRoutes = (rs: MapRoute[]) => ({
  type: 'FeatureCollection' as const,
  features: rs.flatMap((r) => [
    { type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: r.coords }, properties: { kind: r.kind, part: 'all' } },
    ...(r.done.length > 1 ? [{ type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: r.done }, properties: { kind: r.kind, part: 'done' } }] : []),
  ]),
});
const fcSites = (ss: MapSite[]) => ({ type: 'FeatureCollection' as const, features: ss.map((s) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [s.lng, s.lat] }, properties: { code: s.code } })) });

export default function MapView(props: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const styleUrl = props.dark ? DARK : LIGHT;

  const addLayers = (m: MlMap) => {
    const P = latest.current;
    if (!m.getSource('routes')) m.addSource('routes', { type: 'geojson', data: fcRoutes(P.routes) });
    if (!m.getSource('sites')) m.addSource('sites', { type: 'geojson', data: fcSites(P.sites) });
    if (!m.getSource('trips')) m.addSource('trips', { type: 'geojson', data: fcPoints(P.points) });
    const font = ['Noto Sans Regular'];
    if (!m.getLayer('route-all')) m.addLayer({ id: 'route-all', type: 'line', source: 'routes', filter: ['==', ['get', 'part'], 'all'], layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': ['match', ['get', 'kind'], 'sel', P.dark ? '#E2E8F0' : '#0F172A', 'hov', '#475569', '#94A3B8'], 'line-width': ['match', ['get', 'kind'], 'all', 1.2, 2.5], 'line-dasharray': [2, 1.5] } });
    if (!m.getLayer('route-done')) m.addLayer({ id: 'route-done', type: 'line', source: 'routes', filter: ['==', ['get', 'part'], 'done'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#2563EB', 'line-width': 3.5 } });
    if (!m.getLayer('site-c')) m.addLayer({ id: 'site-c', type: 'circle', source: 'sites', paint: { 'circle-radius': 6, 'circle-color': '#FACC15', 'circle-stroke-color': '#0F172A', 'circle-stroke-width': 2 } });
    if (!m.getLayer('site-l')) m.addLayer({ id: 'site-l', type: 'symbol', source: 'sites', layout: { 'text-field': ['get', 'code'], 'text-font': font, 'text-size': 11, 'text-offset': [0, -1.3], 'text-allow-overlap': true }, paint: { 'text-color': P.dark ? '#F8FAFC' : '#0F172A', 'text-halo-color': P.dark ? '#0B121C' : '#FFFFFF', 'text-halo-width': 1.5 } });
    if (!m.getLayer('trip-c')) m.addLayer({ id: 'trip-c', type: 'circle', source: 'trips', paint: {
      'circle-radius': ['get', 'size'], 'circle-color': ['get', 'color'], 'circle-opacity': ['get', 'op'], 'circle-stroke-opacity': ['get', 'op'],
      'circle-stroke-color': ['case', ['==', ['get', 'risk'], 1], '#EA580C', '#FFFFFF'], 'circle-stroke-width': ['case', ['==', ['get', 'risk'], 1], 3, 2] } });
    const lab = { 'text-field': ['get', 'plate'], 'text-font': font, 'text-size': 11, 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-optional': true } as any;
    const labP = { 'text-color': P.dark ? '#F8FAFC' : '#0F172A', 'text-halo-color': P.dark ? '#0B121C' : '#FFFFFF', 'text-halo-width': 1.5 };
    if (!m.getLayer('trip-l')) m.addLayer({ id: 'trip-l', type: 'symbol', source: 'trips', minzoom: 5, layout: lab, paint: labP });
    if (!m.getLayer('trip-l2')) m.addLayer({ id: 'trip-l2', type: 'symbol', source: 'trips', maxzoom: 5, filter: ['==', ['get', 'show'], 1], layout: { ...lab, 'text-allow-overlap': true }, paint: labP });
  };

  useEffect(() => {
    if (!box.current) return;
    const m = new maplibregl.Map({ container: box.current, style: styleUrl, bounds: props.fit ?? [-22, 8, 92, 60], attributionControl: { compact: true }, interactive: props.interactive !== false, dragRotate: false, pitchWithRotate: false });
    map.current = m;
    m.touchZoomRotate.disableRotation();
    m.on('style.load', () => addLayers(m));
    m.on('error', (e: any) => { if (props.dark && String(e?.error?.message ?? '').includes('styles/dark')) m.setStyle(LIGHT); });
    m.on('mousemove', 'trip-c', (e) => { m.getCanvas().style.cursor = 'pointer'; const id = e.features?.[0]?.properties?.id; if (id) latest.current.onHover?.(String(id)); });
    m.on('mouseleave', 'trip-c', () => { m.getCanvas().style.cursor = ''; latest.current.onHover?.(null); });
    m.on('click', 'trip-c', (e) => { const id = e.features?.[0]?.properties?.id; if (id) latest.current.onPick?.(String(id)); });
    m.on('move', () => latest.current.onMove?.());
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(box.current);
    props.onMap?.(m);
    return () => { ro.disconnect(); props.onMap?.(null); m.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { const m = map.current; if (m && m.isStyleLoaded()) m.setStyle(styleUrl); }, [styleUrl]);

  useEffect(() => {
    const m = map.current; if (!m) return;
    (m.getSource('trips') as GeoJSONSource | undefined)?.setData(fcPoints(props.points));
    (m.getSource('routes') as GeoJSONSource | undefined)?.setData(fcRoutes(props.routes));
    (m.getSource('sites') as GeoJSONSource | undefined)?.setData(fcSites(props.sites));
  }, [props.points, props.routes, props.sites]);

  const f = props.focus;
  useEffect(() => {
    const m = map.current; if (!m || !f) return;
    m.easeTo({ center: [f.lng, f.lat], zoom: Math.max(m.getZoom(), f.zoom), padding: { right: f.padRight, bottom: f.padBottom, left: 0, top: 0 }, duration: 900 });
  }, [f?.lng, f?.lat, f?.padRight, f?.padBottom, f?.zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current; if (!m || f || !props.fit) return;
    m.easeTo({ padding: { right: 0, bottom: 0, left: 0, top: 0 }, duration: 300 });
  }, [!!f]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className={`absolute inset-0 ${props.dark ? '' : 'dim-soft'}`}><div ref={box} className="h-full w-full" /></div>;
}
