'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { apiFetch, formatIqd, getStoredToken } from '@/lib/api';

interface OfferInfo {
  offerId: string;
  code: string;
  nameAr: string;
  badgeAr: string;
  discountAmountMinor: number;
  finalAmountMinor: number;
  bonusDays: number;
  endsAt: string;
  remainingQuota: number | null;
  reservationTtlMinutes: number;
}

interface PlanItem {
  id: string;
  code: string;
  nameAr: string;
  tier: 'free' | 'plus';
  billingPeriod: string;
  durationDays: number;
  features: string[];
  currencyCode: string;
  baseAmountMinor: number;
  finalAmountMinor: number;
  discountAmountMinor: number;
  bonusDays: number;
  renewalMode: string;
  trialDays: number;
  termsAr: string;
  activeOffer: OfferInfo | null;
}

interface CollectionMethod {
  id: string;
  code: string;
  label_ar: string;
  instructions_ar: string;
  account_identifier: string;
  is_simulation: boolean;
}

export default function PlansPage() {
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [methods, setMethods] = useState<CollectionMethod[]>([]);
  const [realConfigured, setRealConfigured] = useState(false);
  const [promoCode, setPromoCode] = useState('');
  const [selectedPlan, setSelectedPlan] = useState<PlanItem | null>(null);
  const [selectedMethodId, setSelectedMethodId] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<any>(null);
  const [paymentRef, setPaymentRef] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggedIn, setLoggedIn] = useState(false);

  async function loadPlans(code?: string) {
    setLoading(true);
    setError(null);
    try {
      const qs = code ? `?promoCode=${encodeURIComponent(code)}` : '';
      const res = await apiFetch<any>(`/api/v1/public/plans${qs}`, {
        tokenKey: 'baqi_user_token',
      });
      setPlans(res.plans || []);
      setMethods(res.collectionMethods || []);
      setRealConfigured(Boolean(res.realCollectionConfigured));
      if (res.collectionMethods?.length > 0 && !selectedMethodId) {
        setSelectedMethodId(res.collectionMethods[0].id);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLoggedIn(Boolean(getStoredToken('baqi_user_token')));
    loadPlans();
  }, []);

  async function handleStartTrial() {
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<any>('/api/v1/public/trial/start', {
        method: 'POST',
        tokenKey: 'baqi_user_token',
      });
      setMessage(res.note || 'تم تفعيل التجربة المجانية لمدة 7 أيام بدون خصم تلقائي.');
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPlan) return;
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<any>('/api/v1/public/orders', {
        method: 'POST',
        tokenKey: 'baqi_user_token',
        body: JSON.stringify({
          planCode: selectedPlan.code,
          collectionMethodId: selectedMethodId,
          promoCode: promoCode.trim() || undefined,
          acceptedTerms: true,
        }),
      });
      setCreatedOrder(res);
      setMessage(`تم إنشاء الطلب رقم ${res.order.order_number} وتثبيت السعر والشروط.`);
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleSubmitPaymentRef(e: React.FormEvent) {
    e.preventDefault();
    if (!createdOrder?.order?.id) return;
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<any>(`/api/v1/public/orders/${createdOrder.order.id}/submit-payment`, {
        method: 'POST',
        tokenKey: 'baqi_user_token',
        body: JSON.stringify({ paymentReference: paymentRef }),
      });
      setCreatedOrder({ ...createdOrder, order: res.order });
      setMessage(res.message);
    } catch (e: any) {
      setError(e.message);
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="container" style={{ paddingTop: 32 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16, marginBottom: 24 }}>
          <div>
            <h1 style={{ fontSize: 30, fontWeight: 800 }}>الخطط والاشتراكات والعروض</h1>
            <p style={{ color: 'var(--muted)' }}>
              اشتراك محدد المدة وتجديد يدوي بالكامل — لا يوجد أي سحب تلقائي. عند انتهاء الاشتراك تبقى بياناتك محفوظة وقابلة للتصدير.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              id="promo-code-input"
              className="input"
              style={{ width: 200 }}
              placeholder="كود خصم (اختياري)"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value)}
            />
            <button className="btn btn-navy" onClick={() => loadPlans(promoCode)}>
              تطبيق
            </button>
          </div>
        </div>

        {realConfigured ? (
          <div className="alert alert-info">
            الدفع عبر <strong>محفظة سوبركي (SuperQi)</strong> مفعّل الآن على الموقع! اختر خطتك أدناه لتحصل على رقم طلب فريد ورقم المحفظة، ثم أرسل رقم مرجع العملية للمطابقة وتفعيل <strong>شكد بلس</strong>.
          </div>
        ) : (
          <div className="alert alert-warn">
            ملاحظة تشغيلية: التحصيل التجاري الحقيقي معطّل حالياً لعدم ضبط وسيلة تحصيل رسمية من المالك، وتتوفر وسيلة <strong>المحاكاة التجريبية المنفصلة</strong> لاختبار دورة الاشتراك محلياً فقط.
          </div>
        )}

        {message && <div className="alert alert-info" id="plans-success-msg">{message}</div>}
        {error && <div className="alert alert-error">{error}</div>}

        {loading ? (
          <div className="card">جارٍ تحميل الخطط والعروض...</div>
        ) : (
          <div className="grid-3">
            {plans.map((p) => (
              <div
                key={p.id}
                className="card"
                style={{
                  borderColor: p.activeOffer ? 'var(--petrol)' : 'var(--border)',
                  borderWidth: p.activeOffer ? 2 : 1,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <h2 style={{ fontSize: 20, fontWeight: 800 }}>{p.nameAr}</h2>
                    {p.activeOffer && (
                      <span className="badge badge-petrol" data-testid="active-offer-badge">
                        {p.activeOffer.badgeAr || p.activeOffer.nameAr}
                      </span>
                    )}
                  </div>

                  <div style={{ margin: '12px 0' }}>
                    {p.discountAmountMinor > 0 ? (
                      <>
                        <div style={{ textDecoration: 'line-through', color: 'var(--muted)', fontSize: 15 }}>
                          {formatIqd(p.baseAmountMinor, p.currencyCode)}
                        </div>
                        <div style={{ fontSize: 30, fontWeight: 800, color: 'var(--petrol)' }}>
                          {formatIqd(p.finalAmountMinor, p.currencyCode)}
                        </div>
                        <div style={{ fontSize: 13.5, color: 'var(--petrol)', fontWeight: 700 }}>
                          توفير فوري: {formatIqd(p.discountAmountMinor, p.currencyCode)}
                          {p.activeOffer?.remainingQuota !== null && p.activeOffer?.remainingQuota !== undefined
                            ? ` • المتبقي ${p.activeOffer.remainingQuota} حصة`
                            : ''}
                        </div>
                      </>
                    ) : (
                      <div style={{ fontSize: 30, fontWeight: 800 }}>
                        {p.baseAmountMinor === 0 ? 'مجاناً' : formatIqd(p.baseAmountMinor, p.currencyCode)}
                      </div>
                    )}
                    {p.durationDays > 0 && (
                      <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                        المدة: {p.durationDays} يوماً {p.bonusDays > 0 ? `+ ${p.bonusDays} يوم هدية` : ''} • تجديد يدوي
                      </div>
                    )}
                  </div>

                  <ul style={{ paddingRight: 18, marginBottom: 16, fontSize: 14, display: 'grid', gap: 6 }}>
                    {(p.features || []).map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  {p.tier === 'free' ? (
                    <div className="badge badge-navy" style={{ width: '100%', justifyContent: 'center', padding: 10 }}>
                      متاحة افتراضياً لكل مستخدمي التطبيق
                    </div>
                  ) : !loggedIn ? (
                    <Link href="/account" className="btn btn-primary" style={{ width: '100%' }}>
                      سجّل الدخول للاشتراك عبر سوبركي
                    </Link>
                  ) : (
                    <div style={{ display: 'grid', gap: 8 }}>
                      <button
                        id={`select-plan-${p.code}`}
                        className="btn btn-primary"
                        style={{ width: '100%' }}
                        onClick={() => {
                          setSelectedPlan(p);
                          setCreatedOrder(null);
                          setAcceptedTerms(false);
                        }}
                      >
                        اشترك الآن — {p.nameAr}
                      </button>
                      {p.trialDays > 0 && (
                        <button className="btn btn-outline btn-sm" onClick={handleStartTrial}>
                          تجربة مجانية {p.trialDays} أيام (مرة واحدة بلا خصم تلقائي)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Order Confirmation & SuperQi Payment Reference Submission */}
        {selectedPlan && (
          <section className="card" style={{ marginTop: 28, borderColor: 'var(--navy)' }} id="checkout-section">
            <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 12 }}>
              تأكيد طلب الاشتراك — {selectedPlan.nameAr}
            </h2>

            {!createdOrder ? (
              <form onSubmit={handleCreateOrder}>
                <div className="grid-2" style={{ marginBottom: 16 }}>
                  <div style={{ background: '#F8FAFC', padding: 14, borderRadius: 12 }}>
                    <div><strong>السعر الأساسي:</strong> {formatIqd(selectedPlan.baseAmountMinor, selectedPlan.currencyCode)}</div>
                    {selectedPlan.discountAmountMinor > 0 && (
                      <div style={{ color: 'var(--petrol)' }}>
                        <strong>الخصم ({selectedPlan.activeOffer?.nameAr}):</strong> -{formatIqd(selectedPlan.discountAmountMinor, selectedPlan.currencyCode)}
                      </div>
                    )}
                    <div style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>
                      السعر النهائي: {formatIqd(selectedPlan.finalAmountMinor, selectedPlan.currencyCode)}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>
                      تاريخ الانتهاء المتوقع بعد التفعيل: {selectedPlan.durationDays + selectedPlan.bonusDays} يوماً من التفعيل أو من نهاية صلاحيتك الحالية أيهما أبعد.
                    </div>
                  </div>
                  <div>
                    <div className="field">
                      <label htmlFor="collection-method">اختر وسيلة الدفع</label>
                      <select
                        id="collection-method"
                        className="select"
                        value={selectedMethodId}
                        onChange={(e) => setSelectedMethodId(e.target.value)}
                      >
                        {methods.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label_ar} {m.is_simulation ? '(محاكاة اختبارية)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    {methods.find((m) => m.id === selectedMethodId && !m.is_simulation) && (
                      <div style={{ background: '#EBF5F3', border: '1px solid #B7E4DC', borderRadius: 10, padding: 10, marginBottom: 8, fontSize: 13.5 }}>
                        <strong>رقم محفظة سوبركي للتحويل:</strong>{' '}
                        <span style={{ fontFamily: 'monospace', fontSize: 16, fontWeight: 800, color: 'var(--navy)' }}>
                          {methods.find((m) => m.id === selectedMethodId)?.account_identifier}
                        </span>
                      </div>
                    )}
                    <p style={{ fontSize: 13, color: 'var(--muted)' }}>{selectedPlan.termsAr}</p>
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, fontWeight: 600 }}>
                  <input
                    id="accept-terms-checkbox"
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    required
                  />
                  أوافق على السعر النهائي وشروط الاشتراك اليدوي أعلاه (يُثبّت السعر والشروط داخل الطلب).
                </label>

                <button id="create-order-btn" type="submit" className="btn btn-primary" disabled={!acceptedTerms || !selectedMethodId}>
                  إنشاء الطلب وإظهار بيانات التحويل
                </button>
              </form>
            ) : (
              <div>
                <div
                  style={{
                    background: 'linear-gradient(135deg, #10263B 0%, #163A57 100%)',
                    color: '#fff',
                    borderRadius: 16,
                    padding: 20,
                    marginBottom: 18,
                  }}
                >
                  <div style={{ fontSize: 13, color: '#9AC2DF', marginBottom: 4 }}>
                    {createdOrder.collectionMethod?.labelAr}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <div style={{ fontSize: 13, color: '#D9F5EF' }}>رقم محفظة سوبركي (للتحويل)</div>
                      <div
                        id="superqi-wallet-display"
                        style={{ fontSize: 28, fontWeight: 800, letterSpacing: 1.5, fontFamily: 'monospace' }}
                      >
                        {createdOrder.collectionMethod?.accountIdentifier}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        navigator.clipboard?.writeText(createdOrder.collectionMethod?.accountIdentifier || '');
                        setMessage('تم نسخ رقم محفظة سوبركي بنجاح.');
                      }}
                    >
                      نسخ رقم المحفظة
                    </button>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 14, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.16)' }}>
                    <div>
                      <div style={{ fontSize: 12, color: '#9AC2DF' }}>المبلغ المطلوب تحويله بالضبط</div>
                      <div style={{ fontSize: 20, fontWeight: 800 }}>
                        {formatIqd(createdOrder.order.final_amount_minor, createdOrder.order.currency_code)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: '#9AC2DF' }}>رقم الطلب الفريد (اكتبه بالملاحظة)</div>
                      <div style={{ fontSize: 18, fontWeight: 800 }} id="created-order-number">
                        {createdOrder.order.order_number}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: '#9AC2DF' }}>حالة الطلب</div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: '#7CF2DE' }}>
                        {createdOrder.order.status === 'pending_payment'
                          ? 'بانتظار التحويل وإرسال المرجع'
                          : createdOrder.order.status === 'awaiting_review'
                          ? 'بانتظار مطابقة المالك'
                          : createdOrder.order.status}
                      </div>
                    </div>
                  </div>
                  <p style={{ fontSize: 13.5, color: '#D7E5F2', marginTop: 12 }}>
                    {createdOrder.collectionMethod?.instructionsAr}
                  </p>
                </div>

                {createdOrder.order.status === 'pending_payment' && (
                  <form onSubmit={handleSubmitPaymentRef} style={{ maxWidth: 540 }}>
                    <div className="field">
                      <label htmlFor="payment-ref-input">
                        أدخل رقم عملية / مرجع التحويل من تطبيق سوبركي (SuperQi)
                      </label>
                      <input
                        id="payment-ref-input"
                        className="input"
                        placeholder="مثال: SQ-2027-88412 أو رقم العملية الظاهر بالإشعار"
                        value={paymentRef}
                        onChange={(e) => setPaymentRef(e.target.value)}
                        required
                      />
                    </div>
                    <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
                      بعد الإرسال، يطابق المالك أو المحاسب المبلغ ورقم المرجع مع كشف حساب سوبركي (`5408867991`) ثم يُفعّل اشتراك شكد بلس فوراً ويظهر في التطبيق عند المزامنة.
                    </p>
                    <button id="submit-payment-ref-btn" type="submit" className="btn btn-primary">
                      إرسال رقم مرجع سوبركي للتفعيل
                    </button>
                  </form>
                )}
              </div>
            )}
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
