import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyAN9N6xkK8kk8uQ4TZq47SEMjipWtoGgIE',
  authDomain: 'workouttrack-37396.firebaseapp.com',
  projectId: 'workouttrack-37396',
  storageBucket: 'workouttrack-37396.firebasestorage.app',
  messagingSenderId: '742005275075',
  appId: '1:742005275075:web:d31bb4dd3b18d71b16e576'
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
});
