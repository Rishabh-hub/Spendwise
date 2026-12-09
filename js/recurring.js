/**
 * Recurring Expenses Management & Duplicate-Safe Auto-Processor
 */

import { saveUserSlice } from './storage.js';
import { CATEGORIES, escapeHTML, formatDate, formatINR, generateId, openConfirmModal, showToast, todayISO } from './utils.js';

/**
 * Advance a YYYY-MM-DD date string by 1 week or 1 month safely.
 */
function advanceDueDate(dateStr, frequency) {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (frequency === 'weekly') {
    const dt = new Date(y, m - 1, d + 7);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }
  // Monthly: clamp day to last day of target month (e.g. Jan 31 -> Feb 28)
  const nextMonthFirst = new Date(y, m, 1);
  const lastDayOfNextMonth = new Date(nextMonthFirst.getFullYear(), nextMonthFirst.getMonth() + 1, 0).getDate();
  const clampedDay = Math.min(d, lastDayOfNextMonth);
  return `${nextMonthFirst.getFullYear()}-${String(nextMonthFirst.getMonth() + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Process all enabled recurring rules whose nextDueDate <= today.
 * Uses deterministic occurrenceKey (`${rule.id}_${dueDate}`) so duplicates are never created.
 * @returns {Promise<number>} Number of newly generated expenses
 */
export async function processDueRecurringRules(state) {
  const today = todayISO();
  const rules = state.data.recurring || [];
  const expenses = [...(state.data.expenses || [])];
  const existingKeys = new Set(expenses.map((e) => e.occurrenceKey).filter(Boolean));

  let addedCount = 0;
  let rulesChanged = false;

  const updatedRules = rules.map((rule) => {
    if (!rule.enabled || !rule.nextDueDate || rule.nextDueDate > today) {
      return rule;
    }

    let due = rule.nextDueDate;
    let lastKey = rule.lastProcessedKey || '';
    let guard = 0;

    while (due <= today && guard < 12) {
      const occKey = `${rule.id}_${due}`;
      if (!existingKeys.has(occKey)) {
        expenses.unshift({
          id: generateId('exp'),
          amount: Number(rule.amount),
          category: rule.category,
          description: `${rule.description} (Auto-Recurring)`,
          date: due,
          paymentMethod: rule.paymentMethod || 'UPI',
          recurringRuleId: rule.id,
          occurrenceKey: occKey,
          isSample: false,
          createdAt: new Date().toISOString()
        });
        existingKeys.add(occKey);
        addedCount += 1;
      }
      lastKey = occKey;
      due = advanceDueDate(due, rule.frequency);
      rulesChanged = true;
      guard += 1;
    }

    return { ...rule, nextDueDate: due, lastProcessedKey: lastKey };
  });

  if (addedCount > 0 || rulesChanged) {
    state.data.expenses = expenses;
    state.data.recurring = updatedRules;
    await Promise.all([
      saveUserSlice(state.session.uid, 'expenses', expenses, state.session.firebaseCtx),
      saveUserSlice(state.session.uid, 'recurring', updatedRules, state.session.firebaseCtx)
    ]);
  }

  return addedCount;
}

/**
 * Create or update a recurring rule.
 */
export async function upsertRecurringRule(state, raw, editId = '') {
  const description = String(raw.description || '').trim();
  const amount = Number(raw.amount);
  const category = String(raw.category || '').trim();
  const frequency = raw.frequency === 'weekly' ? 'weekly' : 'monthly';
  const nextDueDate = String(raw.nextDueDate || '').trim();
  const paymentMethod = String(raw.paymentMethod || '').trim();

  if (description.length < 2) throw new Error('Description is required.');
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Amount must be greater than ₹0.');
  if (!CATEGORIES.some((c) => c.name === category)) throw new Error('Select a valid category.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDueDate)) throw new Error('Select a valid next due date.');

  const payload = {
    description,
    amount: Math.round(amount * 100) / 100,
    category,
    frequency,
    nextDueDate,
    paymentMethod
  };

  if (editId) {
    state.data.recurring = state.data.recurring.map((r) => (r.id === editId ? { ...r, ...payload } : r));
  } else {
    state.data.recurring = [
      {
        id: generateId('rec'),
        ...payload,
        enabled: true,
        lastProcessedKey: '',
        isSample: false,
        createdAt: new Date().toISOString()
      },
      ...state.data.recurring
    ];
  }

  await saveUserSlice(state.session.uid, 'recurring', state.data.recurring, state.session.firebaseCtx);
}

/**
 * Render Recurring Expenses view.
 */
export function renderRecurringView(container, state, handlers) {
  const rules = state.data.recurring || [];

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Recurring expenses</h2>
          <p class="card-subtitle">Weekly and monthly bills logged once per due date</p>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" id="runRecurringNowBtn" class="btn btn-secondary btn-sm">
            <i data-lucide="play"></i> Check due now
          </button>
          <button type="button" id="addRecurringBtn" class="btn btn-primary btn-sm">
            <i data-lucide="plus"></i> Add rule
          </button>
        </div>
      </div>

      ${
        rules.length === 0
          ? `
        <div class="empty-state">
          <i data-lucide="repeat"></i>
          <h4>No recurring rules</h4>
          <p>Add rules for hostel mess fees, mobile recharge, Wi-Fi, or transit passes</p>
        </div>
      `
          : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Description</th>
                <th>Category</th>
                <th>Frequency</th>
                <th class="num">Amount</th>
                <th>Next due</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${rules
                .map(
                  (r) => `
                <tr>
                  <td style="font-weight:500;">${escapeHTML(r.description)}</td>
                  <td><span class="cat-pill">${escapeHTML(r.category)}</span></td>
                  <td style="text-transform:capitalize;">${escapeHTML(r.frequency)}</td>
                  <td class="num" style="font-weight:500;">${formatINR(r.amount)}</td>
                  <td class="tabular-nums">${formatDate(r.nextDueDate)}</td>
                  <td>
                    <button type="button" class="badge ${r.enabled ? 'badge-success' : 'badge-muted'}" data-toggle-rec="${escapeHTML(r.id)}" title="Click to toggle">
                      ${r.enabled ? 'Enabled' : 'Paused'}
                    </button>
                  </td>
                  <td>
                    <div class="tx-actions">
                      <button type="button" class="btn btn-ghost btn-sm" data-edit-rec="${escapeHTML(r.id)}" aria-label="Edit rule">
                        <i data-lucide="pencil"></i>
                      </button>
                      <button type="button" class="btn btn-ghost btn-sm" style="color:#fca5a5;" data-del-rec="${escapeHTML(r.id)}" aria-label="Delete rule">
                        <i data-lucide="trash-2"></i>
                      </button>
                    </div>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
      }
    </div>
  `;

  container.querySelector('#addRecurringBtn')?.addEventListener('click', () => handlers.openRecurringModal());

  container.querySelector('#runRecurringNowBtn')?.addEventListener('click', async () => {
    const count = await processDueRecurringRules(state);
    showToast(
      count > 0 ? `Processed ${count} due recurring expense${count > 1 ? 's' : ''}.` : 'No recurring rules are due right now.',
      count > 0 ? 'success' : 'info'
    );
    handlers.refreshAll();
  });

  container.querySelectorAll('[data-toggle-rec]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.toggleRec;
      state.data.recurring = state.data.recurring.map((r) =>
        r.id === id ? { ...r, enabled: !r.enabled } : r
      );
      await saveUserSlice(state.session.uid, 'recurring', state.data.recurring, state.session.firebaseCtx);
      showToast('Recurring rule status updated.', 'success');
      handlers.refreshAll();
    });
  });

  container.querySelectorAll('[data-edit-rec]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.openRecurringModal(btn.dataset.editRec));
  });

  container.querySelectorAll('[data-del-rec]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const rule = state.data.recurring.find((r) => r.id === btn.dataset.delRec);
      if (!rule) return;
      const ok = await openConfirmModal({
        title: 'Delete Recurring Rule?',
        message: `Delete "${rule.description}"? Existing logged expenses will remain.`,
        confirmText: 'Delete Rule',
        danger: true
      });
      if (!ok) return;
      state.data.recurring = state.data.recurring.filter((r) => r.id !== rule.id);
      await saveUserSlice(state.session.uid, 'recurring', state.data.recurring, state.session.firebaseCtx);
      showToast('Recurring rule deleted.', 'success');
      handlers.refreshAll();
    });
  });
}
