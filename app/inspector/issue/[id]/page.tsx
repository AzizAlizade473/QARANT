'use client';

import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { getDistanceMeters } from '@/lib/utils';
import { AGENCIES, SLA_HOURS, VERIFY_RADIUS_M } from '@/lib/constants';

type AiResult = {
  category: string;
  agency:   string;
  severity: string;
  summary:  string;
};

type IssueRow = {
  id:       string;
  lat:      number;
  lng:      number;
  status:   string;
  category: string | null;
  description: string | null;
};

export default function InspectorIssuePage({ params }: { params: { id: string } }) {
  const [issue, setIssue]               = useState<IssueRow | null>(null);
  const [loading, setLoading]           = useState(true);
  const [recording, setRecording]       = useState(false);
  const [transcription, setTranscription] = useState('');
  const [aiResult, setAiResult]         = useState<AiResult | null>(null);
  const [selectedAgency, setSelectedAgency] = useState<string>('');
  const [submitting, setSubmitting]     = useState(false);
  const [mode, setMode]                 = useState<'report' | 'verify'>('report');
  const [verifyPhoto, setVerifyPhoto]   = useState<string>('');
  const [geoError, setGeoError]         = useState('');

  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Determine mode from issue status
  useEffect(() => {
    async function load() {
      const { data } = await supabase
        .from('issues')
        .select('id, lat, lng, status, category, description')
        .eq('id', params.id)
        .single();

      if (data) {
        setIssue(data);
        if (data.status === 'PENDING_VERIFICATION') setMode('verify');
      }
      setLoading(false);
    }
    load();
  }, [params.id]);

  // --- Voice recording ---
  async function startRecording() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mr = new MediaRecorder(stream);
    chunksRef.current = [];
    mr.ondataavailable = e => chunksRef.current.push(e.data);
    mr.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
      await transcribeBlob(blob);
    };
    mediaRef.current = mr;
    mr.start();
    setRecording(true);
  }

  function stopRecording() {
    mediaRef.current?.stop();
    setRecording(false);
  }

  // Send blob to Whisper (or mock if not available)
  async function transcribeBlob(blob: Blob) {
    try {
      // If you have an OpenAI key for Whisper, upload here.
      // For the hackathon demo, fall back to manual text input.
      // Real Whisper call:
      // const form = new FormData();
      // form.append('file', blob, 'audio.webm');
      // form.append('model', 'whisper-1');
      // const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      //   method: 'POST', headers: { Authorization: `Bearer ${OPENAI_KEY}` }, body: form
      // });
      // const { text } = await res.json();
      // setTranscription(text);

      // Demo fallback: prompt inspector to type
      const text = prompt('Whisper mock: səsli qeydinizin mətni nədir?');
      if (text) {
        setTranscription(text);
        await classify(text);
      }
    } catch (e) {
      console.error('Transcription error', e);
    }
  }

  async function classify(text: string) {
    const res = await fetch('/api/nlp-classify', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ transcription: text }),
    });
    if (!res.ok) return;
    const data: AiResult = await res.json();
    setAiResult(data);
    // Pre-highlight AI suggestion but do NOT pre-select it (force inspector to tap)
    setSelectedAgency('');
  }

  async function submitReport() {
    if (!selectedAgency) {
      alert('Zəhmət olmasa məsul qurumu seçin.');
      return;
    }
    if (!issue) return;
    setSubmitting(true);

    navigator.geolocation.getCurrentPosition(
      async pos => {
        const { latitude, longitude } = pos.coords;
        const dist = getDistanceMeters(latitude, longitude, issue.lat, issue.lng);
        if (dist > 200) { // inspectors get 200m radius (they're at the scene)
          setGeoError(`Siz hadisə yerindən ${Math.round(dist)}m uzaqdasınız. Yaxınlaşın.`);
          setSubmitting(false);
          return;
        }

        const slaHours = SLA_HOURS[aiResult?.severity ?? 'medium'];
        const slaDeadline = new Date(Date.now() + slaHours * 3_600_000).toISOString();

        // Create agency token for secure portal access
        const { data: tokenRow } = await supabase
          .from('agency_tokens')
          .insert({ issue_id: issue.id, agency_id: selectedAgency })
          .select()
          .single();

        const portalLink = `${window.location.origin}/portal/issues/${issue.id}?token=${tokenRow?.token}`;

        const { error } = await supabase
          .from('issues')
          .update({
            status:      'ASSIGNED',
            agency_id:   selectedAgency,
            category:    aiResult?.category ?? 'unclassified',
            description: aiResult?.summary ?? transcription,
            severity:    aiResult?.severity ?? 'medium',
            sla_deadline: slaDeadline,
          })
          .eq('id', issue.id);

        if (error) {
          alert('Xəta baş verdi. Yenidən cəhd edin.');
          setSubmitting(false);
          return;
        }

        // Send Telegram to agency coordinator
        await fetch('/api/cron/sla-check'); // just trigger a refresh; 
        // In production, a dedicated /api/issues/notify endpoint would fire here

        alert(`✅ Tapşırıq ${AGENCIES.find(a => a.id === selectedAgency)?.label}-ə göndərildi.\nPortal: ${portalLink}`);
        setSubmitting(false);
      },
      err => {
        setGeoError('Konum alına bilmədi: ' + err.message);
        setSubmitting(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  }

  async function submitVerification() {
    if (!verifyPhoto) { alert('Foto URL əlavə edin.'); return; }
    if (!issue) return;
    setSubmitting(true);

    navigator.geolocation.getCurrentPosition(
      async pos => {
        const { latitude, longitude } = pos.coords;
        const dist = getDistanceMeters(latitude, longitude, issue.lat, issue.lng);
        if (dist > VERIFY_RADIUS_M) {
          setGeoError(`Doğrulama üçün hadisə yerindən ${VERIFY_RADIUS_M}m daxilində olmaq lazımdır. Hazırda ${Math.round(dist)}m uzaqdasınız.`);
          setSubmitting(false);
          return;
        }

        const res = await fetch(`/api/issues/${issue.id}/verify`, {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({
            inspector_id: 'inspector_demo', // replace with auth session user id
            lat:      latitude,
            lng:      longitude,
            photo_url: verifyPhoto,
          }),
        });

        const result = await res.json();
        if (res.ok) {
          alert('✅ Hadisə sahəvi yoxlanma ilə bağlandı.');
        } else {
          alert('Xəta: ' + result.error);
        }
        setSubmitting(false);
      },
      err => {
        setGeoError('Konum alına bilmədi: ' + err.message);
        setSubmitting(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  }

  if (loading) {
    return <div className="p-8 text-center text-gray-500">Yüklənir...</div>;
  }
  if (!issue) {
    return <div className="p-8 text-center text-red-500">Tapşırıq tapılmadı.</div>;
  }

  // ---- VERIFY MODE ----
  if (mode === 'verify') {
    return (
      <div className="p-4 max-w-md mx-auto space-y-4">
        <h2 className="text-xl font-bold">Sahəvi Doğrulama</h2>
        <p className="text-sm text-gray-500">
          Qurum həll etdiyini bildirdi. Siz hadisə yerində fotoşəkil çəkərək təsdiqləyin.
        </p>
        <div className="bg-yellow-50 border border-yellow-200 rounded p-3 text-sm text-yellow-800">
          📍 Foto çəkmək üçün hadisə yerindən {VERIFY_RADIUS_M}m daxilində olmaq lazımdır.
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Doğrulama foto URL-i</label>
          <input
            type="text"
            className="w-full border rounded p-2 text-sm"
            placeholder="https://... (foto linki)"
            value={verifyPhoto}
            onChange={e => setVerifyPhoto(e.target.value)}
          />
          <p className="text-xs text-gray-400 mt-1">
            Həqiqi tətbiqdə kamera birbaşa açılacaq. Demo üçün URL daxil edin.
          </p>
        </div>
        {geoError && <p className="text-red-500 text-sm">{geoError}</p>}
        <button
          onClick={submitVerification}
          disabled={submitting}
          className="w-full bg-green-600 text-white py-3 rounded-lg font-medium disabled:opacity-50"
        >
          {submitting ? 'Yoxlanılır...' : '✅ Doğrulamanı Göndər'}
        </button>
      </div>
    );
  }

  // ---- REPORT MODE ----
  return (
    <div className="p-4 max-w-md mx-auto space-y-5">
      <div>
        <h2 className="text-xl font-bold">Sahə Hadisə Qeydiyyatı</h2>
        <p className="text-xs text-gray-400 font-mono mt-1">ID: {issue.id.slice(0, 8).toUpperCase()}</p>
      </div>

      {/* Voice recording */}
      <div>
        <button
          onClick={recording ? stopRecording : startRecording}
          className={`w-full py-3 rounded-lg flex items-center justify-center gap-2 font-medium transition-colors
            ${recording
              ? 'bg-red-100 text-red-700 animate-pulse'
              : 'bg-blue-100 text-blue-700'}`}
        >
          {recording ? '⏹ Dayandır' : '🎤 Səsli qeyd başlat'}
        </button>
        {transcription && (
          <p className="mt-2 text-sm text-gray-600 bg-gray-50 p-3 rounded border">
            <span className="font-medium text-gray-800">Transkripsiia: </span>{transcription}
          </p>
        )}
      </div>

      {/* Manual text fallback */}
      {!transcription && (
        <div>
          <label className="block text-sm font-medium mb-1">
            Və ya əl ilə yazın
          </label>
          <textarea
            rows={3}
            className="w-full border rounded p-2 text-sm"
            placeholder="Problemi qısaca təsvir edin..."
            onChange={e => setTranscription(e.target.value)}
          />
          <button
            onClick={() => classify(transcription)}
            className="mt-2 text-sm text-blue-600 underline"
          >
            AI ilə təhlil et
          </button>
        </div>
      )}

      {/* AI result + forced selection */}
      {aiResult && (
        <div className="bg-gray-50 border rounded-lg p-4 space-y-4">
          <div className="text-sm space-y-1">
            <p><span className="text-gray-500">AI xülasəsi: </span>{aiResult.summary}</p>
            <p><span className="text-gray-500">Kateqoriya: </span><strong>{aiResult.category}</strong></p>
            <p><span className="text-gray-500">Ağırlıq: </span>
              <span className={
                aiResult.severity === 'high'   ? 'text-red-600 font-bold' :
                aiResult.severity === 'medium' ? 'text-orange-500 font-bold' :
                'text-green-600 font-bold'
              }>
                {aiResult.severity === 'high' ? 'Yüksək (SLA: 4 saat)' :
                 aiResult.severity === 'medium' ? 'Orta (SLA: 24 saat)' :
                 'Aşağı (SLA: 72 saat)'}
              </span>
            </p>
          </div>

          {/* Gas warning */}
          {aiResult.agency === 'azergaz' && (
            <div className="bg-red-50 text-red-700 p-3 rounded text-sm font-medium border border-red-200">
              ⚠️ DİQQƏT: Qaz sızması ehtimalı var. Alov mənbələrindən uzaq durun. Ərazini boşaldın.
            </div>
          )}

          <div>
            <p className="text-sm font-semibold mb-2">
              Məsul qurumu <span className="text-red-500">seçin</span> (AI tövsiyəsi avtomatik seçilmir):
            </p>
            <div className="grid grid-cols-2 gap-2">
              {AGENCIES.map(ag => {
                const isAiPick = ag.id === aiResult.agency;
                const isSelected = selectedAgency === ag.id;
                return (
                  <button
                    key={ag.id}
                    onClick={() => setSelectedAgency(ag.id)}
                    className={`py-2 px-3 border rounded-md text-sm text-left transition-all
                      ${isSelected ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-gray-300'}
                      ${isAiPick && !isSelected ? 'ring-2 ring-blue-300' : ''}`}
                  >
                    <span>{ag.emoji} {ag.label}</span>
                    {isAiPick && (
                      <span className={`block text-[10px] mt-0.5 ${isSelected ? 'text-blue-200' : 'text-blue-500'}`}>
                        AI tövsiyəsi
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {geoError && <p className="text-red-500 text-sm">{geoError}</p>}

          <button
            onClick={submitReport}
            disabled={submitting || !selectedAgency}
            className="w-full bg-green-600 text-white py-3 rounded-lg font-medium disabled:opacity-50"
          >
            {submitting ? 'Göndərilir...' : '📤 Tapşırıq yarat və SLA başlat'}
          </button>
        </div>
      )}
    </div>
  );
}
