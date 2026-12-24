import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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

export function parseFriendlyError(error: unknown): string {
  if (error instanceof Error) {
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error?.includes('Missing or insufficient permissions')) {
        return "Ruxsat yetarli emas. Faqat do'kon boshqaruvchisi bu amalni bajara oladi.";
      }
      if (parsed?.error?.includes('Quota exceeded')) {
        return "Kunlik bepul baza limiti tugadi. Ertaga qayta tiklanadi.";
      }
      if (parsed?.error) return parsed.error;
    } catch {
      // plain error string
    }
    if (error.message.includes('Missing or insufficient permissions')) {
      return "Ruxsat yetarli emas. Faqat do'kon boshqaruvchisi bu amalni bajara oladi.";
    }
    if (error.message.includes('auth/popup-closed-by-user')) {
      return "Google kirish oynasi yopildi.";
    }
    if (error.message.includes('auth/popup-blocked')) {
      return "Brauzer kirish oynasini blokladi. Ruxsat berib qayta urinib ko'ring.";
    }
    return error.message;
  }
  return "Kutilmagan xatolik yuz berdi. Qayta urinib ko'ring.";
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Firebase ulanish xatosi: sozlamalarni tekshiring.");
    }
  }
}

void testConnection();
