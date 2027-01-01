'use client';

import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  Timestamp,
  collection,
  getDocs,
  limit,
  query,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { DEFAULT_COLLECTION_METHODS, DEFAULT_PLANS, SOLE_OWNER_EMAIL } from './shgadDefaults';

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo:
        u?.providerData?.map((p) => ({ providerId: p.providerId, email: p.email })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isSoleOwnerUser(user: User | null | undefined): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === SOLE_OWNER_EMAIL.toLowerCase()
  );
}

export function getStandaloneBrowserUrl(): string {
  if (typeof window === 'undefined') return '/';
  const u = new URL(window.location.href);
  if (u.hostname === '127.0.0.1') {
    u.hostname = 'localhost';
  }
  return u.toString();
}

export async function signInWithGooglePopup(): Promise<User | null> {
  if (typeof window !== 'undefined') {
    const standaloneUrl = new URL(window.location.href);
    if (standaloneUrl.hostname === '127.0.0.1') {
      standaloneUrl.hostname = 'localhost';
      window.location.replace(standaloneUrl.toString());
      return null;
    }
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signOutFromFirebase(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserProfileDocs(user: User): Promise<void> {
  const now = Timestamp.now();
  const isOwner = isSoleOwnerUser(user);
  const userRef = doc(db, 'users', user.uid);
  const privRef = doc(db, 'users_private', user.uid);

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: (user.displayName || user.email?.split('@')[0] || 'مستخدم شكد').slice(0, 120),
        photoURL: (user.photoURL || '').slice(0, 2048),
        role: isOwner ? 'owner' : 'user',
        activeTier: 'free',
        expiresAt: null,
        cloudSuspended: false,
        createdAt: now,
        updatedAt: now,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }

  try {
    const pSnap = await getDoc(privRef);
    if (!pSnap.exists() && user.email) {
      await setDoc(privRef, {
        uid: user.uid,
        email: user.email.slice(0, 320),
        createdAt: now,
        updatedAt: now,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users_private/${user.uid}`);
  }
}

export async function bootstrapOwnerCatalogIfEmpty(user: User): Promise<void> {
  if (!isSoleOwnerUser(user)) return;
  const now = Timestamp.now();

  try {
    const plansSnap = await getDocs(query(collection(db, 'plans'), limit(1)));
    if (plansSnap.empty) {
      for (const p of DEFAULT_PLANS) {
        await setDoc(doc(db, 'plans', p.code), {
          code: p.code,
          nameAr: p.nameAr,
          tier: p.tier,
          billingPeriod: p.billingPeriod,
          durationDays: p.durationDays,
          features: p.features,
          currencyCode: p.currencyCode,
          baseAmountMinor: p.baseAmountMinor,
          termsAr: p.termsAr,
          isActive: p.isActive,
          sortOrder: p.sortOrder,
          updatedAt: now,
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'plans');
  }

  try {
    const methodsSnap = await getDocs(query(collection(db, 'collection_methods'), limit(1)));
    if (methodsSnap.empty) {
      for (const m of DEFAULT_COLLECTION_METHODS) {
        await setDoc(doc(db, 'collection_methods', m.code), {
          code: m.code,
          labelAr: m.labelAr,
          instructionsAr: m.instructionsAr,
          accountIdentifier: m.accountIdentifier,
          isEnabled: m.isEnabled,
          isSimulation: m.isSimulation,
          updatedAt: now,
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'collection_methods');
  }

  try {
    const cmsSnap = await getDocs(query(collection(db, 'cms_content'), limit(1)));
    if (cmsSnap.empty) {
      await setDoc(doc(db, 'cms_content', 'cloud_maintenance_mode'), {
        key: 'cloud_maintenance_mode',
        valueAr: 'false',
        valueEn: 'false',
        updatedAt: now,
      });
      await setDoc(doc(db, 'cms_content', 'privacy_notice_ar'), {
        key: 'privacy_notice_ar',
        valueAr:
          'خصوصية بياناتك مضمونة بالكامل: يعمل تطبيق شكد محلياً على هاتفك بدون إنترنت ولا يصل المالك إلى حركاتك أو أرصدتك الشخصية.',
        valueEn:
          'Privacy guaranteed: Shgad works offline on your device and the owner never accesses your personal ledger.',
        updatedAt: now,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'cms_content');
  }
}

export async function appendOwnerAuditLog(
  user: User,
  action: string,
  targetId: string,
  result: string,
  reason: string
): Promise<void> {
  if (!isSoleOwnerUser(user) || !user.email) return;
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      actorEmail: user.email.slice(0, 320),
      actorRole: 'owner',
      action: action.slice(0, 100),
      targetId: targetId.slice(0, 120),
      result: result.slice(0, 40),
      reason: reason.slice(0, 500),
      createdAt: Timestamp.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `audit_logs/${logId}`);
  }
}
