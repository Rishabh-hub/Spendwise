/**
 * Lazy Firebase Modular SDK Initializer
 * Loads Firebase v10 SDKs only when firebase-config.js is configured,
 * allowing Local Demo Mode to run with zero network dependencies.
 */

import { firebaseConfig, isFirebaseConfigured } from './firebase-config.js';

let cachedContext = null;

const FIREBASE_VERSION = '10.12.2';

/**
 * Initializes Firebase Auth & Firestore if configured.
 * @returns {Promise<{configured: boolean, app: any, auth: any, db: any, fb: any}>}
 */
export async function initFirebase() {
  if (cachedContext) return cachedContext;

  if (!isFirebaseConfigured()) {
    cachedContext = {
      configured: false,
      app: null,
      auth: null,
      db: null,
      fb: null
    };
    return cachedContext;
  }

  try {
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`)
    ]);

    const app = appMod.getApps().length
      ? appMod.getApp()
      : appMod.initializeApp(firebaseConfig);

    const auth = authMod.getAuth(app);
    const db = fsMod.getFirestore(app);

    cachedContext = {
      configured: true,
      app,
      auth,
      db,
      fb: {
        // Auth functions
        createUserWithEmailAndPassword: authMod.createUserWithEmailAndPassword,
        signInWithEmailAndPassword: authMod.signInWithEmailAndPassword,
        signOut: authMod.signOut,
        sendPasswordResetEmail: authMod.sendPasswordResetEmail,
        onAuthStateChanged: authMod.onAuthStateChanged,
        updateProfile: authMod.updateProfile,
        deleteUser: authMod.deleteUser,
        // Firestore functions
        doc: fsMod.doc,
        getDoc: fsMod.getDoc,
        setDoc: fsMod.setDoc,
        updateDoc: fsMod.updateDoc,
        deleteDoc: fsMod.deleteDoc,
        runTransaction: fsMod.runTransaction,
        serverTimestamp: fsMod.serverTimestamp
      }
    };
    return cachedContext;
  } catch (err) {
    console.error('Failed to initialize Firebase SDK:', err);
    throw new Error('Could not load Firebase SDK. Check your internet connection and firebase-config.js.');
  }
}
