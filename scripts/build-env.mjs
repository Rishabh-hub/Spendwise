/**
 * Build-time environment variable injector for Vercel static deployments.
 * When FIREBASE_API_KEY, FIREBASE_AUTH_DOMAIN, FIREBASE_PROJECT_ID, and
 * FIREBASE_APP_ID are set in Vercel Environment Variables, writes js/firebase-config.js
 * during deployment so real project credentials never have to be committed to Git.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const targetPath = path.resolve(__dirname, '..', 'js', 'firebase-config.js');

const apiKey = process.env.FIREBASE_API_KEY?.trim();
const authDomain = process.env.FIREBASE_AUTH_DOMAIN?.trim();
const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
const storageBucket = process.env.FIREBASE_STORAGE_BUCKET?.trim() || (projectId ? `${projectId}.firebasestorage.app` : '');
const messagingSenderId = process.env.FIREBASE_MESSAGING_SENDER_ID?.trim() || '';
const appId = process.env.FIREBASE_APP_ID?.trim();

if (!apiKey || !authDomain || !projectId || !appId) {
  console.log('[SpendWise build] FIREBASE_* env vars not set; keeping existing js/firebase-config.js.');
  process.exit(0);
}

const content = `/**
 * Firebase Configuration for SpendWise (Generated at build time from environment variables)
 */

export const firebaseConfig = {
  apiKey: ${JSON.stringify(apiKey)},
  authDomain: ${JSON.stringify(authDomain)},
  projectId: ${JSON.stringify(projectId)},
  storageBucket: ${JSON.stringify(storageBucket)},
  messagingSenderId: ${JSON.stringify(messagingSenderId)},
  appId: ${JSON.stringify(appId)}
};

export function isFirebaseConfigured() {
  const required = ['apiKey', 'authDomain', 'projectId', 'appId'];
  return required.every((key) => {
    const val = firebaseConfig[key];
    return typeof val === 'string' && val.trim() !== '' && !val.startsWith('YOUR_');
  });
}
`;

fs.writeFileSync(targetPath, content, 'utf8');
console.log('[SpendWise build] Generated js/firebase-config.js from environment variables.');
