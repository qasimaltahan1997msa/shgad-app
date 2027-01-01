'use client';

import { useState } from 'react';
import { doc, setDoc, Timestamp } from 'firebase/firestore';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { GoogleSignInCard, useFirebaseAuth } from '@/components/FirebaseProvider';
import { db, handleFirestoreError, OperationType } from '@/lib/firebase';

export default function DeleteAccountPage() {
  const { user, loading } = useFirebaseAuth();
  const [reason, setReason] = useState('');
  const [ack, setAck] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !user.email) return;
    setErr(null);
    setMsg(null);
    setSubmitting(true);

    const requestId = `del_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = Timestamp.now();

    try {
      await setDoc(doc(db, 'deletion_requests', requestId), {
        ownerId: user.uid,
        email: user.email.slice(0, 320),
        reason: reason.trim().slice(0, 1000),
        retentionAcknowledged: true,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      });
      setMsg(
        `تم تسجيل طلب حذف حسابك (${user.email}) برقم مرجعي ${requestId}، وسيُنفّذ الحذف الكامل خلال 7 أيام عمل.`
      );
      setReason('');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, `deletion_requests/${requestId}`);
      } catch (wrapped: unknown) {
        setErr(wrapped instanceof Error ? wrapped.message : 'تعذّر تسجيل الطلب.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="container" style={{ paddingTop: 32, maxWidth: 720 }}>
        <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 12 }}>
          طلب حذف الحساب والبيانات (شكد)
        </h1>
        <div className="card" style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>
            ماذا يحدث عند حذف حسابك؟
          </h2>
          <ul style={{ paddingRight: 20, display: 'grid', gap: 6, fontSize: 14.5 }}>
            <li>
              <strong>البيانات المحذوفة:</strong> يتم حذف ملفك الشخصي وجميع بيانات الحساب المرتبطة به نهائياً فور التنفيذ.
            </li>
            <li>
              <strong>البيانات المحلية على هاتفك:</strong> يمكنك حذف بيانات التطبيق محلياً في أي وقت من إعدادات الهاتف أو إلغاء التثبيت.
            </li>
            <li>
              <strong>السجلات المحاسبية:</strong> تُحتفظ بسجلات الفواتير والمدفوعات للأغراض المحاسبية فقط بدون بياناتك الشخصية المالية.
            </li>
          </ul>
        </div>

        {msg && <div className="alert alert-info">{msg}</div>}
        {err && <div className="alert alert-error">{err}</div>}

        {loading ? (
          <div className="card">جارٍ التحقق...</div>
        ) : !user ? (
          <GoogleSignInCard
            title="تأكيد الهوية بحساب Google قبل طلب الحذف"
            subtitle="لحماية حسابك من أي طلب حذف غير مصرح به، يجب تأكيد هويتك بحساب Google المرتبط بالحساب."
          />
        ) : (
          <form onSubmit={submitRequest} className="card">
            <div className="field">
              <label>البريد الإلكتروني الموثّق</label>
              <input className="input" value={user.email || ''} disabled />
            </div>
            <div className="field">
              <label>سبب الحذف (اختياري)</label>
              <textarea
                className="textarea"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={1000}
              />
            </div>
            <label
              style={{
                display: 'flex',
                gap: 10,
                alignItems: 'center',
                marginBottom: 16,
                fontWeight: 600,
              }}
            >
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
                required
              />
              اطلعت على أثر الحذف على الاشتراك والسجلات المحاسبية وأؤكد رغبتي بحذف حسابي.
            </label>
            <button type="submit" className="btn btn-danger" disabled={!ack || submitting}>
              {submitting ? 'جارٍ تسجيل الطلب...' : 'تأكيد إرسال طلب حذف الحساب'}
            </button>
          </form>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
