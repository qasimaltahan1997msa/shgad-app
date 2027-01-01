'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { collection, onSnapshot, query, where, type Timestamp } from 'firebase/firestore';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { GoogleSignInCard, useFirebaseAuth } from '@/components/FirebaseProvider';
import { db, handleFirestoreError, OperationType } from '@/lib/firebase';
import { formatIqd } from '@/lib/shgadDefaults';

interface OrderRow {
  id: string;
  orderNumber: string;
  planNameAr: string;
  finalAmountMinor: number;
  currencyCode: string;
  paymentReference: string;
  status: string;
  createdAt?: Timestamp;
}

const STATUS_LABELS: Record<string, string> = {
  pending_payment: 'بانتظار إرسال رقم العملية',
  awaiting_review: 'بانتظار مطابقة المالك',
  approved: 'مفعّل ومعتمد ✓',
  rejected: 'مرفوض',
  refunded: 'مسترد',
};

export default function AccountPage() {
  const { user, profile, loading, isOwner, signOutUser } = useFirebaseAuth();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setOrders([]);
      return;
    }

    const q = query(collection(db, 'orders'), where('ownerId', '==', user.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: OrderRow[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRow, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setOrders(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'orders');
        } catch (wrapped: unknown) {
          setError(wrapped instanceof Error ? wrapped.message : 'تعذّر تحميل الطلبات.');
        }
      }
    );

    return () => unsub();
  }, [user]);

  return (
    <>
      <SiteHeader />
      <main className="container" style={{ paddingTop: 32 }}>
        <h1 style={{ fontSize: 28, fontWeight: 800, marginBottom: 16 }}>حساب العميل وسجل الطلبات</h1>
        {error && <div className="alert alert-error">{error}</div>}

        {loading ? (
          <div className="card">جارٍ التحقق من الجلسة...</div>
        ) : !user ? (
          <GoogleSignInCard
            title="دخول سريع وآمن بحساب Google"
            subtitle="لا حاجة لكلمة مرور جديدة — سجّل الدخول بضغطة واحدة لمتابعة اشتراكك وطلبات سوبركي."
          />
        ) : (
          <div style={{ display: 'grid', gap: 20 }}>
            <div
              className="card"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 16,
              }}
            >
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 800 }}>
                  {profile?.displayName || user.displayName || user.email}
                </h2>
                <div style={{ color: 'var(--muted)', fontSize: 14 }}>{user.email}</div>
                <div style={{ marginTop: 8, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span
                    id="customer-entitlement-badge"
                    className={`badge ${profile?.activeTier === 'plus' ? 'badge-petrol' : 'badge-navy'}`}
                  >
                    الصلاحية الحالية:{' '}
                    {profile?.activeTier === 'plus' ? 'شكد بلس (Plus)' : 'مجاني (Free)'}
                  </span>
                  {isOwner && <span className="badge badge-petrol">المالك الرئيسي الحصري ★</span>}
                  {profile?.expiresAt && (
                    <span style={{ fontSize: 13.5, color: 'var(--muted)' }}>
                      ينتهي في: {profile.expiresAt.toDate().toLocaleDateString('ar-IQ')}
                    </span>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {isOwner && (
                  <Link href="/admin" className="btn btn-navy btn-sm">
                    دخول لوحة المالك
                  </Link>
                )}
                <Link href="/plans" className="btn btn-primary btn-sm">
                  الخطط والعروض
                </Link>
                <button className="btn btn-outline btn-sm" onClick={signOutUser}>
                  تسجيل الخروج
                </button>
              </div>
            </div>

            <div className="card">
              <h3 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>سجل طلبات الاشتراك</h3>
              {orders.length === 0 ? (
                <p style={{ color: 'var(--muted)' }}>
                  لا توجد طلبات اشتراك سابقة. يمكنك الاشتراك بسهولة عبر سوبركي من صفحة الخطط.
                </p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>رقم الطلب</th>
                        <th>الخطة</th>
                        <th>المبلغ النهائي</th>
                        <th>مرجع سوبركي</th>
                        <th>الحالة</th>
                        <th>التاريخ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((o) => (
                        <tr key={o.id}>
                          <td>
                            <strong>{o.orderNumber}</strong>
                          </td>
                          <td>{o.planNameAr}</td>
                          <td>{formatIqd(o.finalAmountMinor, o.currencyCode)}</td>
                          <td>{o.paymentReference || '-'}</td>
                          <td>
                            <span
                              className={`badge ${o.status === 'approved' ? 'badge-petrol' : 'badge-navy'}`}
                            >
                              {STATUS_LABELS[o.status] || o.status}
                            </span>
                          </td>
                          <td>
                            {o.createdAt ? o.createdAt.toDate().toLocaleDateString('ar-IQ') : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
