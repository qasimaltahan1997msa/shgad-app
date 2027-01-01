'use client';

import { useState } from 'react';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { apiFetch } from '@/lib/api';

export default function DeleteAccountPage() {
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [ack, setAck] = useState(false);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      const res = await apiFetch<any>('/api/v1/auth/deletion-request', {
        method: 'POST',
        body: JSON.stringify({
          email,
          reason,
          requestedVia: 'web_public',
          retentionAcknowledged: true,
        }),
      });
      setRequestId(res.requestId);
      setMsg(res.message);
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function confirmCode(e: React.FormEvent) {
    e.preventDefault();
    if (!requestId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/auth/deletion-request/${requestId}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setMsg('تم تأكيد هويتك بنجاح وإدراج طلب الحذف للتنفيذ النهائي.');
    } catch (e: any) {
      setErr(e.message);
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="container" style={{ paddingTop: 32, maxWidth: 720 }}>
        <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 12 }}>طلب حذف الحساب والبيانات (شكد)</h1>
        <div className="card" style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>ماذا يحدث عند حذف حسابك؟</h2>
          <ul style={{ paddingRight: 20, display: 'grid', gap: 6, fontSize: 14.5 }}>
            <li><strong>البيانات المحذوفة:</strong> يتم حذف ملفك الشخصي وجميع المحافظ والحركات والميزانيات والأهداف والديون السحابية وأجهزتك وجلساتك فور إتمام التنفيذ.</li>
            <li><strong>الاشتراكات النشطة:</strong> حذف الحساب لا يلغي تلقائياً أي اشتراك مُفوّتر خارجياً عبر المتجر (إن وُجد)؛ ويجب إلغاء التجديد إن كان مفعّلاً من قناته.</li>
            <li><strong>السجلات المحفوظة قانونياً:</strong> تُحتفظ بسجلات الفواتير والمدفوعات والاستردادات وسجل التدقيق المحاسبي بدون بياناتك الشخصية المالية للأغراض الضريبية والمحاسبية.</li>
            <li><strong>النسخ الاحتياطية:</strong> تُمسح النسخ الاحتياطية المشفّرة تلقائياً ضمن دورة التدوير (بحد أقصى 30 يوماً).</li>
          </ul>
        </div>

        {msg && <div className="alert alert-info">{msg}</div>}
        {err && <div className="alert alert-error">{err}</div>}

        {!requestId ? (
          <form onSubmit={submitRequest} className="card">
            <div className="field">
              <label>البريد الإلكتروني المرتبط بالحساب</label>
              <input type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="field">
              <label>سبب الحذف (اختياري)</label>
              <textarea className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16, fontWeight: 600 }}>
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} required />
              اطلعت على أثر الحذف على الاشتراك والنسخ الاحتياطية والسجلات المحاسبية.
            </label>
            <button type="submit" className="btn btn-danger" disabled={!ack}>إرسال رمز التحقق وتأكيد الطلب</button>
          </form>
        ) : (
          <form onSubmit={confirmCode} className="card">
            <div className="field">
              <label>أدخل رمز التحقق المكوّن من 6 أرقام المرسل لبريدك</label>
              <input className="input" value={code} onChange={(e) => setCode(e.target.value)} required />
            </div>
            <button type="submit" className="btn btn-danger">تأكيد الحذف النهائي</button>
          </form>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
