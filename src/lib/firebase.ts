import {getApp, getApps, initializeApp} from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  initializeFirestore,
  limit,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {StudentProfile} from '../types/app';
import {getBadgeProgress} from './gamification';
import {todayDateString} from './storage';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  },
  firebaseConfig.firestoreDatabaseId,
);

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
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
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

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export interface LeaderboardEntry {
  uid: string;
  name: string;
  class: string;
  grade: number;
  points: number;
  streak: number;
  badge: string;
  lastLoginDate: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeLeaderboardPayload(profile: StudentProfile, uid: string) {
  const grade = Math.min(12, Math.max(1, Math.round(Number(profile.grade) || 1)));
  const points = Math.min(1_000_000, Math.max(0, Math.round(Number(profile.points) || 0)));
  const streak = Math.min(10_000, Math.max(0, Math.round(Number(profile.streak) || 1)));
  const cleanName = (profile.name || 'Student').trim().slice(0, 60) || 'Student';
  const badgeName = getBadgeProgress(grade, points).current.name.slice(0, 40);
  const lastLoginDate = DATE_RE.test(profile.lastLoginDate || '')
    ? profile.lastLoginDate
    : todayDateString();

  return {
    uid,
    name: cleanName,
    class: `Class ${grade}`,
    grade,
    points,
    streak,
    badge: badgeName,
    lastLoginDate,
  };
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({prompt: 'select_account'});
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

export async function syncStudentToLeaderboard(
  profile: StudentProfile,
  user: User,
): Promise<{points: number; streak: number}> {
  const uid = user.uid;
  const docPath = `leaderboard/${uid}`;
  const docRef = doc(db, 'leaderboard', uid);
  const basePayload = sanitizeLeaderboardPayload(profile, uid);

  let existingPoints = 0;
  let existingStreak = 0;
  let existsOnServer = false;

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      existsOnServer = true;
      const data = snap.data();
      if (typeof data.points === 'number') existingPoints = data.points;
      if (typeof data.streak === 'number') existingStreak = data.streak;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  const mergedPoints = Math.min(1_000_000, Math.max(basePayload.points, existingPoints));
  const mergedStreak = Math.min(10_000, Math.max(basePayload.streak, existingStreak));
  const mergedBadge = getBadgeProgress(basePayload.grade, mergedPoints).current.name.slice(0, 40);

  if (!existsOnServer) {
    try {
      await setDoc(docRef, {
        ...basePayload,
        points: mergedPoints,
        streak: mergedStreak,
        badge: mergedBadge,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  } else {
    try {
      await updateDoc(docRef, {
        name: basePayload.name,
        class: basePayload.class,
        grade: basePayload.grade,
        points: mergedPoints,
        streak: mergedStreak,
        badge: mergedBadge,
        lastLoginDate: basePayload.lastLoginDate,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  return {points: mergedPoints, streak: mergedStreak};
}

export function subscribeClassLeaderboard(
  grade: number,
  onUpdate: (entries: LeaderboardEntry[]) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const safeGrade = Math.min(12, Math.max(1, Math.round(Number(grade) || 1)));
  const classLabel = `Class ${safeGrade}`;
  const path = 'leaderboard';

  const q = query(
    collection(db, path),
    where('class', '==', classLabel),
    limit(100),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const entries: LeaderboardEntry[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          uid: typeof data.uid === 'string' ? data.uid : d.id,
          name: typeof data.name === 'string' ? data.name : 'Student',
          class: typeof data.class === 'string' ? data.class : classLabel,
          grade: typeof data.grade === 'number' ? data.grade : safeGrade,
          points: typeof data.points === 'number' ? data.points : 0,
          streak: typeof data.streak === 'number' ? data.streak : 0,
          badge: typeof data.badge === 'string' ? data.badge : '',
          lastLoginDate: typeof data.lastLoginDate === 'string' ? data.lastLoginDate : '',
        };
      });

      // Rank strictly by Total Points (desc), Daily Streak (desc) tie-breaker
      entries.sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.streak !== a.streak) return b.streak - a.streak;
        return a.name.localeCompare(b.name);
      });

      onUpdate(entries);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    },
  );
}
