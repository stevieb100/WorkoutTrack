import { db } from './firebase-config.js';
import {
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  addDoc,
  query,
  orderBy
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const LOCAL_KEY = 'workouttrack_local_v1';

const DEFAULT_DATA = {
  exercises: [
    { id: 'squat', name: 'Barbell Squat', routine: 'A', sets: 5, reps: 5, weight: 40, increment: 2.5 },
    { id: 'bench', name: 'Bench Press', routine: 'A', sets: 5, reps: 5, weight: 30, increment: 2.5 },
    { id: 'row', name: 'Barbell Row', routine: 'A', sets: 5, reps: 5, weight: 30, increment: 2.5 },
    { id: 'ohp', name: 'Overhead Press', routine: 'B', sets: 5, reps: 5, weight: 25, increment: 2.5 },
    { id: 'deadlift', name: 'Deadlift', routine: 'B', sets: 1, reps: 5, weight: 50, increment: 5.0 }
  ],
  history: [],
  nextRoutine: 'A'
};

function readLocal() {
  const raw = localStorage.getItem(LOCAL_KEY);
  return raw ? JSON.parse(raw) : structuredClone(DEFAULT_DATA);
}

function writeLocal(state) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
}

export async function loadUserState(uid) {
  const local = readLocal();
  if (!uid) return local;

  const profileRef = doc(db, 'users', uid);
  const snap = await getDoc(profileRef);

  if (snap.exists()) {
    const remote = snap.data();
    const histSnap = await getDocs(query(collection(db, 'users', uid, 'history'), orderBy('timestamp', 'desc')));
    const history = histSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const merged = {
      exercises: remote.exercises || local.exercises,
      nextRoutine: remote.nextRoutine || local.nextRoutine,
      history
    };
    writeLocal(merged);
    return merged;
  }

  await setDoc(profileRef, {
    exercises: local.exercises,
    nextRoutine: local.nextRoutine
  });
  return local;
}

export async function saveExercisesAndRoutine(uid, exercises, nextRoutine, history) {
  writeLocal({ exercises, nextRoutine, history });
  if (!uid) return;
  await setDoc(doc(db, 'users', uid), { exercises, nextRoutine }, { merge: true });
}

export async function logWorkoutSession(uid, session, exercises, nextRoutine, history) {
  const updatedHistory = [session, ...history];
  writeLocal({ exercises, nextRoutine, history: updatedHistory });
  if (!uid) return updatedHistory;

  await addDoc(collection(db, 'users', uid, 'history'), session);
  await setDoc(doc(db, 'users', uid), { exercises, nextRoutine }, { merge: true });
  return updatedHistory;
}
