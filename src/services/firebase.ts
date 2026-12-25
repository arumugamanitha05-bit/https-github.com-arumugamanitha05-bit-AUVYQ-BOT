import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  Firestore,
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  setLogLevel,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Suppress transient @firebase/firestore internal SDK retry logs when device goes offline
// (Real permission/validation errors continue to be logged and thrown by handleFirestoreError)
setLogLevel('silent');

function initFirestoreClient(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          localCache: memoryLocalCache(),
          experimentalAutoDetectLongPolling: true,
        },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }
}

export const db = initFirestoreClient();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function isFirestoreTransientNetworkError(error: unknown): boolean {
  if (!error) return false;
  const code = (error as { code?: string })?.code || '';
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown })?.message === 'string'
        ? (error as { message: string }).message
        : String(error);
  const msg = rawMessage.toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'cancelled' ||
    code === 'auth/network-request-failed' ||
    (code === 'unknown' && (msg.includes('network') || msg.includes('auth token'))) ||
    msg.includes('client is offline') ||
    msg.includes('unavailable') ||
    msg.includes('fetching auth token failed') ||
    msg.includes('network-request-failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes('missing stream token')
  );
}

let connectionCheckInFlight = false;

async function verifyAuthTokenIfSignedIn(): Promise<boolean> {
  if (!auth.currentUser) return true;
  try {
    await auth.currentUser.getIdToken(false);
    return true;
  } catch (err) {
    if (isFirestoreTransientNetworkError(err)) {
      return false;
    }
    return true;
  }
}

async function testConnection() {
  if (connectionCheckInFlight) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }

  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.visibilityState === 'visible') {
          void testConnection();
        }
      },
      { once: true }
    );
    return;
  }

  connectionCheckInFlight = true;
  try {
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady().catch(() => {});
    }
    const tokenHealthy = await verifyAuthTokenIfSignedIn();
    if (!tokenHealthy) {
      return;
    }
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      isFirestoreTransientNetworkError(error) &&
      (!firebaseConfig.projectId || firebaseConfig.projectId === 'remixed-project-id')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  } finally {
    connectionCheckInFlight = false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void testConnection();
  });
  setTimeout(() => {
    void testConnection();
  }, 5000);
}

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
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function getOptionalFirebaseAuthHeaders(): Promise<Record<string, string>> {
  try {
    if (typeof auth.authStateReady === 'function') {
      await Promise.race([
        auth.authStateReady().catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 2000)),
      ]);
    }
    const token = await auth.currentUser?.getIdToken(false);
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export { app };

