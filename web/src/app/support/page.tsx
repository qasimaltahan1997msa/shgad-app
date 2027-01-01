'use client';

import { useState } from 'react';
import { doc, setDoc, Timestamp } from 'firebase/firestore';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { GoogleSignInCard, useFirebaseAuth } from '@/components/FirebaseProvider';
import { db, handleFirestoreError, OperationType } from '@/lib/firebase';

export default function SupportPage() {
  const { user, loading } = useFirebaseAuth();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [ticketNo, setTicketNo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submitTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !user.email) return;
    setError(null);
    setSubmitting(true);

    const ticketNumber = `TKT-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const ticketId = `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = Timestamp.now();

    try {
      await setDoc(doc(db, 'support_tickets', ticketId), {
        ticketNumber,
        ownerId: user.uid,
        email: user.email.slice(0, 320),
        subject: subject.trim().slice(0, 200),
        message: message.trim().slice(0, 3000),
        status: 'open',
        adminReply: '',
        createdAt: now,
        updatedAt: now,
      });
      setTicketNo(ticketNumber);
      setSubject('');
      setMessage('');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `support_tickets/${ticketId}`);
      } catch (wrapped: unknown) {
        setError(wrapped instanceof Error ? wrapped.message : 'تعذّر إرسال التذكرة.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="container" style={{ paddingTop: 32, maxWidth: 680 }}>
        <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 12 }}>الدعم الفني</h1>
        <p style={{ color: 'var(--muted)', marginBottom: 20 }}>
          أرسل استفسارك وسيتابع المالك التذكرة مباشرة من لوحة الإدارة دون أي وصول إلى أرصدتك أو حركاتك الشخصية.
        </p>

        {ticketNo && (
          <div className="alert alert-info">
            تم تسجيل تذكرة الدعم بنجاح برقم: <strong>{ticketNo}</strong>
          </div>
        )}
        {error && <div className="alert alert-error">{error}</div>}

        {loading ? (
          <div className="card">جارٍ التحقق...</div>
        ) : !user ? (
          <GoogleSignInCard
            title="سجّل الدخول لإرسال تذكرة دعم"
            subtitle="نستخدم تسجيل الدخول بحساب Google لتوثيق هويتك ومنع الرسائل العشوائية."
          />
        ) : (
          <form onSubmit={submitTicket} className="card">
            <div className="field">
              <label>البريد الإلكتروني الموثّق</label>
              <input className="input" value={user.email || ''} disabled />
            </div>
            <div className="field">
              <label>الموضوع</label>
              <input
                className="input"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                minLength={2}
                maxLength={200}
                required
              />
            </div>
            <div className="field">
              <label>تفاصيل المشكلة أو الاستفسار</label>
              <textarea
                className="textarea"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                minLength={5}
                maxLength={3000}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'جارٍ الإرسال...' : 'إرسال التذكرة'}
            </button>
          </form>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
