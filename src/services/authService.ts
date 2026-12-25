import {
  User,
  browserPopupRedirectResolver,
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
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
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
  EmailRegistrationLockRecord,
  FirebaseUserAccount,
  FirestoreReferralRecord,
  UserRole,
} from '../types/trading';
import { getPlatformConfigOnce } from './platformConfigService';

export const SUPER_ADMIN_EMAIL = 'arumugamanitha05@gmail.com';
const PENDING_REG_KEY_PREFIX = 'auvyq_pending_reg_';
const VERIFIED_ACCOUNT_CACHE_PREFIX = 'auvyq_verified_acc_v1_';

export function getCachedVerifiedUserAccount(
  uid: string,
  expectedEmail?: string | null
): FirebaseUserAccount | null {
  if (typeof localStorage === 'undefined' || !uid) return null;
  try {
    const cleanUid = sanitizeId(uid);
    const raw = localStorage.getItem(`${VERIFIED_ACCOUNT_CACHE_PREFIX}${cleanUid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FirebaseUserAccount;
    if (!parsed || parsed.uid !== cleanUid || !parsed.emailVerified) return null;
    if (
      expectedEmail &&
      parsed.email &&
      parsed.email.toLowerCase() !== expectedEmail.trim().toLowerCase()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedVerifiedUserAccount(account: FirebaseUserAccount | null | undefined): void {
  if (typeof localStorage === 'undefined' || !account || !account.uid || !account.emailVerified) {
    return;
  }
  try {
    const cleanUid = sanitizeId(account.uid);
    const compact: FirebaseUserAccount = {
      uid: cleanUid,
      displayName: String(account.displayName || 'Trader').slice(0, 80),
      email: String(account.email || '').slice(0, 160),
      emailVerified: Boolean(account.emailVerified),
      authProvider: account.authProvider === 'password' ? 'password' : 'google',
      role: account.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'USER',
      accountStatus: account.accountStatus || 'PENDING_APPROVAL',
      statusReason: account.statusReason || '',
      referralCode: account.referralCode || generateReferralCode(cleanUid),
      referredByCode: account.referredByCode || '',
      referralPoints: Number(account.referralPoints || 0),
      paperBalance: Number.isFinite(Number(account.paperBalance)) ? Number(account.paperBalance) : 25000,
      demoBalance: Number.isFinite(Number(account.demoBalance)) ? Number(account.demoBalance) : 0,
      liveBalance: Number.isFinite(Number(account.liveBalance)) ? Number(account.liveBalance) : 0,
      createdAt: account.createdAt ?? null,
      updatedAt: account.updatedAt ?? null,
    };
    localStorage.setItem(`${VERIFIED_ACCOUNT_CACHE_PREFIX}${cleanUid}`, JSON.stringify(compact));
  } catch {
    // ignore storage quota errors
  }
}

export function clearCachedVerifiedUserAccount(uid?: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (uid) {
      localStorage.removeItem(`${VERIFIED_ACCOUNT_CACHE_PREFIX}${sanitizeId(uid)}`);
      return;
    }
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(VERIFIED_ACCOUNT_CACHE_PREFIX)) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // ignore
  }
}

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

export const DUPLICATE_EMAIL_ERROR_CODE = 'auth/email-already-registered';

export class DuplicateEmailRegistrationError extends Error {
  code = DUPLICATE_EMAIL_ERROR_CODE;
  normalizedEmail: string;

  constructor(message: string, normalizedEmail = '') {
    super(message);
    this.name = 'DuplicateEmailRegistrationError';
    this.normalizedEmail = normalizedEmail;
  }
}

export function normalizeEmailAddress(email: string | null | undefined): string {
  return String(email || '').trim().toLowerCase().slice(0, 160);
}

function sha256HexSync(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let i = 0; i < paddedLen; i += 64) {
    for (let t = 0; t < 16; t++) {
      w[t] = view.getUint32(i + t * 4, false);
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H)
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

export async function computeEmailLockKey(email: string): Promise<string> {
  const normalized = normalizeEmailAddress(email);
  if (globalThis.crypto?.subtle?.digest) {
    try {
      const digest = await globalThis.crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(normalized)
      );
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toLowerCase();
    } catch {
      // Fallback to pure-JS SHA-256
    }
  }
  return sha256HexSync(normalized);
}

function toCreatedMillis(val: any): number {
  if (!val) return Number.MAX_SAFE_INTEGER;
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed;
  }
  if (val instanceof Date) return val.getTime();
  return Number.MAX_SAFE_INTEGER;
}

export function selectPrimaryUserForEmail(usersForEmail: FirebaseUserAccount[]): FirebaseUserAccount | null {
  if (!usersForEmail || usersForEmail.length === 0) return null;
  const sorted = [...usersForEmail].sort((a, b) => {
    const aBoot = normalizeEmailAddress(a.email) === SUPER_ADMIN_EMAIL.toLowerCase() ? 1 : 0;
    const bBoot = normalizeEmailAddress(b.email) === SUPER_ADMIN_EMAIL.toLowerCase() ? 1 : 0;
    if (aBoot !== bBoot) return bBoot - aBoot;

    const aApp = a.accountStatus === 'APPROVED' ? 1 : 0;
    const bApp = b.accountStatus === 'APPROVED' ? 1 : 0;
    if (aApp !== bApp) return bApp - aApp;

    const aNonBlocked = a.accountStatus !== 'BLOCKED' ? 1 : 0;
    const bNonBlocked = b.accountStatus !== 'BLOCKED' ? 1 : 0;
    if (aNonBlocked !== bNonBlocked) return bNonBlocked - aNonBlocked;

    const diff = toCreatedMillis(a.createdAt) - toCreatedMillis(b.createdAt);
    if (diff !== 0) return diff;
    return a.uid.localeCompare(b.uid);
  });
  return sorted[0];
}

export interface EmailApprovalDecision {
  allowedToApprove: boolean;
  isPrimaryRegistration: boolean;
  duplicateCount: number;
  approvedElsewhereUid: string;
  primaryUid: string;
  blockReasonEn: string;
  blockReasonTa: string;
}

export function evaluateEmailApprovalEligibility(
  users: FirebaseUserAccount[],
  emailLocks: EmailRegistrationLockRecord[] = []
): Record<string, EmailApprovalDecision> {
  const byEmail = new Map<string, FirebaseUserAccount[]>();
  for (const u of users) {
    const norm = normalizeEmailAddress(u.email);
    if (!norm) continue;
    const bucket = byEmail.get(norm) || [];
    bucket.push(u);
    byEmail.set(norm, bucket);
  }

  const lockByEmail = new Map<string, EmailRegistrationLockRecord>();
  for (const lock of emailLocks) {
    const norm = normalizeEmailAddress(lock.normalizedEmail);
    if (norm) lockByEmail.set(norm, lock);
  }

  const result: Record<string, EmailApprovalDecision> = {};
  for (const u of users) {
    const norm = normalizeEmailAddress(u.email);
    const group = (norm ? byEmail.get(norm) : undefined) || [u];
    const lock = norm ? lockByEmail.get(norm) : undefined;
    const approvedPeer = group.find((peer) => peer.uid !== u.uid && peer.accountStatus === 'APPROVED');
    const approvedElsewhereUid =
      approvedPeer?.uid ||
      (lock?.approvedUid && lock.approvedUid !== u.uid ? lock.approvedUid : '');
    const primaryUser = selectPrimaryUserForEmail(group);
    const primaryUid =
      lock?.ownerUid && (group.some((g) => g.uid === lock.ownerUid) || lock.accountStatus === 'DELETED')
        ? lock.ownerUid
        : primaryUser?.uid || u.uid;
    const isPrimary = primaryUid === u.uid;

    let allowedToApprove = true;
    let blockReasonEn = '';
    let blockReasonTa = '';

    if (approvedElsewhereUid) {
      allowedToApprove = false;
      blockReasonEn = `This email is already approved under another account (${approvedElsewhereUid}). Only one approval per email is allowed.`;
      blockReasonTa = `இந்த மின்னஞ்சலுக்கு ஏற்கனவே வேறொரு கணக்கு (${approvedElsewhereUid}) அங்கீகரிக்கப்பட்டுள்ளது. ஒரு மின்னஞ்சலுக்கு ஒரு அங்கீகாரம் மட்டுமே அனுமதிக்கப்படும்.`;
    } else if (lock?.accountStatus === 'DELETED' && lock.ownerUid !== u.uid) {
      allowedToApprove = false;
      blockReasonEn = 'This email registration slot was previously deleted and locked. Only one registration per email is allowed.';
      blockReasonTa = 'இந்த மின்னஞ்சலின் பதிவு ஏற்கனவே நீக்கப்பட்டு பூட்டப்பட்டுள்ளது. ஒரு மின்னஞ்சலுக்கு ஒரு பதிவு மட்டுமே அனுமதிக்கப்படும்.';
    } else if (group.length > 1 && !isPrimary) {
      allowedToApprove = false;
      blockReasonEn = `Duplicate registration detected for ${norm}. Delete duplicate accounts or approve only primary UID (${primaryUid}).`;
      blockReasonTa = `${norm} மின்னஞ்சலுக்கு ஒன்றுக்கு மேற்பட்ட பதிவுகள் உள்ளன. நகல் கணக்குகளை நீக்கி முதன்மை கணக்கை (${primaryUid}) மட்டும் அங்கீகரிக்கவும்.`;
    }

    result[u.uid] = {
      allowedToApprove,
      isPrimaryRegistration: isPrimary,
      duplicateCount: group.length,
      approvedElsewhereUid,
      primaryUid,
      blockReasonEn,
      blockReasonTa,
    };
  }

  return result;
}

const POPUP_ASSERTION_GRACE_MS = 15_000;
let googlePopupInFlight: Promise<User> | null = null;
let lastGooglePopupSettledAt = 0;
let popupAssertionGuardInstalled = false;

export function isFirebasePopupAssertionError(err: unknown): boolean {
  const message =
    typeof err === 'string'
      ? err
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message || '')
        : '';
  return message.toLowerCase().includes('pending promise was never set');
}

function installFirebasePopupAssertionGuard(): void {
  if (popupAssertionGuardInstalled || typeof window === 'undefined') return;
  popupAssertionGuardInstalled = true;
  window.addEventListener('unhandledrejection', (event) => {
    const popupRecentlyActive =
      googlePopupInFlight !== null ||
      (lastGooglePopupSettledAt > 0 && Date.now() - lastGooglePopupSettledAt <= POPUP_ASSERTION_GRACE_MS);
    if (popupRecentlyActive && isFirebasePopupAssertionError(event.reason)) {
      // @firebase/auth 13.3.0 PopupOperation.onAuthEvent can throw after pendingPromise
      // was cleared when a popup closes or cancels mid-handshake.
      event.preventDefault();
    }
  });
}

installFirebasePopupAssertionGuard();

export function parseAuthError(err: unknown): AuthActionError {
  if (isFirebasePopupAssertionError(err)) {
    return {
      code: 'auth/cancelled-popup-request',
      message:
        'Google sign-in popup was interrupted. Please tap Continue with Google once and keep the popup open until login finishes.',
    };
  }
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
      return {
        code,
        message:
          'This email is already registered. Only one registration and one approval is permitted per email address. Please switch to Sign In.',
      };
    case DUPLICATE_EMAIL_ERROR_CODE:
      return {
        code,
        message:
          anyErr?.message ||
          'Only one registration and one approval is permitted per email address. Please sign in with your original account.',
      };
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
    case 'auth/cancelled-popup-request':
      return {
        code,
        message:
          'Another Google sign-in attempt interrupted this request. Please tap Continue with Google once and try again.',
      };
    case 'auth/popup-blocked':
      return {
        code,
        message: 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.',
      };
    case 'auth/web-storage-unsupported':
      return {
        code,
        message:
          'Your browser blocked storage required for Google sign-in. Enable cookies/site storage or try another browser.',
      };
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
  if (cleanTx.length < 6) {
    throw new Error('Please enter a valid payment transaction hash or ID (minimum 6 characters).');
  }

  const statusReason = `PendingAutoPay:${cleanTx}`;
  await updateDoc(userRef, {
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
  installFirebasePopupAssertionGuard();
  if (googlePopupInFlight) {
    return googlePopupInFlight;
  }

  const previousUid = auth.currentUser?.uid || null;
  const run = (async (): Promise<User> => {
    let user: User;
    try {
      const cred = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
      user = cred.user;
    } catch (err) {
      if (isFirebasePopupAssertionError(err)) {
        if (auth.currentUser?.emailVerified && auth.currentUser.uid !== previousUid) {
          user = auth.currentUser;
        } else {
          const wrapped = new Error(
            'Google sign-in popup was interrupted. Please tap Continue with Google once and try again.'
          ) as Error & { code?: string };
          wrapped.code = 'auth/cancelled-popup-request';
          throw wrapped;
        }
      } else {
        throw err;
      }
    }

    if (referredByCode && user.email) {
      const cleanRef = sanitizeReferralCode(referredByCode);
      if (cleanRef.length >= 4) {
        savePendingRegistration(user.email, {
          displayName: user.displayName || undefined,
          referredByCode: cleanRef,
        });
      }
    }
    if (user.emailVerified) {
      try {
        await ensureUserDocument(user, referredByCode);
      } catch (err) {
        if (
          err instanceof DuplicateEmailRegistrationError ||
          (err as { code?: string })?.code === DUPLICATE_EMAIL_ERROR_CODE
        ) {
          await logoutAccount().catch(() => {});
        }
        throw err;
      }
    }
    return user;
  })();

  googlePopupInFlight = run;
  try {
    return await run;
  } finally {
    lastGooglePopupSettledAt = Date.now();
    googlePopupInFlight = null;
  }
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
  clearCachedVerifiedUserAccount();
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
  const normalizedEmail = normalizeEmailAddress(firebaseUser.email);
  const emailKey = await computeEmailLockKey(normalizedEmail);
  const emailLockRef = doc(db, 'emailRegistry', emailKey);

  const isBootstrappedSuperAdmin = normalizedEmail === SUPER_ADMIN_EMAIL.toLowerCase();

  const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      promise.then(
        (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        (err) => {
          clearTimeout(timer);
          reject(err);
        }
      );
    });

  let existingSnap;
  let loadedFromCache = false;
  let userDocLookupNetworkFailed = false;
  try {
    // Fast IndexedDB cache check first so returning users never wait on network/server stalls
    existingSnap = await withTimeout(getDocFromCache(userDocRef), 400, 'Firestore cache user read');
    if (existingSnap.exists()) {
      loadedFromCache = true;
    } else {
      throw new Error('User doc not in local cache');
    }
  } catch {
    try {
      existingSnap = await withTimeout(getDocFromServer(userDocRef), 2200, 'Firestore server user read');
    } catch {
      try {
        existingSnap = await withTimeout(getDoc(userDocRef), 1200, 'Firestore user read');
      } catch {
        userDocLookupNetworkFailed = true;
        const cachedLocal = getCachedVerifiedUserAccount(uid, firebaseUser.email);
        if (cachedLocal) {
          existingSnap = {
            exists: () => true,
            data: () => cachedLocal,
          };
        } else if (isBootstrappedSuperAdmin) {
          existingSnap = {
            exists: () => true,
            data: () => ({
              uid,
              displayName: firebaseUser.displayName || 'Super Admin',
              email: normalizedEmail,
              emailVerified: true,
              authProvider: 'google',
              role: 'SUPER_ADMIN',
              accountStatus: 'APPROVED',
              statusReason: 'Offline fallback mode',
              referralCode: generateReferralCode(uid),
              referredByCode: '',
              referralPoints: 1000,
              paperBalance: 50000,
              demoBalance: 0,
              liveBalance: 0,
              createdAt: new Date(),
              updatedAt: new Date(),
            }),
          };
        } else {
          existingSnap = {
            exists: () => false,
            data: () => undefined,
          };
        }
      }
    }
  }

  if (existingSnap.exists()) {
    const existingData = existingSnap.data() as FirebaseUserAccount;

    // Lazily ensure legacy APPROVED accounts also claim their /emailRegistry lock (non-blocking)
    if (existingData.accountStatus === 'APPROVED') {
      void (async () => {
        try {
          const lockSnap = await withTimeout(getDocFromServer(emailLockRef), 2000, 'Email lock check');
          if (!lockSnap.exists()) {
            await withTimeout(
              setDoc(emailLockRef, {
                emailKey,
                normalizedEmail,
                ownerUid: uid,
                approvedUid: uid,
                accountStatus: 'APPROVED',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }),
              2000,
              'Email lock backfill'
            );
          }
        } catch {
          // Ignore if another account already holds lock or network unavailable
        }
      })();
    }
    const syncSuperAdminRolesInBackground = async () => {
      let targetData = existingData;
      if (isBootstrappedSuperAdmin && loadedFromCache) {
        try {
          const serverSnap = await withTimeout(
            getDocFromServer(userDocRef),
            2200,
            'Super admin server verification'
          );
          if (!serverSnap.exists()) {
            const bootstrapPayload: FirebaseUserAccount = {
              uid,
              displayName:
                existingData.displayName || firebaseUser.displayName || 'Super Admin',
              email: firebaseUser.email!.slice(0, 160),
              emailVerified: true,
              authProvider:
                firebaseUser.providerData[0]?.providerId === 'google.com'
                  ? 'google'
                  : existingData.authProvider || 'google',
              role: 'SUPER_ADMIN',
              accountStatus: 'APPROVED',
              statusReason: existingData.statusReason || 'Bootstrapped Super Admin verified',
              referralCode: existingData.referralCode || generateReferralCode(uid),
              referredByCode: existingData.referredByCode || '',
              referralPoints: Number(existingData.referralPoints || 0),
              paperBalance: Number.isFinite(Number(existingData.paperBalance))
                ? Number(existingData.paperBalance)
                : 25000,
              demoBalance: Number.isFinite(Number(existingData.demoBalance))
                ? Number(existingData.demoBalance)
                : 0,
              liveBalance: Number.isFinite(Number(existingData.liveBalance))
                ? Number(existingData.liveBalance)
                : 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            await withTimeout(setDoc(userDocRef, bootstrapPayload), 2500, 'Super admin doc create');
            targetData = {
              ...bootstrapPayload,
              createdAt: existingData.createdAt || new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
          } else {
            targetData = serverSnap.data() as FirebaseUserAccount;
          }
        } catch {
          // Fall through to cached state check if offline/transient
        }
      }

      if (
        isBootstrappedSuperAdmin &&
        (targetData.role !== 'SUPER_ADMIN' ||
          targetData.accountStatus !== 'APPROVED' ||
          !targetData.emailVerified)
      ) {
        try {
          await withTimeout(
            updateDoc(userDocRef, {
              role: 'SUPER_ADMIN',
              accountStatus: 'APPROVED',
              emailVerified: true,
              statusReason: targetData.statusReason || 'Bootstrapped Super Admin verified',
              updatedAt: serverTimestamp(),
            }),
            2500,
            'Super admin role sync'
          );
          existingData.role = 'SUPER_ADMIN';
          existingData.accountStatus = 'APPROVED';
          existingData.emailVerified = true;
          saveCachedVerifiedUserAccount(existingData);
        } catch (error) {
          if (!isFirestoreTransientNetworkError(error)) {
            handleFirestoreError(error, OperationType.UPDATE, userPath);
          }
        }
      }

      if (isBootstrappedSuperAdmin) {
        try {
          const adminRef = doc(db, 'admins', uid);
          const adminSnap = await withTimeout(getDoc(adminRef), 2000, 'Admin doc read');
          if (!adminSnap.exists()) {
            await withTimeout(
              setDoc(adminRef, {
                uid,
                email: firebaseUser.email!.slice(0, 160),
                grantedBy: 'system_bootstrap',
                grantedAt: serverTimestamp(),
              }),
              2000,
              'Admin doc bootstrap'
            );
          }
        } catch {
          // ignore if already registered, timed out, or rules reject duplicate
        }
      }
    };

    if (loadedFromCache && isBootstrappedSuperAdmin) {
      // Never block UI startup on secondary admin doc verification when cached account is present
      void syncSuperAdminRolesInBackground().catch(() => {});
    } else if (isBootstrappedSuperAdmin) {
      await syncSuperAdminRolesInBackground();
    }

    clearPendingRegistration(firebaseUser.email);
    saveCachedVerifiedUserAccount(existingData);
    return existingData;
  }

  if (userDocLookupNetworkFailed && !isBootstrappedSuperAdmin) {
    throw new Error('Unable to verify account registration status with Firestore. Please check your connection and retry.');
  }

  // Enforce 1 registration per email via /emailRegistry/{emailKey}
  let existingLockSnap;
  try {
    existingLockSnap = await withTimeout(
      getDocFromServer(emailLockRef),
      2500,
      'Email uniqueness check'
    );
  } catch (err) {
    if (!isBootstrappedSuperAdmin) {
      throw err;
    }
  }

  if (existingLockSnap && existingLockSnap.exists()) {
    const lockData = existingLockSnap.data() as EmailRegistrationLockRecord;
    if (
      lockData.ownerUid !== uid ||
      lockData.accountStatus === 'DELETED' ||
      (lockData.approvedUid && lockData.approvedUid !== uid)
    ) {
      clearPendingRegistration(firebaseUser.email);
      throw new DuplicateEmailRegistrationError(
        lockData.accountStatus === 'DELETED'
          ? `Registration blocked for ${normalizedEmail}: this email was already registered and closed. Only one registration and one approval is permitted per email address.`
          : `Registration blocked for ${normalizedEmail}: an account is already registered under this email address. Only one registration and one approval is permitted per email.`,
        normalizedEmail
      );
    }
  }

  const pending = getStoredPendingRegistration(firebaseUser.email);
  const urlRef = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('ref') || '' : '';
  const rawRefCode = explicitReferralCode || pending.referredByCode || urlRef || '';
  const referredByCode = rawRefCode ? sanitizeReferralCode(rawRefCode) : '';
  const autoPaidTxId = pending.autoPaidTxId || '';

  const displayName = (pending.displayName || firebaseUser.displayName || normalizedEmail.split('@')[0] || 'Trader')
    .trim()
    .slice(0, 80);
  const email = normalizedEmail;
  const referralCode = generateReferralCode(uid);
  const providerId = firebaseUser.providerData[0]?.providerId === 'google.com' ? 'google' : 'password';

  const newAccountPayload: FirebaseUserAccount = {
    uid,
    displayName,
    email,
    emailVerified: true,
    authProvider: providerId,
    role: isBootstrappedSuperAdmin ? 'SUPER_ADMIN' : 'USER',
    accountStatus: isBootstrappedSuperAdmin ? 'APPROVED' : 'PENDING_APPROVAL',
    statusReason: autoPaidTxId ? `PendingAutoPay:${autoPaidTxId}` : '',
    referralCode,
    referredByCode: referredByCode.length >= 4 && referredByCode !== referralCode ? referredByCode : '',
    referralPoints: 0,
    paperBalance: 25000.0,
    demoBalance: 0,
    liveBalance: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    if (!existingLockSnap || !existingLockSnap.exists()) {
      batch.set(emailLockRef, {
        emailKey,
        normalizedEmail: email,
        ownerUid: uid,
        approvedUid: isBootstrappedSuperAdmin ? uid : '',
        accountStatus: isBootstrappedSuperAdmin ? 'APPROVED' : 'PENDING_APPROVAL',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(userDocRef, newAccountPayload);
    await batch.commit();
  } catch (error) {
    // Re-check if a concurrent write claimed the email lock first
    try {
      const raceLockSnap = await getDocFromServer(emailLockRef);
      if (raceLockSnap.exists()) {
        const raceData = raceLockSnap.data() as EmailRegistrationLockRecord;
        if (raceData.ownerUid !== uid || raceData.accountStatus === 'DELETED') {
          clearPendingRegistration(firebaseUser.email);
          throw new DuplicateEmailRegistrationError(
            `Only one registration and one approval is permitted per email address (${email}).`,
            email
          );
        }
      }
    } catch (innerErr) {
      if (innerErr instanceof DuplicateEmailRegistrationError) {
        throw innerErr;
      }
    }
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
  const createdAccount: FirebaseUserAccount = {
    ...newAccountPayload,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  saveCachedVerifiedUserAccount(createdAccount);
  return createdAccount;
}

export function subscribeToCurrentUser(
  uid: string,
  onData: (account: FirebaseUserAccount | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  let attemptedSuperAdminHeal = false;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists() && !snap.metadata.fromCache && !attemptedSuperAdminHeal) {
        const fbUser = auth.currentUser;
        if (
          fbUser &&
          fbUser.uid === uid &&
          fbUser.emailVerified &&
          fbUser.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()
        ) {
          attemptedSuperAdminHeal = true;
          void ensureUserDocument(fbUser).catch(() => {});
        }
      }
      const accountData = snap.exists() ? (snap.data() as FirebaseUserAccount) : null;
      if (accountData) {
        saveCachedVerifiedUserAccount(accountData);
      }
      onData(accountData);
    },
    (error) => {
      const isBootstrappedSuperAdmin =
        auth.currentUser?.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
      if (isBootstrappedSuperAdmin) {
        onData({
          uid,
          displayName: auth.currentUser?.displayName || 'Super Admin',
          email: auth.currentUser?.email || '',
          emailVerified: true,
          authProvider: 'google',
          role: 'SUPER_ADMIN',
          accountStatus: 'APPROVED',
          statusReason: 'Offline mode active',
          referralCode: generateReferralCode(uid),
          referredByCode: '',
          referralPoints: 100,
          paperBalance: 25000,
          demoBalance: 0,
          liveBalance: 0,
          createdAt: new Date() as any,
          updatedAt: new Date() as any,
        });
        return;
      }
      if (
        isFirestoreTransientNetworkError(error) ||
        error.message.includes('offline') ||
        error.message.includes('unavailable')
      ) {
        const cached = getCachedVerifiedUserAccount(uid, auth.currentUser?.email);
        if (cached) {
          onData(cached);
        }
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

export function subscribeToEmailLocks(
  onData: (locks: EmailRegistrationLockRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'emailRegistry';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: EmailRegistrationLockRecord[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as EmailRegistrationLockRecord);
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

export async function reconcileLegacyEmailLocks(users: FirebaseUserAccount[]): Promise<number> {
  if (!users || users.length === 0) return 0;
  let existingSnapshots;
  try {
    existingSnapshots = await getDocs(collection(db, 'emailRegistry'));
  } catch {
    return 0;
  }

  const lockedKeys = new Set<string>();
  existingSnapshots.forEach((snap) => lockedKeys.add(snap.id));

  const groups = new Map<string, FirebaseUserAccount[]>();
  for (const user of users) {
    const norm = normalizeEmailAddress(user.email);
    if (!norm) continue;
    const arr = groups.get(norm) || [];
    arr.push(user);
    groups.set(norm, arr);
  }

  let createdCount = 0;
  for (const [normEmail, groupUsers] of groups.entries()) {
    const emailKey = await computeEmailLockKey(normEmail);
    if (lockedKeys.has(emailKey)) continue;
    const primary = selectPrimaryUserForEmail(groupUsers);
    if (!primary) continue;

    try {
      await setDoc(doc(db, 'emailRegistry', emailKey), {
        emailKey,
        normalizedEmail: normEmail,
        ownerUid: sanitizeId(primary.uid),
        approvedUid: primary.accountStatus === 'APPROVED' ? sanitizeId(primary.uid) : '',
        accountStatus: primary.accountStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdCount += 1;
    } catch {
      // Ignore concurrent or race conflicts
    }
  }
  return createdCount;
}

export async function moderateUserAccount(params: {
  actor: FirebaseUserAccount;
  targetUser: FirebaseUserAccount;
  action: 'APPROVED' | 'SUSPENDED' | 'DEACTIVATED' | 'BLOCKED';
  reason: string;
  allUsers?: FirebaseUserAccount[];
}): Promise<void> {
  const cleanTargetUid = sanitizeId(params.targetUser.uid);
  const cleanReason = params.reason.trim().slice(0, 300);
  const userPath = `users/${cleanTargetUid}`;
  const cleanEmail = normalizeEmailAddress(params.targetUser.email);
  const emailKey = await computeEmailLockKey(cleanEmail);
  const emailLockRef = doc(db, 'emailRegistry', emailKey);

  let lockSnap;
  try {
    lockSnap = await getDocFromServer(emailLockRef);
  } catch {
    lockSnap = await getDoc(emailLockRef);
  }

  const lockData = lockSnap.exists() ? (lockSnap.data() as EmailRegistrationLockRecord) : null;

  if (params.action === 'APPROVED' && cleanEmail !== SUPER_ADMIN_EMAIL.toLowerCase()) {
    if (lockData) {
      if (lockData.approvedUid && lockData.approvedUid !== cleanTargetUid) {
        throw new Error(
          `Only one approval per email is allowed. ${cleanEmail} is already approved under UID ${lockData.approvedUid}.`
        );
      }
      if (lockData.accountStatus === 'DELETED') {
        throw new Error(
          `Cannot approve ${cleanEmail}: this email registration was previously deleted and locked.`
        );
      }
      if (lockData.ownerUid !== cleanTargetUid) {
        throw new Error(
          `Duplicate registration blocked: ${cleanEmail} is already registered to primary UID ${lockData.ownerUid}. Delete duplicate accounts before approving.`
        );
      }
    }

    if (params.allUsers && params.allUsers.length > 0) {
      const conflicts = evaluateEmailApprovalEligibility(
        params.allUsers,
        lockData ? [lockData] : []
      );
      const decision = conflicts[cleanTargetUid];
      if (decision && !decision.allowedToApprove) {
        throw new Error(decision.blockReasonEn);
      }
    }
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', cleanTargetUid), {
      accountStatus: params.action as AccountStatus,
      statusReason: cleanReason,
      updatedAt: serverTimestamp(),
    });

    if (lockData) {
      if (lockData.ownerUid === cleanTargetUid) {
        batch.update(emailLockRef, {
          approvedUid: params.action === 'APPROVED' ? cleanTargetUid : lockData.approvedUid,
          accountStatus: params.action as AccountStatus,
          updatedAt: serverTimestamp(),
        });
      }
    } else if (params.action === 'APPROVED' || params.allUsers?.filter((u) => normalizeEmailAddress(u.email) === cleanEmail).length === 1) {
      batch.set(emailLockRef, {
        emailKey,
        normalizedEmail: cleanEmail,
        ownerUid: cleanTargetUid,
        approvedUid: params.action === 'APPROVED' ? cleanTargetUid : '',
        accountStatus: params.action as AccountStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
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

export async function deleteUserAccount(params: {
  actor: FirebaseUserAccount;
  targetUser: FirebaseUserAccount;
  reason: string;
  remainingSameEmailUsers?: FirebaseUserAccount[];
  releaseEmailLock?: boolean;
}): Promise<void> {
  const cleanTargetUid = sanitizeId(params.targetUser.uid);
  const cleanActorUid = sanitizeId(params.actor.uid);
  const cleanReason = params.reason.trim().slice(0, 300);
  const userPath = `users/${cleanTargetUid}`;
  const cleanEmail = normalizeEmailAddress(params.targetUser.email);
  const emailKey = await computeEmailLockKey(cleanEmail);
  const emailLockRef = doc(db, 'emailRegistry', emailKey);

  if (cleanTargetUid === cleanActorUid) {
    throw new Error('Super Admin cannot delete their own account.');
  }

  if (params.targetUser.role === 'SUPER_ADMIN') {
    try {
      await deleteDoc(doc(db, 'admins', cleanTargetUid));
    } catch {
      // Only Bootstrapped Super Admin may delete from admins/; continue user deletion cleanly.
    }
  }

  let lockSnap;
  try {
    lockSnap = await getDocFromServer(emailLockRef);
  } catch {
    lockSnap = await getDoc(emailLockRef);
  }
  const lockData = lockSnap.exists() ? (lockSnap.data() as EmailRegistrationLockRecord) : null;
  const remainingPrimary = selectPrimaryUserForEmail(
    (params.remainingSameEmailUsers || []).filter((u) => sanitizeId(u.uid) !== cleanTargetUid)
  );

  try {
    const batch = writeBatch(db);
    if (lockData) {
      if (lockData.ownerUid === cleanTargetUid) {
        const canRelease =
          Boolean(params.releaseEmailLock) &&
          !lockData.approvedUid &&
          params.targetUser.accountStatus !== 'BLOCKED' &&
          !remainingPrimary;
        if (canRelease) {
          batch.delete(emailLockRef);
        } else {
          batch.update(emailLockRef, {
            accountStatus: 'DELETED',
            updatedAt: serverTimestamp(),
          });
        }
      }
      // If lockData.ownerUid !== cleanTargetUid, we are deleting a duplicate record; keep primary lock intact.
    } else if (remainingPrimary) {
      batch.set(emailLockRef, {
        emailKey,
        normalizedEmail: cleanEmail,
        ownerUid: sanitizeId(remainingPrimary.uid),
        approvedUid: remainingPrimary.accountStatus === 'APPROVED' ? sanitizeId(remainingPrimary.uid) : '',
        accountStatus: remainingPrimary.accountStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (!params.releaseEmailLock || params.targetUser.accountStatus === 'BLOCKED') {
      batch.set(emailLockRef, {
        emailKey,
        normalizedEmail: cleanEmail,
        ownerUid: cleanTargetUid,
        approvedUid: params.targetUser.accountStatus === 'APPROVED' ? cleanTargetUid : '',
        accountStatus: 'DELETED',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.delete(doc(db, 'users', cleanTargetUid));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, userPath);
  }

  const logId = sanitizeId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const logPath = `auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      logId,
      actorUid: cleanActorUid,
      actorEmail: params.actor.email.slice(0, 160),
      targetUid: cleanTargetUid,
      targetEmail: params.targetUser.email.slice(0, 160),
      action: 'DELETED',
      reason: cleanReason || 'Account deleted by Super Admin',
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
