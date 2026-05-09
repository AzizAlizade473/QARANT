'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { bakuTime } from '@/lib/utils';
import { AGENCIES } from '@/lib/constants';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN!;

type Issue = {
  id: string;
  category: string;
  status: string;
  severity: string;
  sla_deadline: string | null;
  escalation: string;
  lat: number;
  lng: number;
  agencies: { name: string } | null;
  created_at: string;
};

const STATUS_COLOR: Record<string, string> = {
  UNVERIFIED:           '#E24B4A',
  ASSIGNED:             '#F59E0B',
  ICRADA:               '#3B82F6',
  PENDING_VERIFICATION: '#A855F7',
  CLOSED:               '#22C55E',
};

export default function ExecutiveDashboard() {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map          = useRef<mapboxgl.Map | null>(null);
  const markers      = useRef<Map<string, mapboxgl.Marker>>(new Map()); // track by issue id

  const [issues, setIssues]       = useState<Issue[]>([]);
  const [filter, setFilter]       = useState<string>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const updateMarkers = useCallback((data: Issue[]) => {
    if (!map.current) return;

    const incoming = new Set(data.map(i => i.id));

    // Remove stale markers
    markers.current.forEach((marker, id) => {
      if (!incoming.has(id)) {
        marker.remove();
        markers.current.delete(id);
      }
    });

    // Add or update markers
    data.forEach(issue => {
      const color = STATUS_COLOR[issue.status] ?? '#888';
      if (markers.current.has(issue.id)) {
        // Update popup content only — position doesn't change
        return;
      }
      const popup = new mapboxgl.Popup({ offset: 10 }).setHTML(`
        <div style="font-family:sans-serif;font-size:12px;padding:4px;min-width:140px;">
          <p style="font-weight:700;margin:0 0 4px;">${issue.category ?? '—'}</p>
          <p style="margin:0;color:#555;">${issue.agencies?.name ?? '—'}</p>
          <p style="margin:4px 0 0;color:#999;font-size:10px;">${issue.status}</p>
        </div>
      `);

      const el = document.createElement('div');
      el.style.cssText = `
        width:14px;height:14px;border-radius:50%;background:${color};
        border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,.4);cursor:pointer;
        transition:transform .15s;
      `;
      el.onmouseenter = () => { el.style.transform = 'scale(1.5)'; };
      el.onmouseleave = () => { el.style.transform = 'scale(1)'; };
      el.onclick      = () => setSelectedId(issue.id);

      const marker = new mapboxgl.Marker({ element: el })
        .setLngLat([issue.lng, issue.lat])
        .setPopup(popup)
        .addTo(map.current!);

      markers.current.set(issue.id, marker);
    });
  }, []);

  const fetchIssues = useCallback(async () => {
    const { data, error } = await supabase
      .from('issues')
      .select('id, category, status, severity, sla_deadline, escalation, lat, lng, created_at, agencies(name)')
      .neq('status', 'CLOSED')
      .order('created_at', { ascending: false });

    if (error) { console.error(error); return; }
    const safe = (data ?? []) as unknown as Issue[];
    setIssues(safe);
    updateMarkers(safe);
  }, [updateMarkers]);

  // Init map once
  useEffect(() => {
    if (map.current || !mapContainer.current) return;
    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style:     'mapbox://styles/mapbox/dark-v11',
      center:    [49.8671, 40.4093],
      zoom:      13,
    });
    map.current.on('load', fetchIssues);
    map.current.addControl(new mapboxgl.NavigationControl(), 'bottom-right');
  }, [fetchIssues]);

  // Realtime subscription
  useEffect(() => {
    fetchIssues();
    const channel = supabase
      .channel('qarant_dashboard')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'issues' }, fetchIssues)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [fetchIssues]);

  // Stats
  const slaBreaches  = issues.filter(i => i.escalation !== 'NONE').length;
  const pendingVerify = issues.filter(i => i.status === 'PENDING_VERIFICATION').length;
  const activeIssues = issues.filter(i => ['ASSIGNED','ICRADA'].includes(i.status)).length;

  const agencyStats = AGENCIES.map(ag => ({
    ...ag,
    count: issues.filter(i => (i.agencies as any)?.name === ag.label).length,
  }));

  const displayed = filter === 'ALL'
    ? issues
    : issues.filter(i => i.status === filter);

  const selected = issues.find(i => i.id === selectedId);

  return (
    <div className="flex h-screen bg-gray-950 text-white overflow-hidden font-sans">

      {/* ── SIDEBAR ── */}
      <div className="w-80 border-r border-gray-800 flex flex-col overflow-hidden">

        {/* Header */}
        <div className="p-4 border-b border-gray-800">
          <h1 className="text-lg font-bold tracking-wide">QARANT</h1>
          <p className="text-xs text-gray-400 uppercase tracking-wider">Nərimanov İcra Hakimiyyəti</p>
        </div>

        {/* KPI cards */}
        <div className="grid grid-cols-3 gap-2 p-3 border-b border-gray-800">
          <div className="bg-gray-900 rounded p-2 text-center">
            <p className="text-xs text-gray-500">Aktiv</p>
            <p className="text-2xl font-bold text-blue-400">{activeIssues}</p>
          </div>
          <div className="bg-gray-900 rounded p-2 text-center border border-red-900/50">
            <p className="text-xs text-gray-500">SLA pozuntusu</p>
            <p className="text-2xl font-bold text-red-500">{slaBreaches}</p>
          </div>
          <div className="bg-gray-900 rounded p-2 text-center border border-purple-900/50">
            <p className="text-xs text-gray-500">Gözlər doğrulama</p>
            <p className="text-2xl font-bold text-purple-400">{pendingVerify}</p>
          </div>
        </div>

        {/* Agency stats */}
        <div className="p-3 border-b border-gray-800">
          <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">Qurum yükü</p>
          {agencyStats.map(ag => (
            <div key={ag.id} className="flex justify-between items-center mb-1">
              <span className="text-xs text-gray-400">{ag.emoji} {ag.label}</span>
              <span className="text-xs font-mono text-gray-200 bg-gray-800 rounded px-1.5">{ag.count}</span>
            </div>
          ))}
        </div>

        {/* Filter */}
        <div className="px-3 py-2 border-b border-gray-800 flex gap-1 flex-wrap">
          {['ALL','ASSIGNED','ICRADA','PENDING_VERIFICATION','UNVERIFIED'].map(s => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`text-[10px] px-2 py-1 rounded transition-colors
                ${filter === s ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}
            >
              {s === 'ALL' ? 'Hamısı' : s}
            </button>
          ))}
        </div>

        {/* Issue list */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {displayed.map(issue => {
            const isOverdue = issue.sla_deadline && new Date(issue.sla_deadline) < new Date();
            const isSelected = issue.id === selectedId;
            return (
              <div
                key={issue.id}
                onClick={() => {
                  setSelectedId(issue.id);
                  markers.current.get(issue.id)?.togglePopup();
                  map.current?.flyTo({ center: [issue.lng, issue.lat], zoom: 15 });
                }}
                className={`p-2.5 rounded cursor-pointer border-l-4 text-sm transition-colors
                  ${isSelected ? 'bg-gray-700' : 'bg-gray-900 hover:bg-gray-800'}
                  ${isOverdue ? 'border-red-500' : 'border-gray-700'}`}
              >
                <div className="flex justify-between items-start">
                  <span className="font-medium text-gray-200 text-xs truncate max-w-[140px]">
                    {issue.category ?? 'Kateqoriyasız'}
                  </span>
                  <span className={`text-[10px] font-mono ${isOverdue ? 'text-red-400' : 'text-yellow-400'}`}>
                    {issue.sla_deadline ? bakuTime(issue.sla_deadline) : '—'}
                  </span>
                </div>
                <div className="flex justify-between mt-1">
                  <span className="text-[10px] text-gray-500">{(issue.agencies as any)?.name ?? '—'}</span>
                  {issue.escalation !== 'NONE' && (
                    <span className="text-[10px] text-red-400">↑ {issue.escalation}</span>
                  )}
                </div>
              </div>
            );
          })}
          {displayed.length === 0 && (
            <p className="text-center text-gray-600 text-xs py-8">Aktiv tapşırıq yoxdur</p>
          )}
        </div>
      </div>

      {/* ── MAP ── */}
      <div className="flex-1 relative">
        <div ref={mapContainer} className="absolute inset-0" />

        {/* Map legend */}
        <div className="absolute top-3 left-3 bg-gray-900/90 backdrop-blur rounded-lg p-3 text-xs space-y-1.5 z-10">
          {Object.entries(STATUS_COLOR).map(([status, color]) => (
            <div key={status} className="flex items-center gap-2">
              <div style={{ background: color }} className="w-3 h-3 rounded-full" />
              <span className="text-gray-300">{status}</span>
            </div>
          ))}
        </div>

        {/* Selected issue detail panel */}
        {selected && (
          <div className="absolute bottom-4 left-4 right-4 max-w-sm bg-gray-900/95 backdrop-blur rounded-xl p-4 text-sm z-10 border border-gray-700">
            <div className="flex justify-between items-start mb-2">
              <span className="font-bold text-white">{selected.category ?? '—'}</span>
              <button onClick={() => setSelectedId(null)} className="text-gray-500 hover:text-white text-lg leading-none">×</button>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-gray-400">
              <span>Qurum</span><span className="text-gray-200">{(selected.agencies as any)?.name ?? '—'}</span>
              <span>Status</span><span className="text-gray-200">{selected.status}</span>
              <span>Ağırlıq</span><span className="text-gray-200">{selected.severity ?? '—'}</span>
              <span>SLA bitmə</span>
              <span className={selected.sla_deadline && new Date(selected.sla_deadline) < new Date()
                ? 'text-red-400 font-bold' : 'text-gray-200'}>
                {selected.sla_deadline ? bakuTime(selected.sla_deadline) : '—'}
              </span>
              <span>Eskalasiya</span>
              <span className={selected.escalation !== 'NONE' ? 'text-red-400' : 'text-gray-200'}>
                {selected.escalation}
              </span>
            </div>
            <div className="mt-3 flex gap-2">
              <a
                href={`/portal/issues/${selected.id}`}
                target="_blank"
                className="text-xs bg-blue-700 hover:bg-blue-600 text-white rounded px-3 py-1.5"
              >
                Porta bax
              </a>
              <a
                href={`/inspector/issue/${selected.id}`}
                target="_blank"
                className="text-xs bg-gray-700 hover:bg-gray-600 text-white rounded px-3 py-1.5"
              >
                İnspektora göndər
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
