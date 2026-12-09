/**
 * Savings Goals CRUD & Progress Tracking
 */

import { saveUserSlice } from './storage.js';
import { escapeHTML, formatDate, formatINR, generateId, openConfirmModal, showToast, todayISO } from './utils.js';

/**
 * Add or update a savings goal.
 */
export async function upsertGoal(state, raw, editId = '') {
  const title = String(raw.title || '').trim();
  const targetAmount = Number(raw.targetAmount);
  const savedAmount = Number(raw.savedAmount || 0);
  const targetDate = String(raw.targetDate || '').trim();

  if (title.length < 2) throw new Error('Goal title must be at least 2 characters.');
  if (!Number.isFinite(targetAmount) || targetAmount <= 0) throw new Error('Target amount must be greater than ₹0.');
  if (!Number.isFinite(savedAmount) || savedAmount < 0) throw new Error('Saved amount cannot be negative.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) throw new Error('Please choose a valid target date.');

  const payload = {
    title,
    targetAmount: Math.round(targetAmount * 100) / 100,
    savedAmount: Math.round(savedAmount * 100) / 100,
    targetDate
  };

  if (editId) {
    state.data.goals = state.data.goals.map((g) => (g.id === editId ? { ...g, ...payload } : g));
  } else {
    state.data.goals = [
      { id: generateId('goal'), ...payload, isSample: false, createdAt: new Date().toISOString() },
      ...state.data.goals
    ];
  }

  await saveUserSlice(state.session.uid, 'goals', state.data.goals, state.session.firebaseCtx);
}

/**
 * Render Savings Goals view.
 */
export function renderGoalsView(container, state, handlers) {
  const goals = state.data.goals || [];
  const totalSaved = goals.reduce((s, g) => s + Number(g.savedAmount || 0), 0);
  const totalTarget = goals.reduce((s, g) => s + Number(g.targetAmount || 0), 0);

  container.innerHTML = `
    <div class="card" style="margin-bottom:20px;">
      <div class="card-header">
        <div>
          <h2 class="card-title">Savings goals</h2>
          <p class="card-subtitle tabular-nums">Saved ${formatINR(totalSaved)} across ${goals.length} goal${goals.length === 1 ? '' : 's'} (target ${formatINR(totalTarget)})</p>
        </div>
        <button type="button" id="addGoalBtn" class="btn btn-primary btn-sm">
          <i data-lucide="plus"></i> New goal
        </button>
      </div>

      ${
        goals.length === 0
          ? `
        <div class="empty-state">
          <i data-lucide="target"></i>
          <h4>No savings goals yet</h4>
          <p>Set a target for textbooks, hardware, or semester travel</p>
        </div>
      `
          : `
        <div class="grid-2">
          ${goals
            .map((g) => {
              const pct = g.targetAmount > 0 ? Math.min(100, (g.savedAmount / g.targetAmount) * 100) : 0;
              const remaining = Math.max(0, g.targetAmount - g.savedAmount);
              const completed = remaining <= 0;
              const daysLeft = Math.ceil((new Date(g.targetDate) - new Date(todayISO())) / (1000 * 60 * 60 * 24));

              return `
                <article class="card" style="background:var(--bg-card);">
                  <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; margin-bottom:12px;">
                    <div>
                      <h3 style="font-size:1rem; font-weight:500;">${escapeHTML(g.title)}</h3>
                      <small class="tabular-nums" style="color:var(--text-muted);">
                        Target ${formatDate(g.targetDate)} ·
                        ${completed ? 'Completed' : daysLeft >= 0 ? `${daysLeft} days left` : `${Math.abs(daysLeft)} days overdue`}
                      </small>
                    </div>
                    <span class="badge ${completed ? 'badge-success' : 'badge-teal'}">${pct.toFixed(0)}%</span>
                  </div>

                  <div class="tabular-nums" style="display:flex; justify-content:space-between; font-size:0.875rem; margin-bottom:8px;">
                    <span>Saved ${formatINR(g.savedAmount)}</span>
                    <span>Goal ${formatINR(g.targetAmount)}</span>
                  </div>
                  <div class="progress-track" style="margin-bottom:8px;">
                    <div class="progress-fill" style="width:${pct.toFixed(1)}%;"></div>
                  </div>
                  <p class="tabular-nums" style="font-size:0.8125rem; color:var(--text-muted); margin-bottom:16px;">
                    ${completed ? 'Goal target reached' : `Remaining ${formatINR(remaining)}`}
                  </p>

                  <div style="display:flex; flex-wrap:wrap; gap:8px;">
                    ${
                      completed
                        ? ''
                        : `<button type="button" class="btn btn-secondary btn-sm tabular-nums" data-add-save="${escapeHTML(g.id)}" data-amount="200">+&#8377;200</button>
                           <button type="button" class="btn btn-secondary btn-sm tabular-nums" data-add-save="${escapeHTML(g.id)}" data-amount="500">+&#8377;500</button>`
                    }
                    <button type="button" class="btn btn-ghost btn-sm" data-edit-goal="${escapeHTML(g.id)}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-goal="${escapeHTML(g.id)}">Delete</button>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      `
      }
    </div>
  `;

  container.querySelector('#addGoalBtn')?.addEventListener('click', () => handlers.openGoalModal());

  container.querySelectorAll('[data-add-save]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.addSave;
      const addAmt = Number(btn.dataset.amount);
      state.data.goals = state.data.goals.map((g) =>
        g.id === id ? { ...g, savedAmount: Number(g.savedAmount) + addAmt } : g
      );
      await saveUserSlice(state.session.uid, 'goals', state.data.goals, state.session.firebaseCtx);
      showToast(`Added ${formatINR(addAmt)} to savings goal`, 'success');
      handlers.refreshAll();
    });
  });

  container.querySelectorAll('[data-edit-goal]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.openGoalModal(btn.dataset.editGoal));
  });

  container.querySelectorAll('[data-del-goal]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const goal = state.data.goals.find((g) => g.id === btn.dataset.delGoal);
      if (!goal) return;
      const ok = await openConfirmModal({
        title: 'Delete Savings Goal?',
        message: `Remove "${goal.title}"?`,
        confirmText: 'Delete Goal',
        danger: true
      });
      if (!ok) return;
      state.data.goals = state.data.goals.filter((g) => g.id !== goal.id);
      await saveUserSlice(state.session.uid, 'goals', state.data.goals, state.session.firebaseCtx);
      showToast('Savings goal deleted.', 'success');
      handlers.refreshAll();
    });
  });
}
