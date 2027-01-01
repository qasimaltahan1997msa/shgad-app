'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { useFirebaseAuth } from '@/components/FirebaseProvider';
import { db, handleFirestoreError, OperationType } from '@/lib/firebase';
import {
  computeOfferForPlan,
  DEFAULT_COLLECTION_METHODS,
  DEFAULT_PLANS,
  formatIqd,
  type ShgadCollectionMethod,
  type ShgadOffer,
  type ShgadPlan,
} from '@/lib/shgadDefaults';

interface CreatedOrderState {
  id: string;
  orderNumber: string;
  planNameAr: string;
  finalAmountMinor: number;
  currencyCode: string;
  status: string;
  collectionMethodLabelAr: string;
  collectionAccountIdentifier: string;
  collectionInstructionsAr: string;
}

export default function PlansPage() {
  const { user, signInWithGoogle } = useFirebaseAuth();
  const [plans, setPlans] = useState<ShgadPlan[]>(DEFAULT_PLANS);
  const [offers, setOffers] = useState<ShgadOffer[]>([]);
  const [methods, setMethods] = useState<ShgadCollectionMethod[]>(DEFAULT_COLLECTION_METHODS);
  const [promoCode, setPromoCode] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');
  const [selectedPlan, setSelectedPlan] = useState<ShgadPlan | null>(null);
  const [selectedMethodId, setSelectedMethodId] = useState<string>(DEFAULT_COLLECTION_METHODS[0].id);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<CreatedOrderState | null>(null);
  const [paymentRef, setPaymentRef] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!user) {
      setPlans(DEFAULT_PLANS);
      setOffers([]);
      setMethods(DEFAULT_COLLECTION_METHODS);
      setSelectedMethodId(DEFAULT_COLLECTION_METHODS[0].id);
      return;
    }

    let cancelled = false;
    async function loadFromFirestore() {
      setLoading(true);
      try {
        const [plansSnap, offersSnap, methodsSnap] = await Promise.all([
          getDocs(query(collection(db, 'plans'), where('isActive', '==', true))).catch((err) =>
            handleFirestoreError(err, OperationType.LIST, 'plans')
          ),
          getDocs(query(collection(db, 'offers'), where('status', '==', 'active'))).catch((err) =>
            handleFirestoreError(err, OperationType.LIST, 'offers')
          ),
          getDocs(query(collection(db, 'collection_methods'), where('isEnabled', '==', true))).catch(
            (err) => handleFirestoreError(err, OperationType.LIST, 'collection_methods')
          ),
        ]);

        if (cancelled) return;

        if (!plansSnap.empty) {
          const loadedPlans: ShgadPlan[] = plansSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ShgadPlan, 'id'>) }))
            .filter((p) => p.isActive)
            .sort((a, b) => a.sortOrder - b.sortOrder);
          if (loadedPlans.length > 0) setPlans(loadedPlans);
        }

        const loadedOffers: ShgadOffer[] = offersSnap.docs.map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            code: raw.code,
            nameAr: raw.nameAr,
            descriptionAr: raw.descriptionAr,
            badgeAr: raw.badgeAr,
            channel: raw.channel,
            status: raw.status,
            audienceType: raw.audienceType,
            targetPlanCode: raw.targetPlanCode,
            benefitType: raw.benefitType,
            benefitValue: Number(raw.benefitValue || 0),
            promoCode: raw.promoCode || '',
            maxTotalRedemptions: Number(raw.maxTotalRedemptions || 0),
            approvedRedemptions: Number(raw.approvedRedemptions || 0),
            startsAtMs: raw.startsAt?.toMillis ? raw.startsAt.toMillis() : 0,
            endsAtMs: raw.endsAt?.toMillis ? raw.endsAt.toMillis() : 0,
          };
        });
        setOffers(loadedOffers);

        if (!methodsSnap.empty) {
          const loadedMethods: ShgadCollectionMethod[] = methodsSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ShgadCollectionMethod, 'id'>),
          }));
          setMethods(loadedMethods);
          setSelectedMethodId(loadedMethods[0].id);
        }
      } catch (e: unknown) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'تعذّر تحميل الخطط حالياً.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadFromFirestore();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const activeSuperQi = methods.find((m) => !m.isSimulation) || methods[0];

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPlan) return;
    setError(null);
    setMessage(null);

    let currentUser = user;
    if (!currentUser) {
      currentUser = await signInWithGoogle();
      if (!currentUser) return;
    }
    if (!currentUser.email) {
      setError('لم يتم العثور على بريد إلكتروني موثّق في حساب Google.');
      return;
    }

    const method = methods.find((m) => m.id === selectedMethodId) || methods[0];
    if (!method) {
      setError('لا توجد وسيلة تحصيل مفعّلة حالياً.');
      return;
    }

    const pricing = computeOfferForPlan(selectedPlan, offers, appliedPromo);
    const now = Timestamp.now();
    const orderNumber = `SHG-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
    const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    setSubmitting(true);
    try {
      await setDoc(doc(db, 'orders', orderId), {
        orderNumber,
        ownerId: currentUser.uid,
        userEmail: currentUser.email.slice(0, 320),
        planCode: selectedPlan.code,
        planNameAr: selectedPlan.nameAr,
        offerId: pricing.offer ? pricing.offer.id.slice(0, 80) : '',
        offerCode: pricing.offer ? pricing.offer.code.slice(0, 60) : '',
        offerNameAr: pricing.offer ? pricing.offer.nameAr.slice(0, 120) : '',
        currencyCode: selectedPlan.currencyCode,
        baseAmountMinor: selectedPlan.baseAmountMinor,
        discountAmountMinor: pricing.discountAmountMinor,
        finalAmountMinor: pricing.finalAmountMinor,
        durationDays: Math.max(1, selectedPlan.durationDays),
        bonusDays: pricing.bonusDays,
        collectionMethodCode: method.code,
        collectionMethodLabelAr: method.labelAr,
        collectionAccountIdentifier: method.accountIdentifier,
        status: 'pending_payment',
        paymentReference: '',
        adminNotes: '',
        acceptedTerms: true,
        createdAt: now,
        updatedAt: now,
      });

      setCreatedOrder({
        id: orderId,
        orderNumber,
        planNameAr: selectedPlan.nameAr,
        finalAmountMinor: pricing.finalAmountMinor,
        currencyCode: selectedPlan.currencyCode,
        status: 'pending_payment',
        collectionMethodLabelAr: method.labelAr,
        collectionAccountIdentifier: method.accountIdentifier,
        collectionInstructionsAr: method.instructionsAr,
      });
      setMessage(`تم إنشاء الطلب رقم ${orderNumber} بنجاح! حوّل المبلغ عبر سوبركي ثم أرسل رقم العملية أدناه.`);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
      } catch (wrapped: unknown) {
        setError(wrapped instanceof Error ? wrapped.message : 'تعذّر إنشاء الطلب.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitPaymentRef(e: React.FormEvent) {
    e.preventDefault();
    if (!createdOrder) return;
    const trimmed = paymentRef.trim();
    if (trimmed.length < 3 || trimmed.length > 120) {
      setError('أدخل رقم عملية سوبركي صحيح (3 أحرف على الأقل).');
      return;
    }

    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      await updateDoc(doc(db, 'orders', createdOrder.id), {
        paymentReference: trimmed,
        status: 'awaiting_review',
        updatedAt: Timestamp.now(),
      });
      setCreatedOrder({ ...createdOrder, status: 'awaiting_review' });
      setMessage(
        'تم استلام رقم عملية سوبركي بنجاح! سيطابقه المالك مع كشف محفظة سوبركي ويفعّل اشتراكك في شكد بلس قريباً.'
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `orders/${createdOrder.id}`);
      } catch (wrapped: unknown) {
        setError(wrapped instanceof Error ? wrapped.message : 'تعذّر إرسال رقم العملية.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="container" style={{ paddingTop: 32 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            flexWrap: 'wrap',
            gap: 16,
            marginBottom: 24,
          }}
        >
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
            <button
              className="btn btn-navy"
              onClick={() => {
                setAppliedPromo(promoCode.trim());
                setMessage(promoCode.trim() ? `تم تطبيق الكود: ${promoCode.trim()}` : 'تم مسح كود الخصم.');
              }}
            >
              تطبيق
            </button>
          </div>
        </div>

        <div className="alert alert-info">
          الدفع عبر <strong>محفظة سوبركي (SuperQi)</strong> مفعّل الآن على الموقع (رقم المحفظة:{' '}
          <strong style={{ fontFamily: 'monospace' }}>
            {activeSuperQi?.accountIdentifier || '5408867991'}
          </strong>
          )! اختر خطتك أدناه لتحصل على رقم طلب فريد، ثم أرسل رقم مرجع العملية للمطابقة وتفعيل{' '}
          <strong>شكد بلس</strong>.
        </div>

        {message && (
          <div className="alert alert-info" id="plans-success-msg">
            {message}
          </div>
        )}
        {error && <div className="alert alert-error">{error}</div>}

        {loading ? (
          <div className="card">جارٍ تحميل أحدث الخطط والعروض...</div>
        ) : (
          <div className="grid-3">
            {plans.map((p) => {
              const pricing = computeOfferForPlan(p, offers, appliedPromo);
              return (
                <div
                  key={p.code}
                  className="card"
                  style={{
                    borderColor: pricing.offer ? 'var(--petrol)' : 'var(--border)',
                    borderWidth: pricing.offer ? 2 : 1,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 10,
                      }}
                    >
                      <h2 style={{ fontSize: 20, fontWeight: 800 }}>{p.nameAr}</h2>
                      {pricing.offer && (
                        <span className="badge badge-petrol" data-testid="active-offer-badge">
                          {pricing.offer.badgeAr || pricing.offer.nameAr}
                        </span>
                      )}
                    </div>

                    <div style={{ margin: '12px 0' }}>
                      {pricing.discountAmountMinor > 0 ? (
                        <>
                          <div
                            style={{
                              textDecoration: 'line-through',
                              color: 'var(--muted)',
                              fontSize: 15,
                            }}
                          >
                            {formatIqd(p.baseAmountMinor, p.currencyCode)}
                          </div>
                          <div style={{ fontSize: 30, fontWeight: 800, color: 'var(--petrol)' }}>
                            {formatIqd(pricing.finalAmountMinor, p.currencyCode)}
                          </div>
                          <div style={{ fontSize: 13.5, color: 'var(--petrol)', fontWeight: 700 }}>
                            توفير فوري: {formatIqd(pricing.discountAmountMinor, p.currencyCode)}
                          </div>
                        </>
                      ) : (
                        <div style={{ fontSize: 30, fontWeight: 800 }}>
                          {p.baseAmountMinor === 0
                            ? 'مجاناً'
                            : formatIqd(p.baseAmountMinor, p.currencyCode)}
                        </div>
                      )}
                      {p.durationDays > 0 && (
                        <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                          المدة: {p.durationDays} يوماً{' '}
                          {pricing.bonusDays > 0 ? `+ ${pricing.bonusDays} يوم هدية` : ''} • تجديد يدوي
                        </div>
                      )}
                    </div>

                    <ul style={{ paddingRight: 18, marginBottom: 16, fontSize: 14, display: 'grid', gap: 6 }}>
                      {p.features.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    {p.tier === 'free' ? (
                      <div
                        className="badge badge-navy"
                        style={{ width: '100%', justifyContent: 'center', padding: 10 }}
                      >
                        متاحة افتراضياً لكل مستخدمي التطبيق
                      </div>
                    ) : !user ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ width: '100%' }}
                        onClick={async () => {
                          const signedIn = await signInWithGoogle();
                          if (signedIn) {
                            setSelectedPlan(p);
                            setCreatedOrder(null);
                            setAcceptedTerms(false);
                          }
                        }}
                      >
                        سجّل الدخول بـ Google للاشتراك عبر سوبركي
                      </button>
                    ) : (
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
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {selectedPlan && (
          <section
            className="card"
            style={{ marginTop: 28, borderColor: 'var(--navy)' }}
            id="checkout-section"
          >
            <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 12 }}>
              تأكيد طلب الاشتراك — {selectedPlan.nameAr}
            </h2>

            {!createdOrder ? (
              <form onSubmit={handleCreateOrder}>
                {(() => {
                  const pricing = computeOfferForPlan(selectedPlan, offers, appliedPromo);
                  const chosenMethod = methods.find((m) => m.id === selectedMethodId) || methods[0];
                  return (
                    <div className="grid-2" style={{ marginBottom: 16 }}>
                      <div style={{ background: '#F8FAFC', padding: 14, borderRadius: 12 }}>
                        <div>
                          <strong>السعر الأساسي:</strong>{' '}
                          {formatIqd(selectedPlan.baseAmountMinor, selectedPlan.currencyCode)}
                        </div>
                        {pricing.discountAmountMinor > 0 && (
                          <div style={{ color: 'var(--petrol)' }}>
                            <strong>الخصم ({pricing.offer?.nameAr}):</strong> -
                            {formatIqd(pricing.discountAmountMinor, selectedPlan.currencyCode)}
                          </div>
                        )}
                        <div style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>
                          السعر النهائي: {formatIqd(pricing.finalAmountMinor, selectedPlan.currencyCode)}
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>
                          المدة الكلية بعد اعتماد المالك: {selectedPlan.durationDays + pricing.bonusDays} يوماً.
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
                                {m.labelAr}
                              </option>
                            ))}
                          </select>
                        </div>
                        {chosenMethod && (
                          <div
                            style={{
                              background: '#EBF5F3',
                              border: '1px solid #B7E4DC',
                              borderRadius: 10,
                              padding: 10,
                              marginBottom: 8,
                              fontSize: 13.5,
                            }}
                          >
                            <strong>رقم محفظة سوبركي للتحويل:</strong>{' '}
                            <span
                              style={{
                                fontFamily: 'monospace',
                                fontSize: 16,
                                fontWeight: 800,
                                color: 'var(--navy)',
                              }}
                            >
                              {chosenMethod.accountIdentifier}
                            </span>
                          </div>
                        )}
                        <p style={{ fontSize: 13, color: 'var(--muted)' }}>{selectedPlan.termsAr}</p>
                      </div>
                    </div>
                  );
                })()}

                <label
                  style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, fontWeight: 600 }}
                >
                  <input
                    id="accept-terms-checkbox"
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    required
                  />
                  أوافق على السعر النهائي وشروط الاشتراك اليدوي أعلاه (يُثبّت السعر والشروط داخل الطلب).
                </label>

                <button
                  id="create-order-btn"
                  type="submit"
                  className="btn btn-primary"
                  disabled={!acceptedTerms || submitting}
                >
                  {submitting ? 'جارٍ إنشاء الطلب...' : 'إنشاء الطلب وإظهار بيانات التحويل'}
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
                    {createdOrder.collectionMethodLabelAr}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 12,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, color: '#D9F5EF' }}>رقم محفظة سوبركي (للتحويل)</div>
                      <div
                        id="superqi-wallet-display"
                        style={{ fontSize: 28, fontWeight: 800, letterSpacing: 1.5, fontFamily: 'monospace' }}
                      >
                        {createdOrder.collectionAccountIdentifier}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        navigator.clipboard?.writeText(createdOrder.collectionAccountIdentifier);
                        setMessage('تم نسخ رقم محفظة سوبركي بنجاح.');
                      }}
                    >
                      نسخ رقم المحفظة
                    </button>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                      gap: 12,
                      marginTop: 14,
                      paddingTop: 14,
                      borderTop: '1px solid rgba(255,255,255,0.16)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 12, color: '#9AC2DF' }}>المبلغ المطلوب تحويله بالضبط</div>
                      <div style={{ fontSize: 20, fontWeight: 800 }}>
                        {formatIqd(createdOrder.finalAmountMinor, createdOrder.currencyCode)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: '#9AC2DF' }}>رقم الطلب الفريد (اكتبه بالملاحظة)</div>
                      <div style={{ fontSize: 18, fontWeight: 800 }} id="created-order-number">
                        {createdOrder.orderNumber}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 12, color: '#9AC2DF' }}>حالة الطلب</div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: '#7CF2DE' }}>
                        {createdOrder.status === 'pending_payment'
                          ? 'بانتظار التحويل وإرسال المرجع'
                          : 'تم إرسال المرجع — بانتظار مطابقة المالك'}
                      </div>
                    </div>
                  </div>
                  <p style={{ fontSize: 13.5, color: '#D7E5F2', marginTop: 12 }}>
                    {createdOrder.collectionInstructionsAr}
                  </p>
                </div>

                {createdOrder.status === 'pending_payment' && (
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
                        maxLength={120}
                        required
                      />
                    </div>
                    <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
                      بعد الإرسال، يطابق المالك المبلغ ورقم المرجع مع كشف محفظة سوبركي ثم يُفعّل اشتراك شكد بلس لحسابك.
                    </p>
                    <button
                      id="submit-payment-ref-btn"
                      type="submit"
                      className="btn btn-primary"
                      disabled={submitting}
                    >
                      {submitting ? 'جارٍ الإرسال...' : 'إرسال رقم مرجع سوبركي للتفعيل'}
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
