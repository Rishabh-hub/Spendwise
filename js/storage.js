/**
 * Unified Storage Layer (Cloud Firestore + LocalStorage Demo Mode)
 * Isolates every user's financial state by uid.
 */

import { generateId, getCurrentMonthKey, todayISO } from './utils.js';

const DATA_PREFIX = 'spendwise_data_';

/**
 * Default financial state for a brand new user.
 * @param {object} userMeta
 */
export function createDefaultUserData(userMeta = {}) {
  const monthKey = getCurrentMonthKey();
  return {
    expenses: [],
    budget: {
      defaultMonthlyLimit: 8000,
      monthlyBudgets: {
        [monthKey]: 8000
      },
      pocketMoneyBalance: 10000
    },
    goals: [],
    recurring: [],
    profile: {
      uid: userMeta.uid || '',
      name: userMeta.name || 'Student',
      username: userMeta.username || 'student',
      normalizedUsername: userMeta.normalizedUsername || 'student',
      email: userMeta.email || '',
      college: userMeta.college || '',
      course: userMeta.course || '',
      createdAt: userMeta.createdAt || new Date().toISOString(),
      isSampleLoaded: false
    },
    settings: {
      reminders: {
        budget80: true,
        budget100: true,
        recurringDue: true,
        goalDeadline: true,
        noExpenseToday: true,
        browserNotifications: false
      }
    }
  };
}

/**
 * Build clearly marked sample student data for demonstration/onboarding.
 * @param {string} [monthKey]
 */
export function buildSampleData(monthKey = getCurrentMonthKey()) {
  const [year, month] = monthKey.split('-');
  const clampDay = (d) => `${year}-${month}-${String(Math.min(d, new Date(Number(year), Number(month), 0).getDate())).padStart(2, '0')}`;
  const today = todayISO();
  const useToday = today.startsWith(monthKey) ? today : clampDay(9);

  const sampleExpenses = [
    {
      id: generateId('sample'),
      amount: 450,
      category: 'Food',
      description: '[Sample] College canteen & evening snacks',
      date: clampDay(2),
      paymentMethod: 'UPI',
      isSample: true,
      createdAt: new Date().toISOString()
    },
    {
      id: generateId('sample'),
      amount: 300,
      category: 'Transport',
      description: '[Sample] Metro & auto commute pass',
      date: clampDay(4),
      paymentMethod: 'UPI',
      isSample: true,
      createdAt: new Date().toISOString()
    },
    {
      id: generateId('sample'),
      amount: 800,
      category: 'Education',
      description: '[Sample] Semester lab manual & textbooks',
      date: clampDay(5),
      paymentMethod: 'Debit Card',
      isSample: true,
      createdAt: new Date().toISOString()
    },
    {
      id: generateId('sample'),
      amount: 250,
      category: 'Entertainment',
      description: '[Sample] Weekend movie ticket with friends',
      date: clampDay(7),
      paymentMethod: 'UPI',
      isSample: true,
      createdAt: new Date().toISOString()
    },
    {
      id: generateId('sample'),
      amount: 500,
      category: 'Shopping',
      description: '[Sample] Desk lamp & hostel essentials',
      date: useToday,
      paymentMethod: 'Cash',
      isSample: true,
      createdAt: new Date().toISOString()
    }
  ];

  const futureDate = new Date();
  futureDate.setMonth(futureDate.getMonth() + 2);
  const goalDate = futureDate.toISOString().slice(0, 10);

  const sampleGoals = [
    {
      id: generateId('goal'),
      title: '[Sample] Noise-Cancelling Headphones',
      targetAmount: 4500,
      savedAmount: 1800,
      targetDate: goalDate,
      isSample: true,
      createdAt: new Date().toISOString()
    }
  ];

  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 3);

  const sampleRecurring = [
    {
      id: generateId('rec'),
      description: '[Sample] Mobile Data Recharge',
      amount: 299,
      category: 'Recharge',
      frequency: 'monthly',
      nextDueDate: nextWeek.toISOString().slice(0, 10),
      paymentMethod: 'UPI',
      enabled: true,
      lastProcessedKey: '',
      isSample: true,
      createdAt: new Date().toISOString()
    }
  ];

  return { sampleExpenses, sampleGoals, sampleRecurring };
}

/**
 * Load all user data for a given uid.
 * @param {string} uid
 * @param {object} userMeta
 * @param {object} firebaseCtx
 */
export async function loadUserData(uid, userMeta, firebaseCtx) {
  if (!uid) throw new Error('User ID is required to load data.');

  if (firebaseCtx?.configured) {
    const { db, fb } = firebaseCtx;
    const keys = ['expenses', 'budget', 'goals', 'recurring', 'profile', 'settings'];
    const snaps = await Promise.all(
      keys.map((k) => fb.getDoc(fb.doc(db, 'users', uid, 'data', k)))
    );

    const defaults = createDefaultUserData(userMeta);
    const [expSnap, budSnap, goalSnap, recSnap, profSnap, setSnap] = snaps;

    const data = {
      expenses: expSnap.exists() ? (expSnap.data().items || []) : defaults.expenses,
      budget: budSnap.exists() ? { ...defaults.budget, ...budSnap.data() } : defaults.budget,
      goals: goalSnap.exists() ? (goalSnap.data().items || []) : defaults.goals,
      recurring: recSnap.exists() ? (recSnap.data().items || []) : defaults.recurring,
      profile: profSnap.exists() ? { ...defaults.profile, ...profSnap.data() } : defaults.profile,
      settings: setSnap.exists()
        ? { reminders: { ...defaults.settings.reminders, ...(setSnap.data().reminders || {}) } }
        : defaults.settings
    };

    // Ensure profile has latest auth metadata
    if (!profSnap.exists()) {
      await fb.setDoc(fb.doc(db, 'users', uid, 'data', 'profile'), data.profile);
    }
    return data;
  }

  // Local Demo Mode
  const raw = localStorage.getItem(`${DATA_PREFIX}${uid}`);
  const defaults = createDefaultUserData(userMeta);
  if (!raw) {
    localStorage.setItem(`${DATA_PREFIX}${uid}`, JSON.stringify(defaults));
    return defaults;
  }

  try {
    const parsed = JSON.parse(raw);
    return {
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      budget: { ...defaults.budget, ...(parsed.budget || {}) },
      goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      recurring: Array.isArray(parsed.recurring) ? parsed.recurring : [],
      profile: { ...defaults.profile, ...(parsed.profile || {}) },
      settings: {
        reminders: { ...defaults.settings.reminders, ...(parsed.settings?.reminders || {}) }
      }
    };
  } catch {
    return defaults;
  }
}

/**
 * Save a specific slice ('expenses'|'budget'|'goals'|'recurring'|'profile'|'settings')
 * to Firestore or localStorage.
 */
export async function saveUserSlice(uid, sliceName, value, firebaseCtx) {
  if (!uid) throw new Error('Cannot save without authenticated user.');

  if (firebaseCtx?.configured) {
    const { db, fb } = firebaseCtx;
    const ref = fb.doc(db, 'users', uid, 'data', sliceName);
    const payload = Array.isArray(value)
      ? { items: value, updatedAt: new Date().toISOString() }
      : { ...value, updatedAt: new Date().toISOString() };

    await fb.setDoc(ref, payload);

    // Keep root users/{uid} document synchronized when profile updates
    if (sliceName === 'profile') {
      const rootRef = fb.doc(db, 'users', uid);
      await fb.setDoc(
        rootRef,
        {
          name: value.name,
          username: value.username,
          normalizedUsername: value.normalizedUsername,
          email: value.email,
          college: value.college || '',
          course: value.course || ''
        },
        { merge: true }
      );
    }
    return;
  }

  // Local Demo Mode
  const raw = localStorage.getItem(`${DATA_PREFIX}${uid}`);
  const current = raw ? JSON.parse(raw) : createDefaultUserData({ uid });
  current[sliceName] = value;
  localStorage.setItem(`${DATA_PREFIX}${uid}`, JSON.stringify(current));
}

/**
 * Save all slices at once (used for sample data injection/removal or reset).
 */
export async function saveAllUserData(uid, fullData, firebaseCtx) {
  const slices = ['expenses', 'budget', 'goals', 'recurring', 'profile', 'settings'];
  await Promise.all(slices.map((s) => saveUserSlice(uid, s, fullData[s], firebaseCtx)));
}

/**
 * Delete all stored user data (localStorage or Firestore user documents).
 */
export async function deleteAllUserData(uid, normalizedUsername, firebaseCtx) {
  if (firebaseCtx?.configured) {
    const { db, fb } = firebaseCtx;
    const slices = ['expenses', 'budget', 'goals', 'recurring', 'profile', 'settings'];
    await Promise.all(slices.map((s) => fb.deleteDoc(fb.doc(db, 'users', uid, 'data', s))));
    await fb.deleteDoc(fb.doc(db, 'users', uid));
    if (normalizedUsername) {
      await fb.deleteDoc(fb.doc(db, 'usernames', normalizedUsername));
    }
    return;
  }

  localStorage.removeItem(`${DATA_PREFIX}${uid}`);
}
