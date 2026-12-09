/**
 * User Profile, Safe Username Updates, Sample Data Toggle, Data Export & Account Deletion
 */

import { deleteCurrentAccount, logoutUser } from './auth.js';
import { buildFullJSONExport } from './reports.js';
import { buildSampleData, saveAllUserData, saveUserSlice } from './storage.js';
import { changeUsernameSafely, checkUsernameAvailability, formatHandle, validateUsername } from './username.js';
import { downloadFile, escapeHTML, formatDate, openConfirmModal, showToast } from './utils.js';

/**
 * Render Profile & Settings view.
 */
export function renderProfileView(container, state, handlers) {
  const { profile } = state.data;
  const isCloud = state.session.mode === 'firebase';
  const hasSample = (state.data.expenses || []).some((e) => e.isSample) || (state.data.goals || []).some((g) => g.isSample);

  container.innerHTML = `
    <div class="grid-2">
      <!-- Edit Profile -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Student profile</h2>
            <p class="card-subtitle">Personal and academic details</p>
          </div>
          <span class="badge ${isCloud ? 'badge-teal' : 'badge-muted'}">
            ${isCloud ? 'Firebase cloud' : 'Local demo'}
          </span>
        </div>

        <form id="profileEditForm">
          <div class="form-group">
            <label class="form-label" for="profName">Full name</label>
            <input type="text" id="profName" class="form-control" value="${escapeHTML(profile.name)}" required />
          </div>

          <div class="form-group">
            <label class="form-label" for="profEmail">Email address</label>
            <input type="email" id="profEmail" class="form-control" value="${escapeHTML(profile.email)}" disabled />
            <span class="form-hint">Email is tied to your login credentials</span>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="profCollege">College / university</label>
              <input type="text" id="profCollege" class="form-control" placeholder="NIT Delhi" value="${escapeHTML(profile.college || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="profCourse">Course / branch</label>
              <input type="text" id="profCourse" class="form-control" placeholder="BTech CSE" value="${escapeHTML(profile.course || '')}" />
            </div>
          </div>

          <button type="submit" class="btn btn-primary">Save profile</button>
        </form>

        <hr style="border:none; border-top:1px solid var(--border-subtle); margin:24px 0;" />

        <!-- Safe Username Update -->
        <h3 style="font-size:0.9375rem; font-weight:500; margin-bottom:4px;">Unique username</h3>
        <p class="form-hint" style="margin-bottom:12px;">
          Current handle: <strong class="tabular-nums" style="color:var(--accent-teal-light);">${escapeHTML(formatHandle(profile.username))}</strong>.
          Checks availability and reserves the new handle before releasing the old one.
        </p>
        <form id="usernameChangeForm" style="display:flex; gap:8px; flex-wrap:wrap; align-items:flex-start;">
          <div class="input-prefix-wrap" style="flex:1; min-width:210px;">
            <span class="input-prefix">@</span>
            <input type="text" id="newUsernameInput" class="form-control" value="${escapeHTML(profile.username)}" maxlength="20" required />
          </div>
          <button type="submit" id="changeUnameBtn" class="btn btn-secondary">Update username</button>
        </form>
        <span id="newUsernameFeedback" class="form-hint" style="display:block; margin-top:8px;"></span>
      </div>

      <!-- Account Info, Sample Data & Danger Zone -->
      <div style="display:flex; flex-direction:column; gap:20px;">
        <div class="card">
          <h3 class="card-title" style="margin-bottom:12px;">Account information</h3>
          <div style="display:grid; gap:12px; font-size:0.875rem;">
            <div style="display:flex; justify-content:space-between;">
              <span style="color:var(--text-muted);">Account ID</span>
              <code class="tabular-nums" style="color:var(--text-secondary);">${escapeHTML(state.session.uid)}</code>
            </div>
            <div style="display:flex; justify-content:space-between;">
              <span style="color:var(--text-muted);">Storage mode</span>
              <span>${isCloud ? 'Cloud Firestore' : 'LocalStorage (Browser)'}</span>
            </div>
            <div style="display:flex; justify-content:space-between;">
              <span style="color:var(--text-muted);">Member since</span>
              <span class="tabular-nums">${formatDate(String(profile.createdAt || '').slice(0, 10))}</span>
            </div>
          </div>
        </div>

        <div class="card">
          <h3 class="card-title" style="margin-bottom:4px;">Sample data &amp; backup</h3>
          <p class="card-subtitle" style="margin-bottom:16px;">
            Sample entries are tagged <code>[Sample]</code> and can be toggled without affecting your real transactions.
          </p>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${
              hasSample
                ? `<button type="button" id="profRemoveSampleBtn" class="btn btn-secondary btn-sm">Remove sample data</button>`
                : `<button type="button" id="profLoadSampleBtn" class="btn btn-secondary btn-sm">Load sample student data</button>`
            }
            <button type="button" id="profExportDataBtn" class="btn btn-secondary btn-sm">
              <i data-lucide="download"></i> Export personal data
            </button>
          </div>
        </div>

        <div class="card" style="border-color:rgba(229, 83, 101, 0.28);">
          <h3 class="card-title" style="color:#fca5a5; margin-bottom:4px;">Account actions</h3>
          <p class="card-subtitle" style="margin-bottom:16px;">
            Sign out or permanently delete your account and stored records.
          </p>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" id="profLogoutBtn" class="btn btn-secondary">
              <i data-lucide="log-out"></i> Log out
            </button>
            <button type="button" id="profDeleteAccBtn" class="btn btn-danger">
              <i data-lucide="trash-2"></i> Delete account &amp; data
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  // Save basic profile fields
  container.querySelector('#profileEditForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = container.querySelector('#profName').value.trim();
    const college = container.querySelector('#profCollege').value.trim();
    const course = container.querySelector('#profCourse').value.trim();

    if (name.length < 2) {
      showToast('Full name must be at least 2 characters.', 'error');
      return;
    }

    state.data.profile = { ...state.data.profile, name, college, course };
    await saveUserSlice(state.session.uid, 'profile', state.data.profile, state.session.firebaseCtx);
    showToast('Profile updated!', 'success');
    handlers.refreshAll();
  });

  // Safe username update
  container.querySelector('#usernameChangeForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = container.querySelector('#newUsernameInput');
    const feedback = container.querySelector('#newUsernameFeedback');
    const btn = container.querySelector('#changeUnameBtn');

    const check = validateUsername(input.value);
    if (!check.valid) {
      feedback.className = 'form-error';
      feedback.textContent = check.error;
      return;
    }

    const oldNorm = state.data.profile.normalizedUsername;
    if (check.normalized === oldNorm) {
      feedback.className = 'form-hint';
      feedback.textContent = 'That is already your current username.';
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Checking...';
    try {
      const avail = await checkUsernameAvailability(check.normalized, state.session.firebaseCtx, state.session.uid);
      if (!avail.available) {
        feedback.className = 'form-error';
        feedback.textContent = avail.error || `@${check.normalized} is already taken.`;
        return;
      }

      const res = await changeUsernameSafely(state.session.uid, oldNorm, check.normalized, state.session.firebaseCtx);
      state.data.profile.username = res.normalized;
      state.data.profile.normalizedUsername = res.normalized;
      await saveUserSlice(state.session.uid, 'profile', state.data.profile, state.session.firebaseCtx);

      feedback.className = 'form-success';
      feedback.textContent = `Username updated to @${res.normalized}.`;
      showToast(`Username changed to @${res.normalized}`, 'success');
      handlers.refreshAll();
    } catch (err) {
      feedback.className = 'form-error';
      feedback.textContent = err.message || 'Could not update username.';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Update Username';
    }
  });

  // Load sample data
  container.querySelector('#profLoadSampleBtn')?.addEventListener('click', async () => {
    const { sampleExpenses, sampleGoals, sampleRecurring } = buildSampleData(state.selectedMonth);
    state.data.expenses = [...sampleExpenses, ...state.data.expenses.filter((e) => !e.isSample)];
    state.data.goals = [...sampleGoals, ...state.data.goals.filter((g) => !g.isSample)];
    state.data.recurring = [...sampleRecurring, ...state.data.recurring.filter((r) => !r.isSample)];
    state.data.profile.isSampleLoaded = true;
    await saveAllUserData(state.session.uid, state.data, state.session.firebaseCtx);
    showToast('Sample student data loaded.', 'success');
    handlers.refreshAll();
  });

  // Remove sample data
  container.querySelector('#profRemoveSampleBtn')?.addEventListener('click', handlers.removeSampleData);

  // Export JSON
  container.querySelector('#profExportDataBtn')?.addEventListener('click', () => {
    downloadFile(
      `spendwise-personal-data-${profile.username}.json`,
      buildFullJSONExport(state),
      'application/json'
    );
    showToast('Personal data exported.', 'success');
  });

  // Logout
  container.querySelector('#profLogoutBtn')?.addEventListener('click', () => logoutUser(state.session.firebaseCtx));

  // Delete account & data
  container.querySelector('#profDeleteAccBtn')?.addEventListener('click', async () => {
    const ok = await openConfirmModal({
      title: 'Delete Account & All Data?',
      message: 'This permanently deletes your profile, expenses, budgets, goals, and recurring rules. This cannot be undone.',
      confirmText: 'Permanently Delete',
      danger: true
    });
    if (!ok) return;

    try {
      await deleteCurrentAccount(state.session, state.data.profile.normalizedUsername);
    } catch (err) {
      showToast(err.message || 'Could not delete account. You may need to re-login recently before deleting.', 'error');
    }
  });
}
