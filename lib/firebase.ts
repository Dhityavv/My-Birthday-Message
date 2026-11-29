"use client";

import { initializeApp, getApps, getApp } from "firebase/app";
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocFromServer,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  increment,
  type Timestamp,
  type Unsubscribe,
} from "firebase/firestore";
import firebaseConfig from "@/firebase-applet-config.json";
import type { BirthdayWish } from "./types";

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
// Persist auth session in the browser so refresh keeps the owner logged in.
setPersistence(auth, browserLocalPersistence).catch(() => {});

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
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionTested) return true;
  try {
    await getDocFromServer(doc(db, "test", "connection"));
    connectionTested = true;
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("the client is offline")
    ) {
      console.error(
        "Koneksi Firebase offline. Mohon periksa konfigurasi Firebase Anda."
      );
      // Allow retry on next call instead of permanently marking as tested.
      return false;
    }
    connectionTested = true;
    return true;
  }
}

function generateSafeWishId(): string {
  // Prefer cryptographically strong, collision-resistant IDs when available.
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `wish_${crypto.randomUUID()}`;
    }
  } catch {
    // Fall through to legacy generator
  }
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `wish_${ts}_${rand}`;
}

export function subscribeToAllWishes(
  onData: (wishes: BirthdayWish[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const wishesRef = collection(db, "wishes");
  return onSnapshot(
    wishesRef,
    (snapshot) => {
      const items: BirthdayWish[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const createdAtTs = d.createdAt as Timestamp | null | undefined;
        const createdAtMs =
          createdAtTs && typeof createdAtTs.toMillis === "function"
            ? createdAtTs.toMillis()
            : Date.now();
        return {
          id: docSnap.id,
          senderName: String(d.senderName ?? "Teman Dhitya"),
          relation: String(d.relation ?? ""),
          message: String(d.message ?? ""),
          emoji: String(d.emoji ?? "🎁"),
          giftModelIndex:
            typeof d.giftModelIndex === "number" &&
            d.giftModelIndex >= 0 &&
            d.giftModelIndex <= 9
              ? Math.floor(d.giftModelIndex)
              : 0,
          likes: typeof d.likes === "number" ? d.likes : 0,
          isPublic: Boolean(d.isPublic),
          createdAtMs,
          adminReply: typeof d.adminReply === "string" ? d.adminReply : null,
          repliedAtMs:
            d.repliedAt && typeof d.repliedAt.toMillis === "function"
              ? d.repliedAt.toMillis()
              : null,
        };
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, "wishes");
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeToPublicWishes(
  onData: (wishes: BirthdayWish[], addedWishes: BirthdayWish[], isFirstLoad: boolean) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const wishesRef = collection(db, "wishes");
  const q = query(wishesRef, where("isPublic", "==", true));
  let isFirst = true;

  return onSnapshot(
    q,
    (snapshot) => {
      const items: BirthdayWish[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const createdAtTs = d.createdAt as Timestamp | null | undefined;
        const createdAtMs =
          createdAtTs && typeof createdAtTs.toMillis === "function"
            ? createdAtTs.toMillis()
            : Date.now();
        return {
          id: docSnap.id,
          senderName: String(d.senderName ?? "Teman Dhitya"),
          relation: String(d.relation ?? ""),
          message: String(d.message ?? ""),
          emoji: String(d.emoji ?? "🎁"),
          giftModelIndex:
            typeof d.giftModelIndex === "number" &&
            d.giftModelIndex >= 0 &&
            d.giftModelIndex <= 9
              ? Math.floor(d.giftModelIndex)
              : 0,
          likes: typeof d.likes === "number" ? d.likes : 0,
          isPublic: Boolean(d.isPublic),
          createdAtMs,
          adminReply: typeof d.adminReply === "string" ? d.adminReply : null,
          repliedAtMs:
            d.repliedAt && typeof d.repliedAt.toMillis === "function"
              ? d.repliedAt.toMillis()
              : null,
        };
      });

      // Sort newest first deterministically on client (avoids needing composite index)
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);

      const added: BirthdayWish[] = [];
      if (!isFirst) {
        snapshot.docChanges().forEach((change) => {
          if (change.type === "added") {
            const match = items.find((item) => item.id === change.doc.id);
            if (match) added.push(match);
          }
        });
      }

      const firstLoadFlag = isFirst;
      isFirst = false;
      onData(items, added, firstLoadFlag);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, "wishes");
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export interface CreateWishInput {
  senderName: string;
  relation: string;
  message: string;
  emoji: string;
  giftModelIndex: number;
}

export async function createBirthdayWish(
  input: CreateWishInput
): Promise<BirthdayWish> {
  const senderName = input.senderName.trim().slice(0, 40);
  const relation = input.relation.trim().slice(0, 30);
  const message = input.message.trim().slice(0, 300);
  const emoji = (input.emoji.trim() || "🎁").slice(0, 8);
  const giftModelIndex = Math.max(0, Math.min(9, Math.floor(input.giftModelIndex)));

  if (!senderName || !message) {
    throw new Error("Nama dan ucapan wajib diisi.");
  }

  const wishId = generateSafeWishId();
  const path = `wishes/${wishId}`;

  try {
    await setDoc(doc(db, "wishes", wishId), {
      senderName,
      relation,
      message,
      emoji,
      giftModelIndex,
      likes: 0,
      isPublic: true,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: wishId,
    senderName,
    relation,
    message,
    emoji,
    giftModelIndex,
    likes: 0,
    isPublic: true,
    createdAtMs: Date.now(),
  };
}

export async function incrementWishLike(wishId: string): Promise<void> {
  const path = `wishes/${wishId}`;
  try {
    await updateDoc(doc(db, "wishes", wishId), {
      likes: increment(1),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function replyToWish(
  wishId: string,
  replyText: string
): Promise<void> {
  const path = `wishes/${wishId}`;
  try {
    await updateDoc(doc(db, "wishes", wishId), {
      adminReply: replyText.trim().slice(0, 500),
      repliedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setWishVisibility(
  wishId: string,
  isPublic: boolean
): Promise<void> {
  const path = `wishes/${wishId}`;
  try {
    await updateDoc(doc(db, "wishes", wishId), { isPublic });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWishAsAdmin(wishId: string): Promise<void> {
  const path = `wishes/${wishId}`;
  try {
    await deleteDoc(doc(db, "wishes", wishId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function signInOwnerWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutOwner(): Promise<void> {
  await signOut(auth);
}
