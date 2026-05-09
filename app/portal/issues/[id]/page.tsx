'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { bakuTime } from '@/lib/utils';

type IssueDetail = {
  id: string;
  category: string;
  description: string;
  status: string;
  severity: string;
  sla_deadline: string | null;
  photo_url: string | null;
  lat: number;
  lng: number;
  created_at: string;
  agencies: { name: string } | null;
};

export default function AgencyPortalPage({ params }: { params: { id: string } }) {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';

  const [issue, setIssue]         = useState<IssueDetail | null>(null);
  const [loading, setLoading]     = useState(true);
  const [photoUrl, setPhotoUrl]   = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone]           = useState(false);
  const [error, setError]         = useState('');

  useEffect(() => {
    async function load() {
      const { data } = await supabase
        .from('issues')
        .select('id, category, description, status, severity, sla_deadline, photo_url, lat, lng, created_at, agencies(name)')
        .eq('id', params.id)
        .single();
      setIssue(data as unknown as IssueDetail);
      setLoading(false);
    }
    load();
  }, [params.id]);

  async function markResolved() {
    if (!token) { setError('Token tapılmadı. Telegram linklə daxil olun.'); return; }
    setSubmitting(true);
    setError('');

    const res = await fetch(`/api/issues/${params.id}/resolve`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ token, photo_url: photoUrl || null }),
    });

    const result = await res.json();
    if (res.ok) {
      setDone(true);
    } else {
      setError(result.error ?? 'Xəta baş verdi.');
    }
    setSubmitting(false);
  }

  if (loading) {
    return <div className="p-8 text-center text-gray-500">Yüklənir...</div>;
  }

  if (!issue) {
    return <div className="p-8 text-center text-red-500">Tapşırıq tapılmadı.</div>;
  }

  if (done || issue.status === 'PENDING_VERIFICATION' || issue.status === 'CLOSED') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-xl shadow p-8 max-w-sm w-full text-center space-y-4">
          <div className="text-5xl">
            {issue.status === 'CLOSED' ? '✅' : '🔄'}
          </div>
          <h2 className="text-xl font-bold text-gray-800">
            {issue.status === 'CLOSED'
              ? 'Hadisə bağlandı'
              : 'Həll bildirişi qəbul edildi'}
          </h2>
          <p className="text-gray-500 text-sm">
            {issue.status === 'CLOSED'
              ? 'Sahə inspektoru tərəfindən doğrulandı.'
              : 'İnspektorumuz növbəti sahə turunda yeri yoxlayacaq.'}
          </p>
          <p className="text-gray-400 text-xs font-mono">ID: {issue.id.slice(0, 8).toUpperCase()}</p>
        </div>
      </div>
    );
  }

  const isOverdue = issue.sla_deadline && new Date(issue.sla_deadline) < new Date();

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-lg mx-auto space-y-4">

        {/* Header */}
        <div className="bg-white rounded-xl shadow-sm p-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wider">QARANT — Qurum Portalı</p>
              <h1 className="text-lg font-bold text-gray-900 mt-1">
                {issue.agencies?.name ?? 'Qurum'}
              </h1>
            </div>
            <span className={`text-xs font-semibold px-2 py-1 rounded-full
              ${issue.severity === 'high'   ? 'bg-red-100 text-red-700' :
                issue.severity === 'medium' ? 'bg-orange-100 text-orange-700' :
                'bg-green-100 text-green-700'}`}>
              {issue.severity === 'high' ? 'Yüksək' :
               issue.severity === 'medium' ? 'Orta' : 'Aşağı'}
            </span>
          </div>
        </div>

        {/* Issue details */}
        <div className="bg-white rounded-xl shadow-sm p-5 space-y-3">
          <h2 className="font-semibold text-gray-800">Tapşırıq məlumatları</h2>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-gray-400 text-xs">Kateqoriya</p>
              <p className="font-medium">{issue.category}</p>
            </div>
            <div>
              <p className="text-gray-400 text-xs">Status</p>
              <p className="font-medium">{issue.status}</p>
            </div>
            <div>
              <p className="text-gray-400 text-xs">Yaradılıb</p>
              <p className="font-medium">{bakuTime(issue.created_at)}</p>
            </div>
            <div>
              <p className="text-gray-400 text-xs">SLA son tarix</p>
              <p className={`font-medium ${isOverdue ? 'text-red-600' : ''}`}>
                {issue.sla_deadline ? bakuTime(issue.sla_deadline) : '—'}
                {isOverdue && ' ⚠️ keçib'}
              </p>
            </div>
          </div>

          {issue.description && (
            <div>
              <p className="text-gray-400 text-xs mb-1">Təsvir</p>
              <p className="text-sm text-gray-700 bg-gray-50 rounded p-3">{issue.description}</p>
            </div>
          )}

          {issue.photo_url && (
            <div>
              <p className="text-gray-400 text-xs mb-1">İnspektorun fotoşəkli</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={issue.photo_url}
                alt="Issue photo"
                className="w-full rounded-lg object-cover max-h-48"
                onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            </div>
          )}

          <div>
            <p className="text-gray-400 text-xs mb-1">GPS koordinatları</p>
            <a
              href={`https://www.google.com/maps?q=${issue.lat},${issue.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 text-sm underline"
            >
              {issue.lat.toFixed(5)}, {issue.lng.toFixed(5)} → Xəritədə aç
            </a>
          </div>
        </div>

        {/* Resolution form */}
        <div className="bg-white rounded-xl shadow-sm p-5 space-y-4">
          <h2 className="font-semibold text-gray-800">Həll bildirişi</h2>
          <p className="text-sm text-gray-500">
            Problemi həll etdikdən sonra aşağıdakı düyməni basın.
            İnspektorumuz növbəti turda sahəni yoxlayacaq.
          </p>

          <div>
            <label className="block text-xs text-gray-500 mb-1">Həll foto URL-i (isteğe bağlı)</label>
            <input
              type="text"
              className="w-full border rounded-lg p-2.5 text-sm"
              placeholder="https://... (öz fotoşəkilinizi əlavə edə bilərsiniz)"
              value={photoUrl}
              onChange={e => setPhotoUrl(e.target.value)}
            />
          </div>

          {error && (
            <p className="text-red-500 text-sm bg-red-50 rounded p-2">{error}</p>
          )}

          {!token && (
            <p className="text-yellow-600 text-sm bg-yellow-50 rounded p-2">
              ⚠️ Token tapılmadı. Bu səhifəyə Telegram linki vasitəsilə daxil olun.
            </p>
          )}

          <button
            onClick={markResolved}
            disabled={submitting || !token}
            className="w-full bg-green-600 hover:bg-green-700 text-white py-3 rounded-lg font-medium disabled:opacity-50 transition-colors"
          >
            {submitting ? 'Göndərilir...' : '✅ Problemi həll edildi kimi işarələ'}
          </button>

          <p className="text-xs text-gray-400 text-center">
            Bu düymə yalnız bir dəfə işləyir. Token 72 saat etibarlıdır.
          </p>
        </div>

      </div>
    </div>
  );
}
