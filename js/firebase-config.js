/**
 * Firebase Configuration for SpendWise
 * ---------------------------------------------------------------------------
 * Replace the placeholder strings below with your Firebase Web App credentials
 * from Firebase Console -> Project Settings -> Your Apps -> SDK setup.
 *
 * NOTE: Never put Firebase Admin SDK / service-account private keys here.
 * Client web config keys are safe for browser apps when protected by
 * Firestore Security Rules (see firestore.rules).
 *
 * When left as placeholders, SpendWise automatically runs in Local Demo Mode
 * using browser localStorage.
 */

export const firebaseConfig = {
  apiKey: 'YOUR_FIREBASE_API_KEY',
  authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT_ID.appspot.com',
  messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
  appId: 'YOUR_FIREBASE_APP_ID'
};

/**
 * Checks whether real Firebase project credentials have been configured.
 * @returns {boolean}
 */
export function isFirebaseConfigured() {
  const required = ['apiKey', 'authDomain', 'projectId', 'appId'];
  return required.every((key) => {
    const val = firebaseConfig[key];
    return typeof val === 'string' && val.trim() !== '' && !val.startsWith('YOUR_');
  });
}
