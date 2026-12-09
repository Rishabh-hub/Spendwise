/**
 * Reminders Engine & Browser Notification Integration
 */

import { calculateMonthSummary } from './budget.js';
import { saveUserSlice } from './storage.js';
import { escapeHTML, formatDate, formatINR, showToast, todayISO } from './utils.js';

const notifiedSessionKeys = new Set();

/**
 * Evaluate all active reminders based on current data and user preferences.
 */
export function evaluateReminders(data, monthKey) {
  const prefs = data.settings?.reminders || {};
  const summary = calculateMonthSummary(data, monthKey);
  const today = todayISO();
  const reminders = [];

  // 1. Budget >= 100%
  if (prefs.budget100 !== false && summary.monthlyBudget > 0 && summary.usagePercent >= 100) {
    reminders.push({
      id: `bud100_${monthKey}`,
      type: 'danger',
      title: summary.usagePercent > 100 ? 'Monthly Budget Exceeded' : '100% Monthly Budget Reached',
      message:
        summary.usagePercent > 100
          ? `You have exceeded your ${formatINR(summary.monthlyBudget)} budget by ${formatINR(Math.abs(summary.remainingBudget))}.`
          : `You have reached 100% (${formatINR(summary.totalSpent)}) of your monthly budget.`
    });
  } else if (prefs.budget80 !== false && summary.monthlyBudget > 0 && summary.usagePercent >= 80) {
    // 2. Budget >= 80%
    reminders.push({
      id: `bud80_${monthKey}`,
      type: 'warning',
      title: 'Budget Nearing Limit (80%+)',
      message: `You have used ${summary.usagePercent.toFixed(0)}% of your monthly budget. Only ${formatINR(summary.remainingBudget)} remains.`
    });
  }

  // 3. Upcoming recurring expenses (next 3 days)
  if (prefs.recurringDue !== false) {
    const todayDt = new Date(today);
    (data.recurring || []).forEach((rule) => {
      if (!rule.enabled || !rule.nextDueDate) return;
      const diffDays = Math.ceil((new Date(rule.nextDueDate) - todayDt) / (1000 * 60 * 60 * 24));
      if (diffDays >= 0 && diffDays <= 3) {
        reminders.push({
          id: `rec_${rule.id}_${rule.nextDueDate}`,
          type: 'info',
          title: 'Upcoming Recurring Expense',
          message: `"${rule.description}" (${formatINR(rule.amount)}) is due ${diffDays === 0 ? 'today' : `in ${diffDays} day${diffDays > 1 ? 's' : ''} (${formatDate(rule.nextDueDate)})`}.`
        });
      }
    });
  }

  // 4. Upcoming savings goal deadlines (within 14 days)
  if (prefs.goalDeadline !== false) {
    const todayDt = new Date(today);
    (data.goals || []).forEach((g) => {
      if (!g.targetDate || Number(g.savedAmount) >= Number(g.targetAmount)) return;
      const diffDays = Math.ceil((new Date(g.targetDate) - todayDt) / (1000 * 60 * 60 * 24));
      if (diffDays >= 0 && diffDays <= 14) {
        const left = Number(g.targetAmount) - Number(g.savedAmount);
        reminders.push({
          id: `goal_${g.id}_${g.targetDate}`,
          type: 'warning',
          title: 'Upcoming Savings Goal Deadline',
          message: `"${g.title}" target date is ${formatDate(g.targetDate)} (${diffDays} day${diffDays === 1 ? '' : 's'} left). ${formatINR(left)} remaining.`
        });
      }
    });
  }

  // 5. No expense logged today
  if (prefs.noExpenseToday !== false) {
    const loggedToday = (data.expenses || []).some((e) => e.date === today);
    if (!loggedToday) {
      reminders.push({
        id: `no_exp_${today}`,
        type: 'info',
        title: 'No Expense Logged Today',
        message: `You haven't recorded any expenses for ${formatDate(today)} yet. Even small canteen spends add up!`
      });
    }
  }

  return reminders;
}

/**
 * Dispatch optional browser notifications for new high-priority reminders.
 */
export function maybeSendBrowserNotifications(reminders, settings) {
  if (!settings?.reminders?.browserNotifications) return;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

  reminders
    .filter((r) => r.type === 'danger' || r.type === 'warning')
    .forEach((r) => {
      if (notifiedSessionKeys.has(r.id)) return;
      notifiedSessionKeys.add(r.id);
      try {
        new Notification(`SpendWise: ${r.title}`, { body: r.message });
      } catch {
        // Ignore browser-specific notification restrictions
      }
    });
}

/**
 * Render Reminders view.
 */
export function renderRemindersView(container, state, handlers) {
  const reminders = evaluateReminders(state.data, state.selectedMonth);
  const prefs = state.data.settings?.reminders || {};
  const notifSupported = typeof Notification !== 'undefined';
  const permission = notifSupported ? Notification.permission : 'unsupported';

  container.innerHTML = `
    <div class="grid-overview-main">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Active reminders</h2>
            <p class="card-subtitle">Budget thresholds, due bills, goal deadlines and daily logs</p>
          </div>
          <span class="badge ${reminders.length > 0 ? 'badge-warning' : 'badge-success'}">${reminders.length} active</span>
        </div>

        ${
          reminders.length === 0
            ? `
          <div class="empty-state">
            <i data-lucide="bell"></i>
            <h4>All caught up</h4>
            <p>No active reminders based on your preferences</p>
          </div>
        `
            : `
          <div class="reminder-list">
            ${reminders
              .map(
                (r) => `
              <div class="tip-item ${r.type}">
                <i data-lucide="${r.type === 'danger' ? 'alert-octagon' : r.type === 'warning' ? 'alert-triangle' : 'bell'}" style="margin-top:2px;"></i>
                <div>
                  <div style="font-weight:500; margin-bottom:2px;">${escapeHTML(r.title)}</div>
                  <p style="font-size:0.875rem; color:var(--text-secondary);">${escapeHTML(r.message)}</p>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        `
        }
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Notification settings</h3>
            <p class="card-subtitle">Browser &amp; rule preferences</p>
          </div>
        </div>

        <div style="display:grid; gap:12px; margin-bottom:16px;">
          <div style="padding:12px; background:var(--bg-card); border-radius:var(--radius-md); border:1px solid var(--border-subtle);">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
              <span style="font-size:0.875rem; font-weight:500;">Browser notifications</span>
              <span class="badge ${permission === 'granted' ? 'badge-success' : permission === 'denied' ? 'badge-danger' : 'badge-muted'}">
                ${escapeHTML(permission)}
              </span>
            </div>
            <p style="font-size:0.8125rem; color:var(--text-muted); margin-bottom:12px;">
              ${
                !notifSupported
                  ? 'Desktop notifications are not supported in this browser'
                  : permission === 'denied'
                  ? 'Permission was denied. Allow notifications in site settings to receive alerts'
                  : 'Optional desktop alerts for 80% and 100% budget thresholds'
              }
            </p>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              ${
                notifSupported && permission !== 'granted' && permission !== 'denied'
                  ? `<button type="button" id="reqNotifPermBtn" class="btn btn-primary btn-sm">Enable permission</button>`
                  : ''
              }
              ${
                permission === 'granted'
                  ? `<button type="button" id="testNotifBtn" class="btn btn-secondary btn-sm">Send test notification</button>`
                  : ''
              }
            </div>
          </div>

          <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:0.9rem;">
            <span>Budget reaches 80%</span>
            <input type="checkbox" class="rem-pref-toggle" data-pref="budget80" ${prefs.budget80 !== false ? 'checked' : ''} />
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:0.9rem;">
            <span>Budget reaches / exceeds 100%</span>
            <input type="checkbox" class="rem-pref-toggle" data-pref="budget100" ${prefs.budget100 !== false ? 'checked' : ''} />
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:0.9rem;">
            <span>Upcoming recurring expenses</span>
            <input type="checkbox" class="rem-pref-toggle" data-pref="recurringDue" ${prefs.recurringDue !== false ? 'checked' : ''} />
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:0.9rem;">
            <span>Savings goal deadlines</span>
            <input type="checkbox" class="rem-pref-toggle" data-pref="goalDeadline" ${prefs.goalDeadline !== false ? 'checked' : ''} />
          </label>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:0.9rem;">
            <span>No expense logged today</span>
            <input type="checkbox" class="rem-pref-toggle" data-pref="noExpenseToday" ${prefs.noExpenseToday !== false ? 'checked' : ''} />
          </label>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#reqNotifPermBtn')?.addEventListener('click', async () => {
    try {
      const result = await Notification.requestPermission();
      state.data.settings.reminders.browserNotifications = result === 'granted';
      await saveUserSlice(state.session.uid, 'settings', state.data.settings, state.session.firebaseCtx);
      showToast(
        result === 'granted' ? 'Browser notifications enabled!' : `Notification permission: ${result}`,
        result === 'granted' ? 'success' : 'warning'
      );
      handlers.refreshAll();
    } catch {
      showToast('Could not request notification permission.', 'error');
    }
  });

  container.querySelector('#testNotifBtn')?.addEventListener('click', () => {
    try {
      new Notification('SpendWise Reminder Test', {
        body: 'Notifications are active and ready to alert you on budget thresholds.'
      });
      showToast('Test notification sent.', 'success');
    } catch {
      showToast('Unable to display desktop notification in this environment.', 'warning');
    }
  });

  container.querySelectorAll('.rem-pref-toggle').forEach((chk) => {
    chk.addEventListener('change', async () => {
      state.data.settings.reminders[chk.dataset.pref] = chk.checked;
      await saveUserSlice(state.session.uid, 'settings', state.data.settings, state.session.firebaseCtx);
      showToast('Reminder preference saved.', 'success');
      handlers.refreshAll();
    });
  });
}
