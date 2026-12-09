/**
 * Monthly Reports, Comparisons, CSV/JSON Exports & Print/PDF
 */

import { generateSmartTips, getCategoryBreakdown } from './analytics.js';
import { calculateMonthSummary } from './budget.js';
import { downloadFile, escapeHTML, formatDate, formatINR, formatMonthLabel, getPreviousMonthKey, showToast } from './utils.js';

/**
 * Convert expenses array to RFC-4180 CSV with UTF-8 BOM for clean Excel ₹ rendering.
 */
export function buildExpensesCSV(expenses) {
  const headers = ['Date', 'Description', 'Category', 'Amount (INR)', 'Payment Method', 'Source'];
  const escapeCell = (val) => {
    const s = String(val ?? '');
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rows = expenses.map((e) => [
    e.date,
    e.description,
    e.category,
    Number(e.amount).toFixed(2),
    e.paymentMethod || '',
    e.isSample ? 'Sample' : e.recurringRuleId ? 'Recurring' : 'Manual'
  ]);

  const csvBody = [headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\r\n');
  return '\uFEFF' + csvBody;
}

/**
 * Export all user data as JSON string.
 */
export function buildFullJSONExport(state) {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'SpendWise',
      profile: state.data.profile,
      budget: state.data.budget,
      expenses: state.data.expenses,
      goals: state.data.goals,
      recurring: state.data.recurring
    },
    null,
    2
  );
}

/**
 * Render Monthly Reports view.
 */
export function renderReportsView(container, state) {
  const summary = calculateMonthSummary(state.data, state.selectedMonth);
  const prevKey = getPreviousMonthKey(state.selectedMonth);
  const prevSummary = calculateMonthSummary(state.data, prevKey);
  const breakdown = getCategoryBreakdown(summary.monthExpenses, summary.totalSpent);
  const topExpenses = [...summary.monthExpenses]
    .sort((a, b) => Number(b.amount) - Number(a.amount))
    .slice(0, 5);
  const insights = generateSmartTips(state.data, state.selectedMonth);

  const diff = summary.totalSpent - prevSummary.totalSpent;
  const diffPct = prevSummary.totalSpent > 0 ? (diff / prevSummary.totalSpent) * 100 : null;

  container.innerHTML = `
    <div class="card" style="margin-bottom:20px;">
      <div class="card-header">
        <div>
          <h2 class="card-title">Monthly report · ${formatMonthLabel(state.selectedMonth)}</h2>
          <p class="card-subtitle">${escapeHTML(state.data.profile.name)} (@${escapeHTML(state.data.profile.username)})</p>
        </div>
        <div class="no-print" style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" id="exportCsvMonthBtn" class="btn btn-secondary btn-sm">
            <i data-lucide="file-spreadsheet"></i> Export month CSV
          </button>
          <button type="button" id="exportCsvAllBtn" class="btn btn-secondary btn-sm">
            <i data-lucide="download"></i> Export all CSV
          </button>
          <button type="button" id="exportJsonBtn" class="btn btn-secondary btn-sm">
            <i data-lucide="braces"></i> Export JSON
          </button>
          <button type="button" id="printReportBtn" class="btn btn-primary btn-sm">
            <i data-lucide="printer"></i> Print / Save PDF
          </button>
        </div>
      </div>

      <div class="grid-3" style="margin-bottom:20px;">
        <div class="card" style="background:var(--bg-card); padding:16px;">
          <small style="color:var(--text-muted);">Monthly total spending</small>
          <div class="tabular-nums" style="font-size:1.375rem; font-weight:500; margin-top:4px;">${formatINR(summary.totalSpent)}</div>
          <small class="tabular-nums" style="color:var(--text-muted);">${summary.expenseCount} transactions</small>
        </div>
        <div class="card" style="background:var(--bg-card); padding:16px;">
          <small style="color:var(--text-muted);">Remaining budget</small>
          <div class="tabular-nums" style="font-size:1.375rem; font-weight:500; margin-top:4px;">${formatINR(summary.remainingBudget)}</div>
          <small class="tabular-nums" style="color:var(--text-muted);">Out of ${formatINR(summary.monthlyBudget)}</small>
        </div>
        <div class="card" style="background:var(--bg-card); padding:16px;">
          <small style="color:var(--text-muted);">Vs ${formatMonthLabel(prevKey)}</small>
          <div class="tabular-nums" style="font-size:1.375rem; font-weight:500; margin-top:4px;">
            ${diff >= 0 ? '+' : '-'}${formatINR(Math.abs(diff))}
          </div>
          <small class="tabular-nums" style="color:var(--text-muted);">
            ${diffPct === null ? `Prev month ${formatINR(prevSummary.totalSpent)}` : `${diffPct >= 0 ? '+' : ''}${diffPct.toFixed(1)}% vs last month`}
          </small>
        </div>
      </div>

      <div class="grid-2">
        <div>
          <h3 style="font-size:0.9375rem; font-weight:500; margin-bottom:12px;">Category breakdown</h3>
          ${
            breakdown.length === 0
              ? `<p style="color:var(--text-muted); font-size:0.875rem;">No expenses recorded for ${formatMonthLabel(state.selectedMonth)}</p>`
              : `
            <div class="table-wrap">
              <table>
                <thead><tr><th>Category</th><th class="num">Amount</th><th class="num">Share</th></tr></thead>
                <tbody>
                  ${breakdown
                    .map(
                      (b) => `
                    <tr>
                      <td>${escapeHTML(b.category)}</td>
                      <td class="num" style="font-weight:500;">${formatINR(b.amount)}</td>
                      <td class="num">${b.percentage.toFixed(1)}%</td>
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

        <div>
          <h3 style="font-size:0.9375rem; font-weight:500; margin-bottom:12px;">Highest expenses</h3>
          ${
            topExpenses.length === 0
              ? `<p style="color:var(--text-muted); font-size:0.875rem;">No expenses recorded for ${formatMonthLabel(state.selectedMonth)}</p>`
              : `
            <div class="table-wrap">
              <table>
                <thead><tr><th>Description</th><th>Date</th><th class="num">Amount</th></tr></thead>
                <tbody>
                  ${topExpenses
                    .map(
                      (e) => `
                    <tr>
                      <td>${escapeHTML(e.description)}</td>
                      <td class="tabular-nums">${formatDate(e.date)}</td>
                      <td class="num" style="font-weight:500;">${formatINR(e.amount)}</td>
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
      </div>

      <div style="margin-top:20px;">
        <h3 style="font-size:0.9375rem; font-weight:500; margin-bottom:12px;">Spending insights</h3>
        <div class="tip-list">
          ${insights
            .map(
              (t) => `
            <div class="tip-item ${t.severity}">
              <div>
                <div style="font-weight:500; font-size:0.875rem;">${escapeHTML(t.title)}</div>
                <p style="font-size:0.8125rem; color:var(--text-secondary);">${escapeHTML(t.text)}</p>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    </div>
  `;

  container.querySelector('#exportCsvMonthBtn')?.addEventListener('click', () => {
    const csv = buildExpensesCSV(summary.monthExpenses);
    downloadFile(`spendwise-${state.selectedMonth}.csv`, csv, 'text/csv;charset=utf-8;');
    showToast(`Exported ${summary.monthExpenses.length} expenses to CSV.`, 'success');
  });

  container.querySelector('#exportCsvAllBtn')?.addEventListener('click', () => {
    const csv = buildExpensesCSV(state.data.expenses || []);
    downloadFile(`spendwise-all-expenses.csv`, csv, 'text/csv;charset=utf-8;');
    showToast(`Exported ${(state.data.expenses || []).length} total expenses to CSV.`, 'success');
  });

  container.querySelector('#exportJsonBtn')?.addEventListener('click', () => {
    const json = buildFullJSONExport(state);
    downloadFile(`spendwise-backup-${state.data.profile.username}.json`, json, 'application/json');
    showToast('Exported complete JSON backup.', 'success');
  });

  container.querySelector('#printReportBtn')?.addEventListener('click', () => {
    window.print();
  });
}
