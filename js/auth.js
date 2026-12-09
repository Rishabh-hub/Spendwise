/**
 * Authentication Controller (Firebase Auth + Local Demo Mode)
 * Handles registration with transactional username reservation & safe cleanup,
 * login, forgot password, logout, route protection, and local demo profiles.
 */

import { initFirebase } from './firebase-init.js';
import {
  checkUsernameAvailability,
  formatHandle,
  getLocalUserDirectory,
  normalizeUsername,
  reserveUsernameTransaction,
  saveLocalUserDirectory,
  validateUsername
} from './username.js';
import { buildSampleData, createDefaultUserData, deleteAllUserData, saveAllUserData } from './storage.js';
import { escapeHTML, generateId, getCurrentMonthKey, refreshIcons, showToast } from './utils.js';

const LOCAL_SESSION_KEY = 'spendwise_local_session_uid';

/**
 * Hash a password using Web Crypto SHA-256 for local demo profiles.
 * @param {string} password
 */
async function hashLocalPassword(password) {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(`spendwise_salt_${password}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return btoa(unescape(encodeURIComponent(password)));
}

/**
 * Ensure the default demo student profile exists in Local Demo Mode.
 */
async function ensureDefaultDemoProfile() {
  const users = getLocalUserDirectory();
  if (users.some((u) => u.uid === 'demo_aarav')) return;

  const passwordHash = await hashLocalPassword('demo123');
  const demoUser = {
    uid: 'demo_aarav',
    name: 'Aarav Sharma (Demo)',
    username: 'aarav_demo',
    normalizedUsername: 'aarav_demo',
    email: 'aarav.demo@spendwise.local',
    passwordHash,
    college: 'National Institute of Technology',
    course: 'BTech CSE · 2nd Year',
    createdAt: new Date().toISOString()
  };

  users.unshift(demoUser);
  saveLocalUserDirectory(users);

  // Seed clear sample data ONLY inside this demo profile
  const monthKey = getCurrentMonthKey();
  const baseData = createDefaultUserData(demoUser);
  const { sampleExpenses, sampleGoals, sampleRecurring } = buildSampleData(monthKey);
  baseData.expenses = sampleExpenses;
  baseData.goals = sampleGoals;
  baseData.recurring = sampleRecurring;
  baseData.profile.isSampleLoaded = true;
  await saveAllUserData(demoUser.uid, baseData, { configured: false });
}

/**
 * Map Firebase Auth error codes to student-friendly messages.
 * @param {any} err
 */
export function friendlyAuthError(err) {
  const code = err?.code || '';
  if (code === 'USERNAME_TAKEN') return err.message;
  if (code === 'auth/email-already-in-use') return 'An account with this email already exists. Try logging in instead.';
  if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
  if (code === 'auth/weak-password') return 'Password is too weak. Use at least 6 characters.';
  if (code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
    return 'Incorrect email or password. Please check your credentials and try again.';
  }
  if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a minute before trying again.';
  if (code === 'auth/network-request-failed') return 'Network error. Check your internet connection.';
  return err?.message || 'Authentication failed. Please try again.';
}

/**
 * Protect dashboard.html: waits for auth state and redirects to login.html if unauthenticated.
 * @param {(session: {uid: string, mode: 'firebase'|'local', userMeta: object, firebaseCtx: object}) => void} onReady
 */
export async function requireAuth(onReady) {
  const firebaseCtx = await initFirebase();

  if (firebaseCtx.configured) {
    const { auth, db, fb } = firebaseCtx;
    return new Promise((resolve) => {
      const unsubscribe = fb.onAuthStateChanged(auth, async (fbUser) => {
        unsubscribe();
        if (!fbUser) {
          window.location.replace('login.html');
          return;
        }
        try {
          const userSnap = await fb.getDoc(fb.doc(db, 'users', fbUser.uid));
          const userDoc = userSnap.exists() ? userSnap.data() : {};
          const userMeta = {
            uid: fbUser.uid,
            name: userDoc.name || fbUser.displayName || 'Student',
            username: userDoc.username || 'student',
            normalizedUsername: userDoc.normalizedUsername || 'student',
            email: fbUser.email || userDoc.email || '',
            college: userDoc.college || '',
            course: userDoc.course || '',
            createdAt: userDoc.createdAt || new Date().toISOString()
          };
          const session = { uid: fbUser.uid, mode: 'firebase', userMeta, firebaseCtx };
          onReady(session);
          resolve(session);
        } catch (err) {
          console.error('Error loading user profile:', err);
          showToast('Failed to verify account profile.', 'error');
        }
      });
    });
  }

  // Local Demo Mode route protection
  await ensureDefaultDemoProfile();
  const activeUid = localStorage.getItem(LOCAL_SESSION_KEY);
  const users = getLocalUserDirectory();
  const activeUser = users.find((u) => u.uid === activeUid);

  if (!activeUser) {
    window.location.replace('login.html');
    return null;
  }

  const session = {
    uid: activeUser.uid,
    mode: 'local',
    userMeta: activeUser,
    firebaseCtx
  };
  onReady(session);
  return session;
}

/**
 * Logout from Firebase or Local Demo Mode and redirect to login.html.
 */
export async function logoutUser(firebaseCtx) {
  if (firebaseCtx?.configured) {
    await firebaseCtx.fb.signOut(firebaseCtx.auth);
  } else {
    localStorage.removeItem(LOCAL_SESSION_KEY);
  }
  window.location.replace('login.html');
}

/**
 * Permanently delete the signed-in user's account and stored financial data.
 * @param {{uid: string, mode: string, userMeta: object, firebaseCtx: object}} session
 * @param {string} normalizedUsername
 */
export async function deleteCurrentAccount(session, normalizedUsername) {
  const { uid, firebaseCtx } = session;
  await deleteAllUserData(uid, normalizedUsername, firebaseCtx);

  if (firebaseCtx?.configured) {
    const user = firebaseCtx.auth.currentUser;
    if (user) {
      await firebaseCtx.fb.deleteUser(user);
    }
  } else {
    const users = getLocalUserDirectory().filter((u) => u.uid !== uid);
    saveLocalUserDirectory(users);
    localStorage.removeItem(LOCAL_SESSION_KEY);
  }
  window.location.replace('login.html');
}

/* ==========================================================================
   LOGIN.HTML PAGE CONTROLLER
   ========================================================================== */

async function initAuthPage() {
  const loginForm = document.getElementById('loginForm');
  if (!loginForm) return; // Only execute UI wiring on login.html

  refreshIcons();

  const firebaseCtx = await initFirebase();
  const modeBadge = document.getElementById('authModeBadge');
  const modeNotice = document.getElementById('modeNotice');
  const feedbackEl = document.getElementById('authFeedback');
  const demoSection = document.getElementById('demoSection');

  const tabLogin = document.getElementById('tabLogin');
  const tabSignup = document.getElementById('tabSignup');
  const signupForm = document.getElementById('signupForm');

  let redirectingToDashboard = false;
  function redirectToDashboardOnce() {
    if (redirectingToDashboard) return;
    redirectingToDashboard = true;
    window.location.replace('dashboard.html');
  }

  // If already logged in, redirect to dashboard
  if (firebaseCtx.configured) {
    modeBadge.textContent = 'Firebase Cloud Mode';
    modeBadge.className = 'badge badge-teal';
    modeNotice.classList.add('hidden');

    firebaseCtx.fb.onAuthStateChanged(firebaseCtx.auth, (user) => {
      if (user && !window.__spendwiseSigningUp && !window.__spendwiseSigningIn) {
        redirectToDashboardOnce();
      }
    });
  } else {
    modeBadge.textContent = 'Local demo mode';
    modeBadge.className = 'badge badge-muted';
    modeNotice.className = 'alert alert-info';
    modeNotice.innerHTML = `
      <i data-lucide="info"></i>
      <div>
        <strong>Local demo mode:</strong> Data is stored in this browser's <code>localStorage</code>. Global username uniqueness requires Firebase configuration.
      </div>
    `;
    modeNotice.classList.remove('hidden');
    demoSection.classList.remove('hidden');
    await ensureDefaultDemoProfile();
    renderDemoProfiles();
    refreshIcons();
  }

  function showFeedback(message, type = 'danger') {
    feedbackEl.className = `alert alert-${type}`;
    feedbackEl.textContent = message;
    feedbackEl.classList.remove('hidden');
  }

  function clearFeedback() {
    feedbackEl.classList.add('hidden');
  }

  function switchTab(mode) {
    clearFeedback();
    if (mode === 'signup') {
      tabSignup.classList.add('active');
      tabSignup.setAttribute('aria-selected', 'true');
      tabLogin.classList.remove('active');
      tabLogin.setAttribute('aria-selected', 'false');
      signupForm.classList.remove('hidden');
      loginForm.classList.add('hidden');
    } else {
      tabLogin.classList.add('active');
      tabLogin.setAttribute('aria-selected', 'true');
      tabSignup.classList.remove('active');
      tabSignup.setAttribute('aria-selected', 'false');
      loginForm.classList.remove('hidden');
      signupForm.classList.add('hidden');
    }
  }

  // Respect ?mode=signup query param
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'signup') {
    switchTab('signup');
  }

  tabLogin.addEventListener('click', () => switchTab('login'));
  tabSignup.addEventListener('click', () => switchTab('signup'));

  // Password visibility toggle
  document.querySelectorAll('.toggle-pw').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.target);
      if (!target) return;
      target.type = target.type === 'password' ? 'text' : 'password';
    });
  });

  // Live username validation & availability check
  const usernameInput = document.getElementById('signupUsername');
  const usernameErr = document.getElementById('signupUsernameError');
  const usernameBadge = document.getElementById('usernameStatusBadge');
  let usernameTimer = null;

  usernameInput.addEventListener('input', () => {
    clearTimeout(usernameTimer);
    const raw = usernameInput.value;
    const validation = validateUsername(raw);

    if (!raw.trim()) {
      usernameInput.classList.remove('is-valid', 'is-invalid');
      usernameErr.textContent = '';
      usernameBadge.textContent = '3–20 chars (a-z, 0-9, _)';
      usernameBadge.className = 'form-hint';
      return;
    }

    if (!validation.valid) {
      usernameInput.classList.add('is-invalid');
      usernameInput.classList.remove('is-valid');
      usernameErr.textContent = validation.error;
      usernameBadge.textContent = 'Invalid format';
      usernameBadge.className = 'form-error';
      return;
    }

    usernameErr.textContent = '';
    usernameBadge.textContent = `Checking @${validation.normalized}...`;
    usernameBadge.className = 'form-hint';

    usernameTimer = setTimeout(async () => {
      try {
        const res = await checkUsernameAvailability(raw, firebaseCtx);
        if (res.available) {
          usernameInput.classList.add('is-valid');
          usernameInput.classList.remove('is-invalid');
          usernameBadge.textContent = res.localOnly
            ? `@${res.normalized} available locally`
            : `@${res.normalized} available`;
          usernameBadge.className = 'form-success';
          usernameErr.textContent = '';
        } else {
          usernameInput.classList.add('is-invalid');
          usernameInput.classList.remove('is-valid');
          usernameBadge.textContent = 'Unavailable';
          usernameBadge.className = 'form-error';
          usernameErr.textContent = res.error || `@${res.normalized} is already taken.`;
        }
      } catch {
        usernameBadge.textContent = 'Could not verify right now';
      }
    }, 320);
  });

  // LOGIN SUBMIT
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFeedback();

    const emailEl = document.getElementById('loginEmail');
    const pwEl = document.getElementById('loginPassword');
    const emailErr = document.getElementById('loginEmailError');
    const pwErr = document.getElementById('loginPasswordError');
    const submitBtn = document.getElementById('loginSubmitBtn');

    emailErr.textContent = '';
    pwErr.textContent = '';

    const email = emailEl.value.trim().toLowerCase();
    const password = pwEl.value;

    let hasErr = false;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      emailErr.textContent = 'Please enter a valid email address.';
      hasErr = true;
    }
    if (!password) {
      pwErr.textContent = 'Please enter your password.';
      hasErr = true;
    }
    if (hasErr) return;

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner"></span><span>Signing in...</span>';

    try {
      if (firebaseCtx.configured) {
        window.__spendwiseSigningIn = true;
        await firebaseCtx.fb.signInWithEmailAndPassword(firebaseCtx.auth, email, password);
        redirectToDashboardOnce();
      } else {
        const users = getLocalUserDirectory();
        const found = users.find((u) => u.email.toLowerCase() === email);
        const pwHash = await hashLocalPassword(password);
        if (!found || found.passwordHash !== pwHash) {
          throw new Error('Incorrect email or password for local profiles.');
        }
        localStorage.setItem(LOCAL_SESSION_KEY, found.uid);
        redirectToDashboardOnce();
      }
    } catch (err) {
      window.__spendwiseSigningIn = false;
      showFeedback(friendlyAuthError(err), 'danger');
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<span>Log in to dashboard</span>';
    }
  });

  // SIGNUP SUBMIT (7-step transactional registration)
  signupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFeedback();

    const name = document.getElementById('signupName').value.trim();
    const rawUsername = document.getElementById('signupUsername').value;
    const email = document.getElementById('signupEmail').value.trim().toLowerCase();
    const password = document.getElementById('signupPassword').value;
    const confirm = document.getElementById('signupConfirm').value;

    const errs = {
      name: document.getElementById('signupNameError'),
      username: document.getElementById('signupUsernameError'),
      email: document.getElementById('signupEmailError'),
      password: document.getElementById('signupPasswordError'),
      confirm: document.getElementById('signupConfirmError')
    };
    Object.values(errs).forEach((el) => (el.textContent = ''));

    // 1. Validate all input fields
    let valid = true;
    if (name.length < 2) {
      errs.name.textContent = 'Full name must be at least 2 characters.';
      valid = false;
    }

    // 2. Normalize and validate username
    const unameCheck = validateUsername(rawUsername);
    if (!unameCheck.valid) {
      errs.username.textContent = unameCheck.error;
      valid = false;
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errs.email.textContent = 'Enter a valid email address.';
      valid = false;
    }
    if (password.length < 6) {
      errs.password.textContent = 'Password must be at least 6 characters.';
      valid = false;
    }
    if (password !== confirm) {
      errs.confirm.textContent = 'Passwords do not match.';
      valid = false;
    }
    if (!valid) return;

    const submitBtn = document.getElementById('signupSubmitBtn');
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner"></span><span>Reserving @' + unameCheck.normalized + '...</span>';
    window.__spendwiseSigningUp = true;

    let createdFirebaseUser = null;

    try {
      // 3. Check availability first
      const avail = await checkUsernameAvailability(unameCheck.normalized, firebaseCtx);
      if (!avail.available) {
        errs.username.textContent = avail.error || `@${unameCheck.normalized} is already taken.`;
        throw new Error(avail.error || `Username @${unameCheck.normalized} is already taken.`);
      }

      if (firebaseCtx.configured) {
        // 4. Create Firebase Authentication account
        const cred = await firebaseCtx.fb.createUserWithEmailAndPassword(firebaseCtx.auth, email, password);
        createdFirebaseUser = cred.user;

        await firebaseCtx.fb.updateProfile(createdFirebaseUser, { displayName: name });

        // 5 & 6. Reserve username transactionally & create user profile document
        await reserveUsernameTransaction(
          createdFirebaseUser.uid,
          unameCheck.normalized,
          {
            name,
            email,
            college: '',
            course: ''
          },
          firebaseCtx
        );

        // 7. Redirect to dashboard
        window.__spendwiseSigningUp = false;
        window.location.replace('dashboard.html');
      } else {
        // Local Demo Mode Registration
        const users = getLocalUserDirectory();
        if (users.some((u) => u.email.toLowerCase() === email)) {
          throw new Error('This email is already registered in local demo profiles.');
        }
        if (users.some((u) => u.normalizedUsername === unameCheck.normalized)) {
          throw new Error(`@${unameCheck.normalized} already exists in local demo profiles.`);
        }

        const uid = generateId('local');
        const passwordHash = await hashLocalPassword(password);
        const newUser = {
          uid,
          name,
          username: unameCheck.normalized,
          normalizedUsername: unameCheck.normalized,
          email,
          passwordHash,
          college: '',
          course: '',
          createdAt: new Date().toISOString()
        };

        users.push(newUser);
        saveLocalUserDirectory(users);
        await saveAllUserData(uid, createDefaultUserData(newUser), firebaseCtx);
        localStorage.setItem(LOCAL_SESSION_KEY, uid);
        window.__spendwiseSigningUp = false;
        window.location.replace('dashboard.html');
      }
    } catch (err) {
      window.__spendwiseSigningUp = false;
      // Safe cleanup if Firebase account was created but Firestore reservation failed
      if (createdFirebaseUser && firebaseCtx.configured) {
        try {
          await firebaseCtx.fb.deleteUser(createdFirebaseUser);
        } catch (cleanupErr) {
          console.error('Auth cleanup failed after username reservation failure:', cleanupErr);
          await firebaseCtx.fb.signOut(firebaseCtx.auth).catch(() => {});
        }
      }
      showFeedback(friendlyAuthError(err), 'danger');
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<span>Create Account</span>';
    }
  });

  // FORGOT PASSWORD MODAL
  const forgotModal = document.getElementById('forgotModal');
  const forgotForm = document.getElementById('forgotForm');
  const forgotFeedback = document.getElementById('forgotFeedback');

  const closeForgot = () => forgotModal.classList.remove('open');
  document.getElementById('openForgotBtn').addEventListener('click', () => {
    forgotFeedback.classList.add('hidden');
    document.getElementById('forgotEmail').value = document.getElementById('loginEmail').value;
    forgotModal.classList.add('open');
  });
  document.getElementById('closeForgotBtn').addEventListener('click', closeForgot);
  document.getElementById('cancelForgotBtn').addEventListener('click', closeForgot);

  forgotForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('forgotEmail').value.trim();
    const btn = document.getElementById('forgotSubmitBtn');
    forgotFeedback.classList.add('hidden');

    if (!firebaseCtx.configured) {
      forgotFeedback.className = 'alert alert-warning';
      forgotFeedback.textContent = 'Password reset emails require Firebase Cloud Mode. In Local Demo Mode, you can switch profiles or create a new local profile below.';
      forgotFeedback.classList.remove('hidden');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Sending...';
    try {
      await firebaseCtx.fb.sendPasswordResetEmail(firebaseCtx.auth, email);
      forgotFeedback.className = 'alert alert-success';
      forgotFeedback.textContent = `Password reset email sent to ${email}. Check your inbox.`;
      forgotFeedback.classList.remove('hidden');
    } catch (err) {
      forgotFeedback.className = 'alert alert-danger';
      forgotFeedback.textContent = friendlyAuthError(err);
      forgotFeedback.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Send Reset Link';
    }
  });

  // LOCAL DEMO PROFILE SWITCHER
  function renderDemoProfiles() {
    const listEl = document.getElementById('demoProfileList');
    const users = getLocalUserDirectory();
    listEl.innerHTML = users
      .map(
        (u) => `
        <button type="button" class="demo-profile-btn" data-demo-uid="${escapeHTML(u.uid)}">
          <div>
            <span style="display:block; font-size:0.875rem; font-weight:500;">${escapeHTML(u.name)}</span>
            <span class="tabular-nums" style="font-size:0.75rem; color:var(--text-muted);">${escapeHTML(formatHandle(u.username))} · ${escapeHTML(u.email)}</span>
          </div>
          <span class="badge badge-muted">Open</span>
        </button>
      `
      )
      .join('');

    listEl.querySelectorAll('[data-demo-uid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        localStorage.setItem(LOCAL_SESSION_KEY, btn.dataset.demoUid);
        window.location.replace('dashboard.html');
      });
    });
  }

  document.getElementById('quickDemoBtn')?.addEventListener('click', async () => {
    await ensureDefaultDemoProfile();
    localStorage.setItem(LOCAL_SESSION_KEY, 'demo_aarav');
    window.location.replace('dashboard.html');
  });
}

initAuthPage();
