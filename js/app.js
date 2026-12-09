/**
 * SpendWise Main Dashboard Application Controller
 */

import { logoutUser, requireAuth } from './auth.js';
import { calculateBudgetHealthScore, generateSmartTips, getCategoryBreakdown, renderAnalyticsView } from './analytics.js';
import { renderAssistantView } from './assistant.js';
import { calculateMonthSummary, getMonthlyBudgetLimit, updateMonthlyBudget } from './budget.js';
import { deleteExpenseWithConfirm, renderExpensesView, upsertExpense } from './expenses.js';
import { renderGoalsView, upsertGoal } from './goals.js';
import { renderProfileView } from './profile.js';
import { processDueRecurringRules, renderRecurringView, upsertRecurringRule } from './recurring.js';
import { evaluateReminders, maybeSendBrowserNotifications, renderRemindersView } from './reminders.js';
import { renderReportsView } from './reports.js';
import { saveAllUserData } from './storage.js';
import { formatHandle } from './username.js';
import {
  CATEGORIES,
  PAYMENT_METHODS,
  escapeHTML,
  formatDate,
  formatINR,
  formatMonthLabel,
  getCategoryColor,
  getCurrentMonthKey,
  openConfirmModal,
  refreshIcons,
  showToast,
  todayISO
} from './utils.js';

const VIEW_META = {
  overview: { title: 'Overview', subtitle: 'Pocket money, monthly budget & health score' },
  expenses: { title: 'Expenses', subtitle: 'Search, filter, sort, edit and delete entries' },
  analytics: { title: 'Budget & analytics', subtitle: 'Monthly limits, warnings and spending charts' },
  goals: { title: 'Savings goals', subtitle: 'Track savings targets and contributions' },
  recurring: { title: 'Recurring', subtitle: 'Weekly and monthly bills with duplicate protection' },
  reminders: { title: 'Reminders', subtitle: 'Budget thresholds, upcoming bills and notifications' },
  reports: { title: 'Monthly reports', subtitle: 'Category totals, comparisons, CSV/JSON & PDF print' },
  assistant: { title: 'Assistant', subtitle: 'Rule-based Q&A grounded in your live data' },
  profile: { title: 'Profile & settings', subtitle: 'Account details, @username, sample data & backups' }
};

const state = {
  session: null,
  data: null,
  activeView: 'overview',
  selectedMonth: getCurrentMonthKey(),
  expenseFilters: {
    search: '',
    category: 'all',
    month: getCurrentMonthKey(),
    exactDate: '',
    sortBy: 'date_desc'
  },
  chatHistory: []
};

/* ---------- Modal Helpers ---------- */
function populateSelectOptions() {
  const catOptions = CATEGORIES.map((c) => `<option value="${c.name}">${c.name}</option>`).join('');
  const payOptions = `<option value="">Not specified</option>` + PAYMENT_METHODS.map((p) => `<option value="${p}">${p}</option>`).join('');

  document.getElementById('expCategory').innerHTML = catOptions;
  document.getElementById('recCategory').innerHTML = catOptions;
  document.getElementById('expPayment').innerHTML = payOptions;
  document.getElementById('recPayment').innerHTML = payOptions;
}

function closeModal(id) {
  document.getElementById(id)?.classList.remove('open');
}

function openExpenseModal(editId = '') {
  const form = document.getElementById('expenseForm');
  const title = document.getElementById('expenseModalTitle');
  form.reset();
  document.getElementById('expId').value = '';

  if (editId) {
    const exp = state.data.expenses.find((e) => e.id === editId);
    if (!exp) return;
    title.textContent = 'Edit Expense';
    document.getElementById('expId').value = exp.id;
    document.getElementById('expAmount').value = exp.amount;
    document.getElementById('expCategory').value = exp.category;
    document.getElementById('expDesc').value = exp.description;
    document.getElementById('expDate').value = exp.date;
    document.getElementById('expPayment').value = exp.paymentMethod || '';
  } else {
    title.textContent = 'Add Expense';
    const today = todayISO();
    document.getElementById('expDate').value = today.startsWith(state.selectedMonth) ? today : `${state.selectedMonth}-01`;
  }

  document.getElementById('expenseModal').classList.add('open');
  document.getElementById('expAmount').focus();
}

function openBudgetModal() {
  document.getElementById('budMonthLabel').textContent = formatMonthLabel(state.selectedMonth);
  document.getElementById('budMonthAmount').value = getMonthlyBudgetLimit(state.data.budget, state.selectedMonth);
  document.getElementById('budPocketBalance').value = Number(state.data.budget?.pocketMoneyBalance ?? 0);
  document.getElementById('budgetModal').classList.add('open');
}

function openGoalModal(editId = '') {
  const form = document.getElementById('goalForm');
  form.reset();
  document.getElementById('goalId').value = '';

  if (editId) {
    const goal = state.data.goals.find((g) => g.id === editId);
    if (!goal) return;
    document.getElementById('goalModalTitle').textContent = 'Edit Savings Goal';
    document.getElementById('goalId').value = goal.id;
    document.getElementById('goalTitle').value = goal.title;
    document.getElementById('goalTarget').value = goal.targetAmount;
    document.getElementById('goalSaved').value = goal.savedAmount;
    document.getElementById('goalDate').value = goal.targetDate;
  } else {
    document.getElementById('goalModalTitle').textContent = 'Create Savings Goal';
    const future = new Date();
    future.setMonth(future.getMonth() + 1);
    document.getElementById('goalDate').value = future.toISOString().slice(0, 10);
  }
  document.getElementById('goalModal').classList.add('open');
}

function openRecurringModal(editId = '') {
  const form = document.getElementById('recurringForm');
  form.reset();
  document.getElementById('recId').value = '';

  if (editId) {
    const rule = state.data.recurring.find((r) => r.id === editId);
    if (!rule) return;
    document.getElementById('recurringModalTitle').textContent = 'Edit Recurring Rule';
    document.getElementById('recId').value = rule.id;
    document.getElementById('recDesc').value = rule.description;
    document.getElementById('recAmount').value = rule.amount;
    document.getElementById('recCategory').value = rule.category;
    document.getElementById('recFreq').value = rule.frequency;
    document.getElementById('recNextDue').value = rule.nextDueDate;
    document.getElementById('recPayment').value = rule.paymentMethod || '';
  } else {
    document.getElementById('recurringModalTitle').textContent = 'Add Recurring Expense';
    document.getElementById('recNextDue').value = todayISO();
  }
  document.getElementById('recurringModal').classList.add('open');
}

async function removeSampleData() {
  const ok = await openConfirmModal({
    title: 'Remove Sample Data?',
    message: 'All entries marked [Sample] (expenses, sample goal, and sample recurring rule) will be removed. Your own entries stay untouched.',
    confirmText: 'Remove Sample Data',
    danger: false
  });
  if (!ok) return;

  state.data.expenses = state.data.expenses.filter((e) => !e.isSample);
  state.data.goals = state.data.goals.filter((g) => !g.isSample);
  state.data.recurring = state.data.recurring.filter((r) => !r.isSample);
  state.data.profile.isSampleLoaded = false;

  await saveAllUserData(state.session.uid, state.data, state.session.firebaseCtx);
  showToast('Sample data removed.', 'success');
  refreshAll();
}

/* ---------- Overview View ---------- */
function renderOverviewView(container) {
  const summary = calculateMonthSummary(state.data, state.selectedMonth);
  const breakdown = getCategoryBreakdown(summary.monthExpenses, summary.totalSpent);
  const health = calculateBudgetHealthScore(state.data, state.selectedMonth);
  const tips = generateSmartTips(state.data, state.selectedMonth);

  const recentTx = [...summary.monthExpenses]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);

  const pctClamped = Math.min(100, Math.max(0, summary.usagePercent));

  container.innerHTML = `
    <!-- 5 Summary Cards (numbers-only stat layout) -->
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-head">Available balance</div>
        <div class="kpi-value" style="color:${summary.availableBalance < 0 ? 'var(--danger)' : 'var(--text-primary)'};">
          ${formatINR(summary.availableBalance)}
        </div>
        <div class="kpi-meta tabular-nums">From ${formatINR(summary.pocketMoneyBalance)} allowance</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head" style="display:flex; justify-content:space-between; align-items:center;">
          <span>Monthly budget</span>
          <button type="button" id="ovEditBudgetBtn" class="btn btn-ghost btn-sm" style="height:24px; padding:0 6px; font-size:0.75rem;" title="Edit Monthly Budget">
            Edit
          </button>
        </div>
        <div class="kpi-value">${formatINR(summary.monthlyBudget)}</div>
        <div class="kpi-meta">${formatMonthLabel(state.selectedMonth)}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head">Total spent</div>
        <div class="kpi-value" style="color:var(--accent-teal-light);">${formatINR(summary.totalSpent)}</div>
        <div class="kpi-meta tabular-nums">${formatINR(summary.dailyAverage)}/day avg</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head">Remaining budget</div>
        <div class="kpi-value" style="color:${summary.remainingBudget < 0 ? 'var(--danger)' : 'var(--text-primary)'};">
          ${formatINR(summary.remainingBudget)}
        </div>
        <div class="kpi-meta tabular-nums">${summary.usagePercent.toFixed(1)}% of budget used</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head">Total expenses</div>
        <div class="kpi-value">${summary.expenseCount}</div>
        <div class="kpi-meta tabular-nums">${summary.totalExpenseCountAllTime} logged all-time</div>
      </div>
    </div>

    <!-- Monthly Spending Progress & Budget Warning -->
    <div class="card" style="margin-bottom:20px;">
      <div class="card-header" style="margin-bottom:12px;">
        <div>
          <h2 class="card-title">Monthly spending progress</h2>
          <p class="card-subtitle">${escapeHTML(summary.status.message)}</p>
        </div>
        <span class="badge ${summary.status.badgeClass}">${escapeHTML(summary.status.label)}</span>
      </div>
      <div class="progress-track" style="height:8px; margin-bottom:8px;">
        <div class="progress-fill ${summary.status.barClass}" style="width:${pctClamped}%;"></div>
      </div>
      <div class="tabular-nums" style="display:flex; justify-content:space-between; font-size:0.75rem; color:var(--text-muted);">
        <span>0%</span>
        <span>50% Normal</span>
        <span>80% Warning</span>
        <span>100% Limit</span>
      </div>
    </div>

    <!-- Budget Health Score + Smart Tips -->
    <div class="grid-overview-main">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Budget health score</h2>
            <p class="card-subtitle">100-point financial discipline formula</p>
          </div>
          <span class="badge ${health.badgeClass}">${health.total}/100 · ${health.rating}</span>
        </div>

        <div class="score-layout">
          <div class="score-ring" style="--score-pct:${health.total}; --score-color:${health.color};">
            <strong>${health.total}</strong>
            <span>of 100</span>
          </div>

          <div class="score-breakdown">
            ${health.components
              .map(
                (c) => `
              <div class="score-row">
                <div class="score-row-top">
                  <span>${escapeHTML(c.label)} <span style="color:var(--text-muted);">· ${escapeHTML(c.note)}</span></span>
                  <span>${c.score}/${c.max}</span>
                </div>
                <div class="progress-track" style="height:6px;">
                  <div class="progress-fill" style="width:${(c.score / c.max) * 100}%; background:${health.color};"></div>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Smart spending tips</h2>
            <p class="card-subtitle">Rule-based checks on current data</p>
          </div>
          <span class="badge badge-muted">Rule engine</span>
        </div>
        <div class="tip-list">
          ${tips
            .slice(0, 3)
            .map(
              (t) => `
            <div class="tip-item ${t.severity}">
              <div>
                <div style="font-size:0.875rem; font-weight:500; margin-bottom:2px;">${escapeHTML(t.title)}</div>
                <p style="font-size:0.8125rem; color:var(--text-secondary);">${escapeHTML(t.text)}</p>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    </div>

    <!-- Recent Transactions + Category Breakdown -->
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Recent transactions</h2>
            <p class="card-subtitle">${formatMonthLabel(state.selectedMonth)}</p>
          </div>
          <button type="button" id="ovViewAllExpBtn" class="btn btn-ghost btn-sm">View all</button>
        </div>

        ${
          recentTx.length === 0
            ? `
          <div class="empty-state">
            <i data-lucide="receipt"></i>
            <h4>No expenses this month</h4>
            <p>Use Add expense to record your first entry</p>
          </div>
        `
            : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Description</th><th>Category</th><th class="num">Amount</th><th></th></tr>
              </thead>
              <tbody>
                ${recentTx
                  .map(
                    (e) => `
                  <tr>
                    <td>
                      <div style="font-weight:500;">${escapeHTML(e.description)}</div>
                      <small class="tabular-nums" style="color:var(--text-muted); font-size:0.75rem;">${formatDate(e.date)}</small>
                    </td>
                    <td>
                      <span class="cat-pill"><span class="cat-dot" style="background:${getCategoryColor(e.category)};"></span>${escapeHTML(e.category)}</span>
                    </td>
                    <td class="num" style="font-weight:500;">${formatINR(e.amount)}</td>
                    <td style="text-align:right;">
                      <button type="button" class="btn btn-ghost btn-sm" data-ov-del="${escapeHTML(e.id)}" style="color:#fca5a5;" aria-label="Delete expense">
                        <i data-lucide="trash-2"></i>
                      </button>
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

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Category breakdown</h2>
            <p class="card-subtitle">Distribution across ${formatMonthLabel(state.selectedMonth)}</p>
          </div>
          <button type="button" id="ovOpenAnalyticsBtn" class="btn btn-ghost btn-sm">Charts</button>
        </div>

        ${
          breakdown.length === 0
            ? `
          <div class="empty-state">
            <i data-lucide="bar-chart-3"></i>
            <h4>No category data yet</h4>
            <p>Add expenses to see category percentages</p>
          </div>
        `
            : `
          <div style="display:grid; gap:12px;">
            ${breakdown
              .map(
                (b) => `
              <div>
                <div style="display:flex; justify-content:space-between; font-size:0.875rem; margin-bottom:6px;">
                  <span class="cat-pill"><span class="cat-dot" style="background:${b.color};"></span>${escapeHTML(b.category)}</span>
                  <span class="tabular-nums">${formatINR(b.amount)} · ${b.percentage.toFixed(1)}%</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width:${b.percentage.toFixed(1)}%; background:${b.color};"></div>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        `
        }
      </div>
    </div>
  `;

  container.querySelector('#ovEditBudgetBtn')?.addEventListener('click', openBudgetModal);
  container.querySelector('#ovViewAllExpBtn')?.addEventListener('click', () => switchView('expenses'));
  container.querySelector('#ovOpenAnalyticsBtn')?.addEventListener('click', () => switchView('analytics'));
  container.querySelectorAll('[data-ov-del]').forEach((btn) => {
    btn.addEventListener('click', () => deleteExpenseWithConfirm(state, btn.dataset.ovDel, refreshAll));
  });
}

/* ---------- View Routing & Global Refresh ---------- */
const handlers = {
  openExpenseModal,
  openBudgetModal,
  openGoalModal,
  openRecurringModal,
  removeSampleData,
  renderCurrentView,
  refreshAll
};

function renderCurrentView() {
  document.querySelectorAll('.app-view').forEach((sec) => sec.classList.add('hidden'));
  const target = document.getElementById(`view-${state.activeView}`);
  if (!target) return;
  target.classList.remove('hidden');

  const meta = VIEW_META[state.activeView] || VIEW_META.overview;
  document.getElementById('viewTitle').textContent = meta.title;
  document.getElementById('viewSubtitle').textContent = meta.subtitle;

  switch (state.activeView) {
    case 'overview':
      renderOverviewView(target);
      break;
    case 'expenses':
      renderExpensesView(target, state, handlers);
      break;
    case 'analytics':
      renderAnalyticsView(target, state, handlers);
      break;
    case 'goals':
      renderGoalsView(target, state, handlers);
      break;
    case 'recurring':
      renderRecurringView(target, state, handlers);
      break;
    case 'reminders':
      renderRemindersView(target, state, handlers);
      break;
    case 'reports':
      renderReportsView(target, state);
      break;
    case 'assistant':
      renderAssistantView(target, state);
      break;
    case 'profile':
      renderProfileView(target, state, handlers);
      break;
  }

  refreshIcons();
}

function updateSidebarChrome() {
  const { profile } = state.data;
  document.getElementById('sidebarUserName').textContent = profile.name || 'Student';
  document.getElementById('sidebarUsername').textContent = formatHandle(profile.username);
  document.getElementById('sidebarAvatar').textContent = (profile.name || 'S').trim().charAt(0).toUpperCase();

  const modePill = document.getElementById('storageModePill');
  const modeDot = document.getElementById('storageStatusDot');
  if (state.session.mode === 'firebase') {
    modePill.textContent = 'Firebase cloud mode';
    modeDot?.classList.add('cloud');
  } else {
    modePill.textContent = 'Local demo mode';
    modeDot?.classList.remove('cloud');
  }

  // Sample data banner visibility
  const hasSample =
    (state.data.expenses || []).some((e) => e.isSample) ||
    (state.data.goals || []).some((g) => g.isSample) ||
    (state.data.recurring || []).some((r) => r.isSample);
  document.getElementById('sampleDataBanner').classList.toggle('hidden', !hasSample);

  // Reminder badge
  const reminders = evaluateReminders(state.data, state.selectedMonth);
  const badge = document.getElementById('reminderCountBadge');
  badge.textContent = String(reminders.length);
  badge.classList.toggle('hidden', reminders.length === 0);
  maybeSendBrowserNotifications(reminders, state.data.settings);
}

function refreshAll() {
  updateSidebarChrome();
  renderCurrentView();
}

function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.sidebar-link[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  // Close mobile drawer
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('open');
  renderCurrentView();
}

function bindGlobalEvents() {
  // Sidebar navigation
  document.querySelectorAll('.sidebar-link[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // Mobile sidebar drawer
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  document.getElementById('openSidebarBtn').addEventListener('click', () => {
    sidebar.classList.add('open');
    overlay.classList.add('open');
  });
  const closeDrawer = () => {
    sidebar.classList.remove('open');
    overlay.classList.remove('open');
  };
  document.getElementById('closeSidebarBtn').addEventListener('click', closeDrawer);
  overlay.addEventListener('click', closeDrawer);

  // Global Month Picker
  const monthPicker = document.getElementById('globalMonthPicker');
  monthPicker.value = state.selectedMonth;
  monthPicker.addEventListener('change', (e) => {
    if (!e.target.value) return;
    state.selectedMonth = e.target.value;
    state.expenseFilters.month = e.target.value;
    refreshAll();
  });

  // Quick Add Expense
  document.getElementById('quickAddExpenseBtn').addEventListener('click', () => openExpenseModal());

  // Remove Sample Data Banner Button
  document.getElementById('removeSampleBtn').addEventListener('click', removeSampleData);

  // Logout
  document.getElementById('logoutBtn').addEventListener('click', () => logoutUser(state.session.firebaseCtx));

  // Modal close buttons
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop.open').forEach((m) => {
        if (m.id !== 'confirmModal') m.classList.remove('open');
      });
    }
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop && backdrop.id !== 'confirmModal') {
        backdrop.classList.remove('open');
      }
    });
  });

  // Expense Form Submit
  document.getElementById('expenseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('expId').value;
    const payload = {
      amount: document.getElementById('expAmount').value,
      category: document.getElementById('expCategory').value,
      description: document.getElementById('expDesc').value,
      date: document.getElementById('expDate').value,
      paymentMethod: document.getElementById('expPayment').value
    };

    try {
      await upsertExpense(state, payload, editId);
      closeModal('expenseModal');
      showToast(editId ? 'Expense updated' : 'Expense saved', 'success');
      refreshAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Budget Form Submit
  document.getElementById('budgetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await updateMonthlyBudget(
        state,
        state.selectedMonth,
        document.getElementById('budMonthAmount').value,
        document.getElementById('budPocketBalance').value
      );
      closeModal('budgetModal');
      showToast(`Budget updated for ${formatMonthLabel(state.selectedMonth)}.`, 'success');
      refreshAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Goal Form Submit
  document.getElementById('goalForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('goalId').value;
    try {
      await upsertGoal(
        state,
        {
          title: document.getElementById('goalTitle').value,
          targetAmount: document.getElementById('goalTarget').value,
          savedAmount: document.getElementById('goalSaved').value,
          targetDate: document.getElementById('goalDate').value
        },
        editId
      );
      closeModal('goalModal');
      showToast(editId ? 'Savings goal updated' : 'Savings goal created', 'success');
      refreshAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Recurring Form Submit
  document.getElementById('recurringForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = document.getElementById('recId').value;
    try {
      await upsertRecurringRule(
        state,
        {
          description: document.getElementById('recDesc').value,
          amount: document.getElementById('recAmount').value,
          category: document.getElementById('recCategory').value,
          frequency: document.getElementById('recFreq').value,
          nextDueDate: document.getElementById('recNextDue').value,
          paymentMethod: document.getElementById('recPayment').value
        },
        editId
      );
      closeModal('recurringModal');
      await processDueRecurringRules(state);
      showToast(editId ? 'Recurring rule updated' : 'Recurring rule saved', 'success');
      refreshAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

/* ---------- Boot Dashboard ---------- */
async function bootstrap() {
  populateSelectOptions();

  await requireAuth(async (session) => {
    state.session = session;
    const { loadUserData } = await import('./storage.js');
    state.data = await loadUserData(session.uid, session.userMeta, session.firebaseCtx);

    const autoAdded = await processDueRecurringRules(state);
    if (autoAdded > 0) {
      showToast(`Automatically logged ${autoAdded} due recurring expense${autoAdded > 1 ? 's' : ''}.`, 'info');
    }

    bindGlobalEvents();
    document.getElementById('loadingScreen').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    refreshAll();
  });
}

bootstrap();
