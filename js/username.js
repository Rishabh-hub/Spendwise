/**
 * Username Validation, Normalization & Atomic Reservation
 * Rules:
 * - 3 to 20 characters
 * - Letters, numbers, and underscores only (^[a-zA-Z0-9_]{3,20}$)
 * - Case-insensitive uniqueness (stored normalized in lowercase)
 * - Transactional reservation in Firestore: usernames/{normalizedUsername}
 */

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
const LOCAL_USERS_KEY = 'spendwise_local_users_v1';

/**
 * Normalize username to trimmed lowercase.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeUsername(raw) {
  return String(raw || '').trim().replace(/^@/, '').toLowerCase();
}

/**
 * Validate username format.
 * @param {string} raw
 * @returns {{valid: boolean, normalized: string, error: string}}
 */
export function validateUsername(raw) {
  const cleaned = String(raw || '').trim().replace(/^@/, '');
  const normalized = cleaned.toLowerCase();

  if (!cleaned) {
    return { valid: false, normalized, error: 'Username is required.' };
  }
  if (cleaned.length < 3 || cleaned.length > 20) {
    return { valid: false, normalized, error: 'Username must be 3 to 20 characters long.' };
  }
  if (!USERNAME_REGEX.test(cleaned)) {
    return { valid: false, normalized, error: 'Only letters, numbers, and underscores (_) are allowed.' };
  }
  return { valid: true, normalized, error: '' };
}

/**
 * Format username with @ prefix.
 * @param {string} username
 * @returns {string}
 */
export function formatHandle(username) {
  const normalized = normalizeUsername(username);
  return normalized ? `@${normalized}` : '@student';
}

/**
 * Read local demo user directory from localStorage.
 * @returns {Array<object>}
 */
export function getLocalUserDirectory() {
  try {
    const raw = localStorage.getItem(LOCAL_USERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Persist local demo user directory.
 * @param {Array<object>} users
 */
export function saveLocalUserDirectory(users) {
  localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
}

/**
 * Check if a normalized username is available.
 * @param {string} rawUsername
 * @param {object} firebaseCtx
 * @param {string} [excludeUid]
 * @returns {Promise<{available: boolean, normalized: string, localOnly: boolean, error?: string}>}
 */
export async function checkUsernameAvailability(rawUsername, firebaseCtx, excludeUid = '') {
  const check = validateUsername(rawUsername);
  if (!check.valid) {
    return { available: false, normalized: check.normalized, localOnly: !firebaseCtx?.configured, error: check.error };
  }

  if (firebaseCtx?.configured) {
    const { db, fb } = firebaseCtx;
    const unameRef = fb.doc(db, 'usernames', check.normalized);
    const snap = await fb.getDoc(unameRef);
    const takenByOther = snap.exists() && snap.data()?.uid !== excludeUid;
    return {
      available: !takenByOther,
      normalized: check.normalized,
      localOnly: false,
      error: takenByOther ? `@${check.normalized} is already taken.` : ''
    };
  }

  // Local Demo Mode check (explicitly scoped to local browser)
  const localUsers = getLocalUserDirectory();
  const conflict = localUsers.some(
    (u) => u.normalizedUsername === check.normalized && u.uid !== excludeUid
  );
  return {
    available: !conflict,
    normalized: check.normalized,
    localOnly: true,
    error: conflict ? `@${check.normalized} already exists in this browser's local demo profiles.` : ''
  };
}

/**
 * Atomically reserve a username and create the user's Firestore profile document
 * inside a single Firestore transaction so concurrent signups cannot collide.
 * @param {string} uid
 * @param {string} normalizedUsername
 * @param {object} profilePayload
 * @param {object} firebaseCtx
 */
export async function reserveUsernameTransaction(uid, normalizedUsername, profilePayload, firebaseCtx) {
  const { db, fb } = firebaseCtx;
  const unameRef = fb.doc(db, 'usernames', normalizedUsername);
  const userRef = fb.doc(db, 'users', uid);
  const profileDataRef = fb.doc(db, 'users', uid, 'data', 'profile');

  await fb.runTransaction(db, async (tx) => {
    const unameSnap = await tx.get(unameRef);
    if (unameSnap.exists()) {
      const err = new Error(`Username @${normalizedUsername} is already taken.`);
      err.code = 'USERNAME_TAKEN';
      throw err;
    }

    tx.set(unameRef, {
      uid,
      createdAt: fb.serverTimestamp()
    });

    const fullUserDoc = {
      ...profilePayload,
      username: normalizedUsername,
      normalizedUsername,
      createdAt: fb.serverTimestamp()
    };

    tx.set(userRef, fullUserDoc);
    tx.set(profileDataRef, {
      uid,
      name: profilePayload.name,
      username: normalizedUsername,
      normalizedUsername,
      email: profilePayload.email,
      college: profilePayload.college || '',
      course: profilePayload.course || '',
      createdAt: new Date().toISOString(),
      isSampleLoaded: false
    });
  });
}

/**
 * Safely change a user's username by checking and atomically reserving the new
 * username before releasing the old one.
 * @param {string} uid
 * @param {string} oldNormalized
 * @param {string} newRawUsername
 * @param {object} firebaseCtx
 * @returns {Promise<{normalized: string}>}
 */
export async function changeUsernameSafely(uid, oldNormalized, newRawUsername, firebaseCtx) {
  const check = validateUsername(newRawUsername);
  if (!check.valid) {
    throw new Error(check.error);
  }
  const newNormalized = check.normalized;

  if (newNormalized === oldNormalized) {
    return { normalized: newNormalized };
  }

  if (firebaseCtx?.configured) {
    const { db, fb } = firebaseCtx;
    const newRef = fb.doc(db, 'usernames', newNormalized);
    const oldRef = fb.doc(db, 'usernames', oldNormalized);
    const userRef = fb.doc(db, 'users', uid);
    const profileRef = fb.doc(db, 'users', uid, 'data', 'profile');

    await fb.runTransaction(db, async (tx) => {
      const newSnap = await tx.get(newRef);
      if (newSnap.exists() && newSnap.data()?.uid !== uid) {
        const err = new Error(`Username @${newNormalized} is already taken.`);
        err.code = 'USERNAME_TAKEN';
        throw err;
      }

      const oldSnap = oldNormalized ? await tx.get(oldRef) : null;

      tx.set(newRef, {
        uid,
        createdAt: fb.serverTimestamp()
      });

      if (oldSnap && oldSnap.exists() && oldSnap.data()?.uid === uid) {
        tx.delete(oldRef);
      }

      tx.update(userRef, {
        username: newNormalized,
        normalizedUsername: newNormalized
      });

      tx.set(
        profileRef,
        {
          username: newNormalized,
          normalizedUsername: newNormalized
        },
        { merge: true }
      );
    });

    return { normalized: newNormalized };
  }

  // Local Demo Mode
  const users = getLocalUserDirectory();
  if (users.some((u) => u.normalizedUsername === newNormalized && u.uid !== uid)) {
    throw new Error(`@${newNormalized} is already used by another local profile.`);
  }
  const idx = users.findIndex((u) => u.uid === uid);
  if (idx !== -1) {
    users[idx].username = newNormalized;
    users[idx].normalizedUsername = newNormalized;
    saveLocalUserDirectory(users);
  }
  return { normalized: newNormalized };
}
