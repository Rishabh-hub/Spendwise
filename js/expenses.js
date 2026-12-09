/**
 * Expense CRUD, Validation, Filtering & Sorting
 */

import { CATEGORIES, escapeHTML, formatDate, formatINR, generateId, getCategoryColor, openConfirmModal, showToast } from './utils.js';
import { saveUserSlice } from './storage.js';

/**
 * Validate and normalize expense form payload.
 * @param {object} raw
 */
export function validateExpenseInput(raw) {
  const amount = Number(raw.amount);
  const category = String(raw.category || '').trim();
  const description = String(raw.description || '').trim();
  const date = String(raw.date || '').trim();
  const paymentMethod = String(raw.paymentMethod || '').trim();

  if (!Number.isFinite(amount) || amount <= 0) {
    return { valid: false, error: 'Please enter a valid positive amount.' };
  }
  if (amount > 10000000) {
    return { valid: false, error: 'Amount exceeds maximum allowed limit.' };
  }
  if (!CATEGORIES.some((c) => c.name === category)) {
    return { valid: false, error: 'Please choose a valid category.' };
  }
  if (!description || description.length < 2) {
    return { valid: false, error: 'Please enter a short description (at least 2 characters).' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { valid: false, error: 'Please select a valid date.' };
  }

  return {
    valid: true,
    data: {
      amount: Math.round(amount * 100) / 100,
      category,
      description,
      date,
      paymentMethod
    }
  };
}

/**
 * Filter and sort expenses based on UI controls.
 * @param {Array<object>} expenses
 * @param {object} filters
 */
export function filterAndSortExpenses(expenses, filters) {
  const {
    search = '',
    category = 'all',
    month = 'all',
    exactDate = '',
    sortBy = 'date_desc'
  } = filters;

  const q = search.trim().toLowerCase();

  const filtered = expenses.filter((e) => {
    if (month && month !== 'all' && !String(e.date).startsWith(month)) {
      return false;
    }
    if (exactDate && e.date !== exactDate) {
      return false;
    }
    if (category && category !== 'all' && e.category !== category) {
      return false;
    }
    if (q) {
      const hay = `${e.description} ${e.category} ${e.paymentMethod || ''} ${e.amount}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    if (sortBy === 'date_asc') return a.date.localeCompare(b.date);
    if (sortBy === 'amount_desc') return Number(b.amount) - Number(a.amount);
    if (sortBy === 'amount_asc') return Number(a.amount) - Number(b.amount);
    // Default: newest date first, then newest createdAt
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

/**
 * Add or update an expense and persist immediately.
 */
export async function upsertExpense(state, rawInput, editId = '') {
  const check = validateExpenseInput(rawInput);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const now = new Date().toISOString();
  let updatedExpenses;

  if (editId) {
    updatedExpenses = state.data.expenses.map((item) =>
      item.id === editId ? { ...item, ...check.data, updatedAt: now } : item
    );
  } else {
    const entry = {
      id: generateId('exp'),
      ...check.data,
      isSample: false,
      createdAt: now,
      updatedAt: now
    };
    updatedExpenses = [entry, ...state.data.expenses];
  }

  state.data.expenses = updatedExpenses;
  await saveUserSlice(state.session.uid, 'expenses', updatedExpenses, state.session.firebaseCtx);
}

/**
 * Delete an expense after confirmation.
 */
export async function deleteExpenseWithConfirm(state, expenseId, onDone) {
  const target = state.data.expenses.find((e) => e.id === expenseId);
  if (!target) return;

  const confirmed = await openConfirmModal({
    title: 'Delete Expense?',
    message: `Delete "${target.description}" (${formatINR(target.amount)})? This action cannot be undone.`,
    confirmText: 'Delete Expense',
    danger: true
  });
  if (!confirmed) return;

  state.data.expenses = state.data.expenses.filter((e) => e.id !== expenseId);
  await saveUserSlice(state.session.uid, 'expenses', state.data.expenses, state.session.firebaseCtx);
  showToast('Expense deleted.', 'success');
  onDone();
}

/**
 * Render the Expenses management view.
 */
export function renderExpensesView(container, state, handlers) {
  const { expenseFilters } = state;
  const rows = filterAndSortExpenses(state.data.expenses, expenseFilters);
  const filteredTotal = rows.reduce((sum, e) => sum + Number(e.amount), 0);

  const monthOptions = Array.from(
    new Set([state.selectedMonth, ...state.data.expenses.map((e) => String(e.date).slice(0, 7))])
  )
    .filter(Boolean)
    .sort()
    .reverse();

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">All expenses</h2>
          <p class="card-subtitle tabular-nums">
            ${rows.length} transaction${rows.length === 1 ? '' : 's'} · ${formatINR(filteredTotal)}
          </p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="expViewAddBtn">
          <i data-lucide="plus"></i> Add expense
        </button>
      </div>

      <div class="toolbar">
        <div class="toolbar-filters">
          <input type="search" id="expSearchInput" class="form-control" placeholder="Search" value="${escapeHTML(expenseFilters.search)}" style="min-width:220px;" aria-label="Search expenses" />

          <select id="expCatFilter" class="form-control" aria-label="Filter by category">
            <option value="all">All categories</option>
            ${CATEGORIES.map(
              (c) => `<option value="${c.name}" ${expenseFilters.category === c.name ? 'selected' : ''}>${c.name}</option>`
            ).join('')}
          </select>

          <select id="expMonthFilter" class="form-control" aria-label="Filter by month">
            <option value="all" ${expenseFilters.month === 'all' ? 'selected' : ''}>All months</option>
            ${monthOptions
              .map(
                (m) => `<option value="${m}" ${expenseFilters.month === m ? 'selected' : ''}>${m}</option>`
              )
              .join('')}
          </select>

          <input type="date" id="expExactDateFilter" class="form-control" value="${escapeHTML(expenseFilters.exactDate)}" title="Filter by specific date" aria-label="Filter by exact date" />

          <select id="expSortSelect" class="form-control" aria-label="Sort expenses">
            <option value="date_desc" ${expenseFilters.sortBy === 'date_desc' ? 'selected' : ''}>Newest first</option>
            <option value="date_asc" ${expenseFilters.sortBy === 'date_asc' ? 'selected' : ''}>Oldest first</option>
            <option value="amount_desc" ${expenseFilters.sortBy === 'amount_desc' ? 'selected' : ''}>Highest amount</option>
            <option value="amount_asc" ${expenseFilters.sortBy === 'amount_asc' ? 'selected' : ''}>Lowest amount</option>
          </select>

          <button type="button" id="expResetFiltersBtn" class="btn btn-ghost btn-sm">Reset</button>
        </div>
      </div>

      ${
        rows.length === 0
          ? `
        <div class="empty-state">
          <i data-lucide="receipt"></i>
          <h4>No matching expenses</h4>
          <p>Clear your filters or log a new expense</p>
        </div>
      `
          : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th>Category</th>
                <th>Method</th>
                <th class="num">Amount</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map((e) => {
                  const color = getCategoryColor(e.category);
                  return `
                  <tr>
                    <td class="tabular-nums" style="white-space:nowrap;">${formatDate(e.date)}</td>
                    <td>
                      <div style="font-weight:500;">${escapeHTML(e.description)}</div>
                      ${e.isSample ? '<span class="badge badge-yellow" style="margin-top:4px;">Sample</span>' : ''}
                      ${e.recurringRuleId ? '<span class="badge badge-teal" style="margin-top:4px;">Recurring</span>' : ''}
                    </td>
                    <td>
                      <span class="cat-pill"><span class="cat-dot" style="background:${color};"></span>${escapeHTML(e.category)}</span>
                    </td>
                    <td style="color:var(--text-muted);">${escapeHTML(e.paymentMethod || '—')}</td>
                    <td class="num" style="font-weight:500; white-space:nowrap;">${formatINR(e.amount)}</td>
                    <td>
                      <div class="tx-actions">
                        <button type="button" class="btn btn-ghost btn-sm" data-edit-exp="${escapeHTML(e.id)}" aria-label="Edit expense">
                          <i data-lucide="pencil"></i>
                        </button>
                        <button type="button" class="btn btn-ghost btn-sm" style="color:#fca5a5;" data-del-exp="${escapeHTML(e.id)}" aria-label="Delete expense">
                          <i data-lucide="trash-2"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `
      }
    </div>
  `;

  container.querySelector('#expViewAddBtn')?.addEventListener('click', () => handlers.openExpenseModal());

  container.querySelector('#expSearchInput')?.addEventListener('input', (ev) => {
    state.expenseFilters.search = ev.target.value;
    handlers.renderCurrentView();
    // Restore cursor focus after re-render
    const input = document.getElementById('expSearchInput');
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  });

  container.querySelector('#expCatFilter')?.addEventListener('change', (ev) => {
    state.expenseFilters.category = ev.target.value;
    handlers.renderCurrentView();
  });

  container.querySelector('#expMonthFilter')?.addEventListener('change', (ev) => {
    state.expenseFilters.month = ev.target.value;
    handlers.renderCurrentView();
  });

  container.querySelector('#expExactDateFilter')?.addEventListener('change', (ev) => {
    state.expenseFilters.exactDate = ev.target.value;
    handlers.renderCurrentView();
  });

  container.querySelector('#expSortSelect')?.addEventListener('change', (ev) => {
    state.expenseFilters.sortBy = ev.target.value;
    handlers.renderCurrentView();
  });

  container.querySelector('#expResetFiltersBtn')?.addEventListener('click', () => {
    state.expenseFilters = {
      search: '',
      category: 'all',
      month: state.selectedMonth,
      exactDate: '',
      sortBy: 'date_desc'
    };
    handlers.renderCurrentView();
  });

  container.querySelectorAll('[data-edit-exp]').forEach((btn) => {
    btn.addEventListener('click', () => handlers.openExpenseModal(btn.dataset.editExp));
  });

  container.querySelectorAll('[data-del-exp]').forEach((btn) => {
    btn.addEventListener('click', () => deleteExpenseWithConfirm(state, btn.dataset.delExp, handlers.refreshAll));
  });
}
