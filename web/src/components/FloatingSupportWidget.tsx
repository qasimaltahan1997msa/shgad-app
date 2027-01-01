'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { doc, setDoc, Timestamp } from 'firebase/firestore';
import { useFirebaseAuth } from './FirebaseProvider';
import { db, handleFirestoreError, OperationType } from '@/lib/firebase';

const QUICK_TOPICS = [
  'تفعيل اشتراك سوبركي (5408867991)',
  'استفسار حول أسعار الصرف والعملات',
  'مشكلة تقنية أو اقتراح ميزة',
];

export function FloatingSupportWidget() {
  const pathname = usePathname() || '/';
  const { user, signInWithGoogle } = useFirebaseAuth();
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState(QUICK_TOPICS[0]);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [ticketNo, setTicketNo] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Hide inside Owner Admin Center so it never overlaps admin tables
  if (pathname.startsWith('/admin')) return null;

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    let current = user;
    if (!current) {
      current = await signInWithGoogle();
      if (!current) return;
    }
    if (!current.email) {
      setErr('يرجى تسجيل الدخول بحساب Google موثّق.');
      return;
    }

    const trimmedMsg = message.trim();
    if (trimmedMsg.length < 5) {
      setErr('اكتب تفاصيل رسالتك (5 أحرف على الأقل).');
      return;
    }

    setSending(true);
    const ticketNumber = `TKT-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    const ticketId = `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = Timestamp.now();

    try {
      await setDoc(doc(db, 'support_tickets', ticketId), {
        ticketNumber,
        ownerId: current.uid,
        email: current.email.slice(0, 320),
        subject: subject.trim().slice(0, 200),
        message: trimmedMsg.slice(0, 3000),
        status: 'open',
        adminReply: '',
        createdAt: now,
        updatedAt: now,
      });
      setTicketNo(ticketNumber);
      setMessage('');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, `support_tickets/${ticketId}`);
      } catch (wrapped: unknown) {
        setErr(wrapped instanceof Error ? wrapped.message : 'تعذّر إرسال الرسالة.');
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 22,
        left: 22,
        zIndex: 60,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 10,
      }}
    >
      {open && (
        <div
          className="card"
          style={{
            width: 'min(360px, calc(100vw - 32px))',
            borderColor: 'var(--petrol)',
            borderWidth: 2,
            boxShadow: '0 18px 46px rgba(16, 38, 59, 0.24)',
            padding: 18,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="live-dot" />
              <strong style={{ fontSize: 16 }}>دعم تطبيق شكد المباشر</strong>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="إغلاق نافذة الدعم"
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--muted)',
                fontSize: 20,
                cursor: 'pointer',
                lineHeight: 1,
              }}
            >
              ×
            </button>
          </div>

          <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
            تصل رسالتك مباشرة للوحة المالك بدون أي وصول لأرصدتك الشخصية.
          </p>

          {ticketNo && (
            <div className="alert alert-info" style={{ fontSize: 13 }}>
              تم استلام تذكرتك برقم <strong>{ticketNo}</strong> ✓
            </div>
          )}
          {err && (
            <div className="alert alert-error" style={{ fontSize: 13 }}>
              {err}
            </div>
          )}

          <form onSubmit={handleSend} style={{ display: 'grid', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12.5, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                نوع المساعدة
              </label>
              <select
                className="select"
                style={{ minHeight: 40, fontSize: 13.5 }}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              >
                {QUICK_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12.5, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                رسالتك
              </label>
              <textarea
                className="textarea"
                style={{ minHeight: 74, fontSize: 13.5 }}
                placeholder="اكتب استفسارك أو رقم طلب سوبركي هنا..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={1000}
                required
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              style={{ width: '100%' }}
              disabled={sending}
            >
              {sending
                ? 'جارٍ الإرسال...'
                : user
                ? 'إرسال تذكرة دعم سريعة'
                : 'دخول بـ Google وإرسال التذكرة'}
            </button>
          </form>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: 12,
              paddingTop: 10,
              borderTop: '1px solid var(--border)',
              fontSize: 12.5,
            }}
          >
            <Link
              href="/api/downloads/Shgad-Complete-Guide-AR.pdf"
              style={{ color: 'var(--petrol)', fontWeight: 700 }}
            >
              📄 دليل الاستخدام PDF
            </Link>
            <Link
              href="/support"
              onClick={() => setOpen(false)}
              style={{ color: 'var(--muted)', fontWeight: 700 }}
            >
              صفحة الدعم الكاملة ←
            </Link>
          </div>
        </div>
      )}

      <button
        id="floating-support-btn"
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 9,
          padding: '12px 18px',
          borderRadius: 999,
          border: 'none',
          background: 'linear-gradient(135deg, var(--petrol) 0%, var(--navy) 100%)',
          color: '#fff',
          fontWeight: 800,
          fontSize: 14.5,
          cursor: 'pointer',
          boxShadow: '0 10px 28px rgba(8, 117, 101, 0.35)',
        }}
      >
        <span style={{ fontSize: 18 }}>💬</span>
        <span>{open ? 'إغلاق الدعم' : 'دعم شكد'}</span>
      </button>
    </div>
  );
}
