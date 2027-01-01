'use client';

import { useState } from 'react';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { apiFetch } from '@/lib/api';

export default function SupportPage() {
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [ticketNo, setTicketNo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submitTicket(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<any>('/api/v1/public/support/tickets', {
        method: 'POST',
        tokenKey: 'baqi_user_token',
        body: JSON.stringify({ email, subject, message, category: 'general' }),
      });
      setTicketNo(res.ticket.ticket_number);
      setSubject('');
      setMessage('');
    } catch (e: any) {
      setError(e.message);
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="container" style={{ paddingTop: 32, maxWidth: 680 }}>
        <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 12 }}>الدعم الفني</h1>
        <p style={{ color: 'var(--muted)', marginBottom: 20 }}>
          أرسل استفسارك وسيتابع فريق الدعم التذكرة من لوحة الإدارة دون أي وصول إلى أرصدتك أو حركاتك الشخصية.
        </p>
        {ticketNo && (
          <div className="alert alert-info">
            تم تسجيل تذكرة الدعم بنجاح برقم: <strong>{ticketNo}</strong>
          </div>
        )}
        {error && <div className="alert alert-error">{error}</div>}
        <form onSubmit={submitTicket} className="card">
          <div className="field">
            <label>البريد الإلكتروني</label>
            <input type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="field">
            <label>الموضوع</label>
            <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} required />
          </div>
          <div className="field">
            <label>تفاصيل المشكلة أو الاستفسار</label>
            <textarea className="textarea" value={message} onChange={(e) => setMessage(e.target.value)} required />
          </div>
          <button type="submit" className="btn btn-primary">إرسال التذكرة</button>
        </form>
      </main>
      <SiteFooter />
    </>
  );
}
