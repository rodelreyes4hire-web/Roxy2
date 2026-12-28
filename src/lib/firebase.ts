import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from "firebase/firestore";

import firebaseConfig from "../../firebase-applet-config.json";

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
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

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let connectionTested = false;

export function isFirebaseConfigured(): boolean {
  return Boolean(
    firebaseConfig &&
    typeof firebaseConfig.apiKey === "string" &&
    firebaseConfig.apiKey.length > 0 &&
    typeof firebaseConfig.projectId === "string" &&
    firebaseConfig.projectId.length > 0 &&
    firebaseConfig.projectId !== "remixed-project-id",
  );
}

function getFirebaseApp(): FirebaseApp {
  if (cachedApp) return cachedApp;
  const existing = getApps();
  cachedApp = existing.length > 0 ? existing[0]! : initializeApp(firebaseConfig);
  return cachedApp;
}

export function getFirebaseAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  cachedAuth = getAuth(getFirebaseApp());
  return cachedAuth;
}

export function getFirebaseDb(): Firestore {
  if (cachedDb) return cachedDb;
  const app = getFirebaseApp();
  cachedDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  return cachedDb;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const auth = typeof window !== "undefined" && isFirebaseConfigured() ? getFirebaseAuth() : null;
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<void> {
  if (typeof window === "undefined" || connectionTested || !isFirebaseConfigured()) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(getFirebaseDb(), "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

export async function recordAdminGoogleProfile(user: User): Promise<void> {
  if (typeof window === "undefined" || !isFirebaseConfigured()) return;
  const email = user.email?.trim() ?? "";
  if (!user.uid || !email || !user.emailVerified) return;

  const path = `admins/${user.uid}`;
  const db = getFirebaseDb();
  const ref = doc(db, "admins", user.uid);
  const safeDisplayName = (user.displayName?.trim() || email.split("@")[0] || "Admin").slice(
    0,
    120,
  );

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        displayName: safeDisplayName,
        lastLoginAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: user.uid,
        email: email.slice(0, 254),
        displayName: safeDisplayName,
        role: "admin",
        createdAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function signInWithGooglePopup(): Promise<
  { ok: true; idToken: string; user: User } | { ok: false; cancelled?: boolean; reason: string }
> {
  if (typeof window === "undefined" || !isFirebaseConfigured()) {
    return { ok: false, reason: "Google sign-in is not configured yet." };
  }
  try {
    const auth = getFirebaseAuth();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const credential = await signInWithPopup(auth, provider);
    const idToken = await credential.user.getIdToken(true);
    return { ok: true, idToken, user: credential.user };
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? String((error as { code?: unknown }).code)
        : "";
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      return { ok: false, cancelled: true, reason: "Google sign-in was cancelled." };
    }
    if (code === "auth/popup-blocked") {
      return {
        ok: false,
        reason: "Pop-up was blocked by your browser. Please allow pop-ups and try again.",
      };
    }
    if (code === "auth/unauthorized-domain") {
      return {
        ok: false,
        reason:
          "This domain is not yet authorized in Firebase Authentication. Add this domain under Firebase Console → Authentication → Settings → Authorized domains.",
      };
    }
    return {
      ok: false,
      reason:
        error instanceof Error && error.message
          ? error.message
          : "Could not sign in with Google. Please try again.",
    };
  }
}

export async function signOutFirebase(): Promise<void> {
  if (typeof window === "undefined" || !isFirebaseConfigured()) return;
  try {
    await signOut(getFirebaseAuth());
  } catch {
    // Ignore sign-out errors if no active Firebase session
  }
}
