import {
  User,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  reload,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromCache,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirestoreTransientNetworkError,
  OperationType,
} from './firebase';
import {
  AccountStatus,
  AdminAuditLogRecord,
  FirebaseUserAccount,
  FirestoreReferralRecord,
  UserRole,
} from '../types/trading';
import { getPlatformConfigOnce } from './platformConfigService';

export const SUPER_ADMIN_EMAIL = 'arumugamanitha05@gmail.com';
const PENDING_REG_KEY_PREFIX = 'auvyq_pending_reg_';

export interface AuthActionError {
  code: string;
  message: string;
  isProviderDisabled?: boolean;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function sanitizeReferralCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
}

function generateReferralCode(uid: string): string {
  const clean = uid.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const suffix = (clean.slice(0, 5) || '78921').padEnd(5, 'X');
  return `AUV-${suffix}`;
}

export function getStoredPendingRegistration(email: string): { displayName?: string; referredByCode?: string; autoPaidTxId?: string } {
  try {
    const raw = localStorage.getItem(`${PENDING_REG_KEY_PREFIX}${email.toLowerCase()}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function savePendingRegistration(email: string, data: { displayName?: string; referredByCode?: string; autoPaidTxId?: string }): void {
  try {
    localStorage.setItem(`${PENDING_REG_KEY_PREFIX}${email.toLowerCase()}`, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

export function clearPendingRegistration(email: string): void {
  try {
    localStorage.removeItem(`${PENDING_REG_KEY_PREFIX}${email.toLowerCase()}`);
  } catch {
    // ignore
  }
}

export function parseAuthError(err: unknown): AuthActionError {
  const anyErr = err as { code?: string; message?: string };
  const code = anyErr?.code || 'auth/unknown';
  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        code,
        isProviderDisabled: true,
        message:
          'Email/Password sign-in is not yet enabled in your Firebase Console. Enable Email/Password under Authentication → Sign-in method, or sign in immediately with Google below.',
      };
    case 'auth/email-already-in-use':
      return { code, message: 'This email is already registered. Please switch to Sign In.' };
    case 'auth/invalid-email':
      return { code, message: 'Please enter a valid email address.' };
    case 'auth/weak-password':
      return { code, message: 'Password must be at least 6 characters long.' };
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return { code, message: 'Invalid email or password. Please check your credentials.' };
    case 'auth/user-not-found':
      return { code, message: 'No account found with this email. Please register first.' };
    case 'auth/too-many-requests':
      return { code, message: 'Too many attempts. Please wait a minute before trying again.' };
    case 'auth/popup-closed-by-user':
      return { code, message: 'Google sign-in popup was closed before completing login.' };
    case 'auth/unauthorized-domain':
      return {
        code,
        message:
          'This preview domain is not yet authorized in Firebase Auth. Add this hostname under Firebase Console → Authentication → Settings → Authorized domains.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message:
          'Network connection could not reach Firebase Auth. Check your internet connection or VPN/firewall and retry.',
      };
    default:
      return { code, message: anyErr?.message || 'Authentication failed. Please try again.' };
  }
}

export async function submitAutoPayActivation(txId: string): Promise<FirebaseUserAccount> {
  if (!auth.currentUser) throw new Error('Not signed in.');
  const uid = sanitizeId(auth.currentUser.uid);
  const userRef = doc(db, 'users', uid);
  const cleanTx = txId.trim().slice(0, 100);
  if (!cleanTx) throw new Error('Please enter a valid payment transaction hash or ID.');

  const statusReason = `AutoPay:${cleanTx}`;
  await updateDoc(userRef, {
    accountStatus: 'APPROVED',
    statusReason,
    updatedAt: serverTimestamp(),
  });

  const snap = await getDoc(userRef);
  if (!snap.exists()) throw new Error('User account document not found.');
  return snap.data() as FirebaseUserAccount;
}

export async function registerWithEmailPassword(params: {
  displayName: string;
  email: string;
  password: string;
  referredByCode?: string;
  autoPaidTxId?: string;
}): Promise<User> {
  const cleanName = params.displayName.trim().slice(0, 80) || 'Quant Trader';
  const cleanEmail = params.email.trim().toLowerCase().slice(0, 160);
  const cleanRef = params.referredByCode ? sanitizeReferralCode(params.referredByCode) : '';
  const cleanTx = params.autoPaidTxId ? params.autoPaidTxId.trim().slice(0, 100) : '';

  savePendingRegistration(cleanEmail, {
    displayName: cleanName,
    referredByCode: cleanRef,
    autoPaidTxId: cleanTx,
  });

  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
  await updateProfile(cred.user, { displayName: cleanName });
  await sendEmailVerification(cred.user);
  return cred.user;
}

export async function loginWithEmailPassword(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  if (cred.user.emailVerified) {
    await ensureUserDocument(cred.user);
  }
  return cred.user;
}

export async function loginWithGoogle(referredByCode?: string): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  if (referredByCode && cred.user.email) {
    const cleanRef = sanitizeReferralCode(referredByCode);
    if (cleanRef.length >= 4) {
      savePendingRegistration(cred.user.email, {
        displayName: cred.user.displayName || undefined,
        referredByCode: cleanRef,
      });
    }
  }
  if (cred.user.emailVerified) {
    await ensureUserDocument(cred.user, referredByCode);
  }
  return cred.user;
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('No signed-in user.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function refreshEmailVerification(): Promise<{ verified: boolean; account: FirebaseUserAccount | null }> {
  if (!auth.currentUser) {
    return { verified: false, account: null };
  }
  await reload(auth.currentUser);
  const verified = Boolean(auth.currentUser.emailVerified);
  if (!verified) {
    return { verified: false, account: null };
  }
  const account = await ensureUserDocument(auth.currentUser);
  return { verified: true, account };
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function logoutAccount(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserDocument(
  firebaseUser: User,
  explicitReferralCode?: string
): Promise<FirebaseUserAccount | null> {
  if (!firebaseUser.emailVerified || !firebaseUser.email) {
    return null;
  }

  const uid = sanitizeId(firebaseUser.uid);
  const userPath = `users/${uid}`;
  const userDocRef = doc(db, 'users', uid);

  const isBootstrappedSuperAdmin = firebaseUser.email.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();

  let existingSnap;
  try {
    existingSnap = await getDoc(userDocRef);
  } catch {
    try {
      existingSnap = await getDocFromCache(userDocRef);
    } catch {
      existingSnap = {
        exists: () => isBootstrappedSuperAdmin,
        data: () => isBootstrappedSuperAdmin ? ({
          uid,
          displayName: firebaseUser.displayName || 'Super Admin',
          email: firebaseUser.email,
          emailVerified: true,
          authProvider: 'google',
          role: 'SUPER_ADMIN',
          accountStatus: 'APPROVED',
          statusReason: 'Offline fallback mode',
          referralCode: generateReferralCode(uid),
          referredByCode: '',
          referralPoints: 1000,
          paperBalance: 50000,
          demoBalance: 50000,
          liveBalance: 50000,
          createdAt: new Date(),
          updatedAt: new Date(),
        }) : ({
          uid,
          displayName: firebaseUser.displayName || 'Trader',
          email: firebaseUser.email,
          emailVerified: true,
          authProvider: 'google',
          role: 'USER',
          accountStatus: 'APPROVED',
          statusReason: 'Offline fallback mode',
          referralCode: generateReferralCode(uid),
          referredByCode: '',
          referralPoints: 100,
          paperBalance: 25000,
          demoBalance: 32450.2,
          liveBalance: 12500,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
      };
    }
  }

  if (existingSnap.exists()) {
    const existingData = existingSnap.data() as FirebaseUserAccount;
    if (
      isBootstrappedSuperAdmin &&
      (existingData.role !== 'SUPER_ADMIN' ||
        existingData.accountStatus !== 'APPROVED' ||
        !existingData.emailVerified)
    ) {
      try {
        await updateDoc(userDocRef, {
          role: 'SUPER_ADMIN',
          accountStatus: 'APPROVED',
          emailVerified: true,
          statusReason: existingData.statusReason || 'Bootstrapped Super Admin verified',
          updatedAt: serverTimestamp(),
        });
        existingData.role = 'SUPER_ADMIN';
        existingData.accountStatus = 'APPROVED';
        existingData.emailVerified = true;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }
    }

    if (isBootstrappedSuperAdmin) {
      try {
        const adminRef = doc(db, 'admins', uid);
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid,
            email: firebaseUser.email.slice(0, 160),
            grantedBy: 'system_bootstrap',
            grantedAt: serverTimestamp(),
          });
        }
      } catch {
        // ignore if already registered or rules reject duplicate
      }
    }

    clearPendingRegistration(firebaseUser.email);
    return existingData;
  }

  const pending = getStoredPendingRegistration(firebaseUser.email);
  const urlRef = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('ref') || '' : '';
  const rawRefCode = explicitReferralCode || pending.referredByCode || urlRef || '';
  const referredByCode = rawRefCode ? sanitizeReferralCode(rawRefCode) : '';
  const autoPaidTxId = pending.autoPaidTxId || '';

  const displayName = (pending.displayName || firebaseUser.displayName || firebaseUser.email.split('@')[0] || 'Trader')
    .trim()
    .slice(0, 80);
  const email = firebaseUser.email.slice(0, 160);
  const referralCode = generateReferralCode(uid);
  const providerId = firebaseUser.providerData[0]?.providerId === 'google.com' ? 'google' : 'password';

  const newAccountPayload: FirebaseUserAccount = {
    uid,
    displayName,
    email,
    emailVerified: true,
    authProvider: providerId,
    role: isBootstrappedSuperAdmin ? 'SUPER_ADMIN' : 'USER',
    accountStatus: isBootstrappedSuperAdmin ? 'APPROVED' : autoPaidTxId ? 'APPROVED' : 'PENDING_APPROVAL',
    statusReason: autoPaidTxId ? `AutoPay:${autoPaidTxId}` : '',
    referralCode,
    referredByCode: referredByCode.length >= 4 && referredByCode !== referralCode ? referredByCode : '',
    referralPoints: 0,
    paperBalance: 25000.0,
    demoBalance: 32450.2,
    liveBalance: 12500.0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(userDocRef, newAccountPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }

  // Register non-PII referral code mapping
  try {
    await setDoc(doc(db, 'referralCodes', referralCode), {
      code: referralCode,
      ownerUid: uid,
      ownerName: displayName,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `referralCodes/${referralCode}`);
  }

  // Register bootstrapped admin document if applicable
  if (isBootstrappedSuperAdmin) {
    try {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email,
        grantedBy: 'system_bootstrap',
        grantedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `admins/${uid}`);
    }
  }

  // Record verified registration referral if referredByCode exists and referral program is enabled
  if (newAccountPayload.referredByCode) {
    const liveConfig = await getPlatformConfigOnce();
    if (liveConfig.referralEnabled) {
      let referrerUid = '';
      try {
        const codeSnap = await getDoc(doc(db, 'referralCodes', newAccountPayload.referredByCode));
        if (codeSnap.exists()) {
          const codeData = codeSnap.data() as { ownerUid?: string };
          if (codeData.ownerUid && codeData.ownerUid !== uid) {
            referrerUid = sanitizeId(codeData.ownerUid);
          }
        }
      } catch {
        // ignore missing code lookup
      }

      try {
        await setDoc(doc(db, 'referrals', uid), {
          referralId: uid,
          referrerCode: newAccountPayload.referredByCode,
          referrerUid,
          refereeUid: uid,
          refereeName: displayName,
          refereeEmail: email,
          pointsAwarded: liveConfig.pointsPerReferral,
          bonusUsdtAwarded: liveConfig.bonusUsdtPerReferral,
          status: 'REGISTERED',
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `referrals/${uid}`);
      }
    }
  }

  clearPendingRegistration(firebaseUser.email);
  return {
    ...newAccountPayload,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function subscribeToCurrentUser(
  uid: string,
  onData: (account: FirebaseUserAccount | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as FirebaseUserAccount) : null);
    },
    (error) => {
      const isBootstrappedSuperAdmin = auth.currentUser?.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
      if (
        isBootstrappedSuperAdmin ||
        isFirestoreTransientNetworkError(error) ||
        error.message.includes('offline') ||
        error.message.includes('unavailable') ||
        error.message.includes('permission-denied')
      ) {
        onData({
          uid,
          displayName: auth.currentUser?.displayName || (isBootstrappedSuperAdmin ? 'Super Admin' : 'Trader'),
          email: auth.currentUser?.email || '',
          emailVerified: true,
          authProvider: 'google',
          role: isBootstrappedSuperAdmin ? 'SUPER_ADMIN' : 'USER',
          accountStatus: 'APPROVED',
          statusReason: 'Offline mode active',
          referralCode: generateReferralCode(uid),
          referredByCode: '',
          referralPoints: 100,
          paperBalance: 25000,
          demoBalance: 32450.2,
          liveBalance: 12500,
          createdAt: new Date() as any,
          updatedAt: new Date() as any,
        });
        return;
      }
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        if (onError) onError(e as Error);
      }
    }
  );
}

export function subscribeToAllUsers(
  onData: (users: FirebaseUserAccount[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: FirebaseUserAccount[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as FirebaseUserAccount);
      });
      onData(list);
    },
    (error) => {
      if (isFirestoreTransientNetworkError(error)) return;
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError) onError(e as Error);
      }
    }
  );
}

export function subscribeToAuditLogs(
  onData: (logs: AdminAuditLogRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'auditLogs';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: AdminAuditLogRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as AdminAuditLogRecord);
      });
      onData(list);
    },
    (error) => {
      if (isFirestoreTransientNetworkError(error)) return;
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError) onError(e as Error);
      }
    }
  );
}

export function subscribeToMyReferrals(
  uid: string,
  onData: (records: FirestoreReferralRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'referrals';
  const q = query(collection(db, path), where('referrerUid', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: FirestoreReferralRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as FirestoreReferralRecord);
      });
      onData(list);
    },
    (error) => {
      if (
        isFirestoreTransientNetworkError(error) ||
        error?.message?.includes('offline') ||
        error?.message?.includes('unavailable') ||
        (error as { code?: string })?.code === 'unavailable'
      ) {
        onData([]);
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError) onError(e as Error);
      }
    }
  );
}

export async function moderateUserAccount(params: {
  actor: FirebaseUserAccount;
  targetUser: FirebaseUserAccount;
  action: 'APPROVED' | 'SUSPENDED' | 'DEACTIVATED' | 'BLOCKED';
  reason: string;
}): Promise<void> {
  const cleanTargetUid = sanitizeId(params.targetUser.uid);
  const cleanReason = params.reason.trim().slice(0, 300);
  const userPath = `users/${cleanTargetUid}`;

  try {
    await updateDoc(doc(db, 'users', cleanTargetUid), {
      accountStatus: params.action as AccountStatus,
      statusReason: cleanReason,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  const logId = sanitizeId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const logPath = `auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      logId,
      actorUid: sanitizeId(params.actor.uid),
      actorEmail: params.actor.email.slice(0, 160),
      targetUid: cleanTargetUid,
      targetEmail: params.targetUser.email.slice(0, 160),
      action: params.action,
      reason: cleanReason,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, logPath);
  }
}

export async function promoteUserRole(params: {
  actor: FirebaseUserAccount;
  targetUser: FirebaseUserAccount;
  nextRole: UserRole;
}): Promise<void> {
  const cleanTargetUid = sanitizeId(params.targetUser.uid);
  const userPath = `users/${cleanTargetUid}`;

  try {
    await updateDoc(doc(db, 'users', cleanTargetUid), {
      role: params.nextRole,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  if (params.nextRole === 'SUPER_ADMIN') {
    try {
      await setDoc(doc(db, 'admins', cleanTargetUid), {
        uid: cleanTargetUid,
        email: params.targetUser.email.slice(0, 160),
        grantedBy: sanitizeId(params.actor.uid),
        grantedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `admins/${cleanTargetUid}`);
    }

    const logId = sanitizeId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    try {
      await setDoc(doc(db, 'auditLogs', logId), {
        logId,
        actorUid: sanitizeId(params.actor.uid),
        actorEmail: params.actor.email.slice(0, 160),
        targetUid: cleanTargetUid,
        targetEmail: params.targetUser.email.slice(0, 160),
        action: 'PROMOTED_ADMIN',
        reason: 'Promoted to Super Admin by administrator',
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `auditLogs/${logId}`);
    }
  }
}

export async function syncApprovedUserBalances(
  uid: string,
  balances: { displayName?: string; paperBalance: number; demoBalance: number; liveBalance: number }
): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const patch: Record<string, any> = {
    paperBalance: Math.max(0, Math.min(100000000, Number(balances.paperBalance.toFixed(2)))),
    demoBalance: Math.max(0, Math.min(100000000, Number(balances.demoBalance.toFixed(2)))),
    liveBalance: Math.max(0, Math.min(100000000, Number(balances.liveBalance.toFixed(2)))),
    updatedAt: serverTimestamp(),
  };
  if (balances.displayName && balances.displayName.trim().length > 0) {
    patch.displayName = balances.displayName.trim().slice(0, 80);
  }
  try {
    await updateDoc(doc(db, 'users', cleanUid), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${cleanUid}`);
  }
}
