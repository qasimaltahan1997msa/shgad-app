'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot, type Timestamp } from 'firebase/firestore';
import {
  auth,
  db,
  ensureUserProfileDocs,
  getStandaloneBrowserUrl,
  handleFirestoreError,
  isSoleOwnerUser,
  OperationType,
  signInWithGooglePopup,
  signOutFromFirebase,
} from '@/lib/firebase';

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  photoURL: string;
  role: 'user' | 'owner';
  activeTier: 'free' | 'plus';
  expiresAt?: Timestamp | null;
  cloudSuspended: boolean;
}

interface FirebaseContextValue {
  user: User | null;
  profile: UserProfileDoc | null;
  loading: boolean;
  isOwner: boolean;
  authError: string | null;
  showPopupFallback: boolean;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  user: null,
  profile: null,
  loading: true,
  isOwner: false,
  authError: null,
  showPopupFallback: false,
  signInWithGoogle: async () => null,
  signOutUser: async () => {},
});

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showPopupFallback, setShowPopupFallback] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.self !== window.top) {
      setShowPopupFallback(true);
    }

    let unsubProfile: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      unsubProfile?.();
      unsubProfile = null;
      setUser(nextUser);

      if (!nextUser) {
        setProfile(null);
        setLoading(false);
        return;
      }

      try {
        await ensureUserProfileDocs(nextUser);
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.includes('the client is offline')) {
          console.error('Firestore appears offline. Verify firebase-applet-config.json and database ID.');
        }
      }

      unsubProfile = onSnapshot(
        doc(db, 'users', nextUser.uid),
        (snap) => {
          if (snap.exists()) {
            setProfile(snap.data() as UserProfileDoc);
          }
          setLoading(false);
        },
        (err) => {
          setLoading(false);
          handleFirestoreError(err, OperationType.GET, `users/${nextUser.uid}`);
        }
      );
    });

    return () => {
      unsubProfile?.();
      unsubAuth();
    };
  }, []);

  async function signInWithGoogle(): Promise<User | null> {
    setAuthError(null);
    try {
      const signedIn = await signInWithGooglePopup();
      return signedIn;
    } catch (e: unknown) {
      const code = (e as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setShowPopupFallback(true);
      }
      setAuthError(
        code === 'auth/unauthorized-domain'
          ? 'النطاق الحالي قيد التفعيل لدى Google Auth (ينشط خلال دقيقة واحدة، جرّب إعادة تحميل الصفحة).'
          : 'تعذّر فتح نافذة تسجيل الدخول بـ Google. تأكد من السماح بالنوافذ المنبثقة أو افتح الموقع في المتصفح مباشرة.'
      );
      return null;
    }
  }

  async function signOutUser(): Promise<void> {
    setAuthError(null);
    await signOutFromFirebase();
  }

  return (
    <FirebaseContext.Provider
      value={{
        user,
        profile,
        loading,
        isOwner: isSoleOwnerUser(user),
        authError,
        showPopupFallback,
        signInWithGoogle,
        signOutUser,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebaseAuth() {
  return useContext(FirebaseContext);
}

export function GoogleSignInCard({
  title,
  subtitle,
  buttonLabel = 'تسجيل الدخول بحساب Google',
}: {
  title: string;
  subtitle: string;
  buttonLabel?: string;
}) {
  const { signInWithGoogle, authError, showPopupFallback } = useFirebaseAuth();
  const [busy, setBusy] = useState(false);

  return (
    <div className="card" style={{ maxWidth: 480 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <img src="/images/baqi-logo.svg" alt="شكد" width={42} height={42} />
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800 }}>{title}</h2>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{subtitle}</div>
        </div>
      </div>

      {authError && <div className="alert alert-error">{authError}</div>}

      <button
        type="button"
        className="btn btn-primary"
        style={{ width: '100%' }}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await signInWithGoogle();
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'جارٍ فتح نافذة Google...' : buttonLabel}
      </button>

      {showPopupFallback && (
        <div style={{ marginTop: 12, textAlign: 'center', fontSize: 13.5 }}>
          <a
            href={getStandaloneBrowserUrl()}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--petrol)', fontWeight: 800 }}
          >
            افتح في المتصفح مباشرة لتسجيل الدخول (Open in Browser to Sign In) ↗
          </a>
        </div>
      )}
    </div>
  );
}
