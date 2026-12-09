/**
 * Analytics, Chart.js Visualizations, Budget Health Score (100 pts) & Smart Spending Tips
 */

import { calculateMonthSummary, getMonthlyBudgetLimit } from './budget.js';
import { CATEGORIES, escapeHTML, formatINR, formatMonthLabel, getCategoryColor, getPreviousMonthKey } from './utils.js';

let chartInstances = {
  doughnut: null,
  bar: null,
  line: null
};

function destroyCharts() {
  Object.keys(chartInstances).forEach((key) => {
    if (chartInstances[key]) {
      chartInstances[key].destroy();
      chartInstances[key] = null;
    }
  });
}

/**
 * Compute category breakdown for a list of expenses.
 */
export function getCategoryBreakdown(expenses, totalSpent) {
  const map = new Map();
  CATEGORIES.forEach((c) => map.set(c.name, 0));
  expenses.forEach((e) => {
    map.set(e.category, (map.get(e.category) || 0) + Number(e.amount || 0));
  });

  return Array.from(map.entries())
    .map(([category, amount]) => ({
      category,
      amount,
      percentage: totalSpent > 0 ? (amount / totalSpent) * 100 : 0,
      color: getCategoryColor(category)
    }))
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

/**
 * Calculate the 100-point Budget Health Score:
 * - Spending pace: 50
 * - Budget left: 20
 * - Category balance: 15
 * - Savings habit: 15
 */
export function calculateBudgetHealthScore(data, monthKey) {
  const summary = calculateMonthSummary(data, monthKey);
  const breakdown = getCategoryBreakdown(summary.monthExpenses, summary.totalSpent);

  // 1. Spending pace (max 50)
  let paceScore = 0;
  if (summary.monthlyBudget > 0) {
    if (summary.totalSpent === 0) {
      paceScore = 50;
    } else {
      const spendRatio = summary.totalSpent / summary.monthlyBudget;
      const timeRatio = summary.elapsedDays / summary.daysInMonth;
      const excessPace = Math.max(0, spendRatio - (timeRatio + 0.05));
      paceScore = Math.max(0, Math.round(50 * (1 - excessPace * 1.6)));
    }
  }

  // 2. Budget left (max 20)
  let budgetLeftScore = 0;
  if (summary.monthlyBudget > 0) {
    const remRatio = Math.max(0, summary.remainingBudget / summary.monthlyBudget);
    budgetLeftScore = Math.min(20, Math.round(remRatio * 20));
  }

  // 3. Category balance (max 15)
  let categoryScore = 10;
  if (breakdown.length > 0) {
    const topPct = breakdown[0].percentage;
    if (topPct <= 35) categoryScore = 15;
    else if (topPct <= 50) categoryScore = 11;
    else if (topPct <= 70) categoryScore = 7;
    else categoryScore = 3;
  }

  // 4. Savings habit (max 15)
  const goals = data.goals || [];
  let savingsScore = 0;
  if (goals.length > 0) savingsScore += 7;
  const totalSaved = goals.reduce((s, g) => s + Number(g.savedAmount || 0), 0);
  if (totalSaved > 0) savingsScore += 5;
  if (summary.monthlyBudget > 0 && summary.remainingBudget > 0) savingsScore += 3;
  savingsScore = Math.min(15, savingsScore);

  const total = Math.min(100, Math.max(0, paceScore + budgetLeftScore + categoryScore + savingsScore));

  let rating = 'At Risk';
  let color = '#f43f5e';
  let badgeClass = 'badge-danger';
  if (total >= 80) {
    rating = 'Excellent';
    color = '#10b981';
    badgeClass = 'badge-success';
  } else if (total >= 60) {
    rating = 'Good';
    color = '#14b8a6';
    badgeClass = 'badge-teal';
  } else if (total >= 40) {
    rating = 'Needs Attention';
    color = '#f59e0b';
    badgeClass = 'badge-warning';
  }

  return {
    total,
    rating,
    color,
    badgeClass,
    components: [
      { label: 'Spending Pace', score: paceScore, max: 50, note: 'Spend rate vs days elapsed' },
      { label: 'Budget Left', score: budgetLeftScore, max: 20, note: 'Remaining monthly cushion' },
      { label: 'Category Balance', score: categoryScore, max: 15, note: 'Diversified vs single-category spike' },
      { label: 'Savings Habit', score: savingsScore, max: 15, note: 'Active goals & positive savings' }
    ]
  };
}

/**
 * Rule-based Smart Spending Tips (strictly deterministic, no fake AI claims).
 */
export function generateSmartTips(data, monthKey) {
  const summary = calculateMonthSummary(data, monthKey);
  const breakdown = getCategoryBreakdown(summary.monthExpenses, summary.totalSpent);
  const prevKey = getPreviousMonthKey(monthKey);
  const prevSummary = calculateMonthSummary(data, prevKey);
  const tips = [];

  if (summary.monthlyBudget > 0 && summary.projectedSpend > summary.monthlyBudget && summary.totalSpent > 0) {
    tips.push({
      severity: 'danger',
      title: 'Projected to Exceed Monthly Budget',
      text: `At ${formatINR(summary.dailyAverage)}/day, you are on track to spend ${formatINR(summary.projectedSpend)} this month — above your ${formatINR(summary.monthlyBudget)} budget.`
    });
  }

  if (breakdown.length > 0 && breakdown[0].percentage > 40) {
    tips.push({
      severity: 'warning',
      title: `${breakdown[0].category} Dominates Spending`,
      text: `${breakdown[0].category} accounts for ${breakdown[0].percentage.toFixed(1)}% (${formatINR(breakdown[0].amount)}) of your spending this month. Consider setting a weekly cap.`
    });
  }

  const entertainment = breakdown.find((b) => b.category === 'Entertainment');
  if (entertainment && (entertainment.percentage > 25 || entertainment.amount > 1500)) {
    tips.push({
      severity: 'warning',
      title: 'Entertainment Spend is Elevated',
      text: `Entertainment is at ${formatINR(entertainment.amount)} (${entertainment.percentage.toFixed(1)}% of total spend). Student discounts or free campus events can help cut costs.`
    });
  }

  if (prevSummary.totalSpent > 0 && summary.totalSpent > prevSummary.totalSpent) {
    const incPct = ((summary.totalSpent - prevSummary.totalSpent) / prevSummary.totalSpent) * 100;
    tips.push({
      severity: 'info',
      title: 'Higher Than Last Month',
      text: `Spending is up ${incPct.toFixed(0)}% compared with ${formatMonthLabel(prevKey)} (${formatINR(prevSummary.totalSpent)}).`
    });
  }

  if ((data.goals || []).length === 0) {
    tips.push({
      severity: 'info',
      title: 'No Savings Goal Created Yet',
      text: 'Create at least one savings goal (e.g. emergency fund, books, or gadgets) to improve your Budget Health Score.'
    });
  }

  if (summary.recommendedDaily > 0 && summary.dailyAverage > summary.recommendedDaily * 1.15) {
    tips.push({
      severity: 'warning',
      title: 'Daily Pace Above Target',
      text: `Your daily average (${formatINR(summary.dailyAverage)}) exceeds the recommended ${formatINR(summary.recommendedDaily)}/day pace.`
    });
  }

  if (tips.length === 0) {
    tips.push({
      severity: 'success',
      title: 'Solid Financial Discipline',
      text: summary.totalSpent === 0
        ? 'No overspending alerts for this month. Log expenses as you spend to keep insights accurate.'
        : 'Your spending pace, category balance, and budget buffer look healthy this month!'
    });
  }

  return tips;
}

/**
 * Get last 6 months totals relative to selectedMonth.
 */
export function getLastSixMonthsSeries(data, endMonthKey) {
  const [y, m] = endMonthKey.split('-').map(Number);
  const result = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const spent = (data.expenses || [])
      .filter((e) => String(e.date).startsWith(key))
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    result.push({
      key,
      label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
      spent,
      budget: getMonthlyBudgetLimit(data.budget, key)
    });
  }
  return result;
}

/**
 * Render Budget & Analytics view with Chart.js graphs.
 */
export function renderAnalyticsView(container, state, handlers) {
  destroyCharts();

  const summary = calculateMonthSummary(state.data, state.selectedMonth);
  const breakdown = getCategoryBreakdown(summary.monthExpenses, summary.totalSpent);
  const prevKey = getPreviousMonthKey(state.selectedMonth);
  const prevSummary = calculateMonthSummary(state.data, prevKey);
  const monthSeries = getLastSixMonthsSeries(state.data, state.selectedMonth);

  const highestCat = breakdown[0] || null;
  const delta = summary.totalSpent - prevSummary.totalSpent;
  const deltaText =
    prevSummary.totalSpent === 0
      ? summary.totalSpent > 0
        ? 'No spend recorded last month'
        : 'Both months at ₹0'
      : `${delta >= 0 ? '+' : '-'}${formatINR(Math.abs(delta))} (${((Math.abs(delta) / prevSummary.totalSpent) * 100).toFixed(1)}% ${delta >= 0 ? 'more' : 'less'})`;

  const pctClamped = Math.min(100, Math.max(0, summary.usagePercent));

  container.innerHTML = `
    <!-- Budget Control Card -->
    <div class="card" style="margin-bottom:20px;">
      <div class="card-header">
        <div>
          <h2 class="card-title">Monthly budget · ${formatMonthLabel(state.selectedMonth)}</h2>
          <p class="card-subtitle">${escapeHTML(summary.status.message)}</p>
        </div>
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span class="badge ${summary.status.badgeClass}">${escapeHTML(summary.status.label)}</span>
          <button type="button" id="analyticsEditBudgetBtn" class="btn btn-secondary btn-sm">
            <i data-lucide="sliders-horizontal"></i> Edit budget
          </button>
        </div>
      </div>

      <div class="tabular-nums" style="display:flex; justify-content:space-between; font-size:0.875rem; margin-bottom:8px;">
        <span>Spent ${formatINR(summary.totalSpent)} of ${formatINR(summary.monthlyBudget)}</span>
        <span>${summary.usagePercent.toFixed(1)}% used</span>
      </div>
      <div class="progress-track" style="height:8px;">
        <div class="progress-fill ${summary.status.barClass}" style="width:${pctClamped}%;"></div>
      </div>

      <div class="grid-3" style="margin-top:16px;">
        <div class="card" style="background:var(--bg-card); padding:16px;">
          <small style="color:var(--text-muted);">Highest category</small>
          <div class="tabular-nums" style="font-weight:500; font-size:1rem; margin-top:4px;">
            ${highestCat ? `${escapeHTML(highestCat.category)} · ${formatINR(highestCat.amount)}` : 'No data yet'}
          </div>
        </div>
        <div class="card" style="background:var(--bg-card); padding:16px;">
          <small style="color:var(--text-muted);">Average daily spending</small>
          <div class="tabular-nums" style="font-weight:500; font-size:1rem; margin-top:4px;">
            ${formatINR(summary.dailyAverage)} <span style="font-size:0.75rem; color:var(--text-muted);">/ day</span>
          </div>
        </div>
        <div class="card" style="background:var(--bg-card); padding:16px;">
          <small style="color:var(--text-muted);">Vs ${formatMonthLabel(prevKey)}</small>
          <div class="tabular-nums" style="font-weight:500; font-size:1rem; margin-top:4px;">${escapeHTML(deltaText)}</div>
        </div>
      </div>
    </div>

    <!-- Primary Chart (2fr) + Ranked Category Breakdown List (1fr) -->
    <div class="grid-analytics-main">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Monthly spending comparison</h3>
            <p class="card-subtitle">Six-month spend vs monthly budget</p>
          </div>
        </div>
        ${
          monthSeries.every((m) => m.spent === 0)
            ? `<div class="empty-state"><i data-lucide="bar-chart-3"></i><h4>No monthly history</h4><p>Six-month comparison appears once expenses are logged</p></div>`
            : `<div class="chart-box"><canvas id="chartBar"></canvas></div>`
        }
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Category share</h3>
            <p class="card-subtitle">${formatMonthLabel(state.selectedMonth)}</p>
          </div>
        </div>
        ${
          breakdown.length === 0
            ? `<div class="empty-state"><p>No expenses logged in ${formatMonthLabel(state.selectedMonth)}</p></div>`
            : `
          <div style="display:grid; gap:12px;">
            ${breakdown
              .map(
                (item) => `
              <div>
                <div style="display:flex; justify-content:space-between; font-size:0.8125rem; margin-bottom:6px;">
                  <span class="cat-pill"><span class="cat-dot" style="background:${item.color};"></span>${escapeHTML(item.category)}</span>
                  <span class="tabular-nums">${formatINR(item.amount)} · ${item.percentage.toFixed(1)}%</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill" style="width:${item.percentage.toFixed(1)}%; background:${item.color};"></div>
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

    <!-- Secondary Charts Row -->
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Daily spending trend</h3>
            <p class="card-subtitle">${formatMonthLabel(state.selectedMonth)}</p>
          </div>
        </div>
        ${
          summary.monthExpenses.length === 0
            ? `<div class="empty-state"><i data-lucide="trending-up"></i><h4>No trend data</h4><p>Add expenses to plot daily spending</p></div>`
            : `<div class="chart-box-sm"><canvas id="chartLine"></canvas></div>`
        }
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">Spending by category</h3>
            <p class="card-subtitle">${formatMonthLabel(state.selectedMonth)}</p>
          </div>
        </div>
        ${
          breakdown.length === 0
            ? `<div class="empty-state"><i data-lucide="pie-chart"></i><h4>No category data</h4><p>Add expenses for this month to view category distribution</p></div>`
            : `<div class="chart-box-sm"><canvas id="chartDoughnut"></canvas></div>`
        }
      </div>
    </div>
  `;

  container.querySelector('#analyticsEditBudgetBtn')?.addEventListener('click', handlers.openBudgetModal);

  if (typeof window.Chart === 'undefined') return;

  const tickColor = '#7a8396';
  const gridColor = 'rgba(238, 240, 245, 0.06)';
  const monoFont = { family: "'IBM Plex Mono', monospace", size: 11 };

  // 1. Doughnut Chart
  const doughnutCanvas = container.querySelector('#chartDoughnut');
  if (doughnutCanvas && breakdown.length > 0) {
    chartInstances.doughnut = new window.Chart(doughnutCanvas, {
      type: 'doughnut',
      data: {
        labels: breakdown.map((b) => b.category),
        datasets: [
          {
            data: breakdown.map((b) => b.amount),
            backgroundColor: breakdown.map((b) => b.color),
            borderColor: '#11151e',
            borderWidth: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'right', labels: { color: '#a4abbb', boxWidth: 10, font: { size: 12 } } }
        }
      }
    });
  }

  // 2. Bar Chart (6-month comparison — primary teal vs muted slate budget)
  const barCanvas = container.querySelector('#chartBar');
  if (barCanvas && monthSeries.some((m) => m.spent > 0)) {
    chartInstances.bar = new window.Chart(barCanvas, {
      type: 'bar',
      data: {
        labels: monthSeries.map((m) => m.label),
        datasets: [
          {
            label: 'Spent (₹)',
            data: monthSeries.map((m) => m.spent),
            backgroundColor: '#14b8a6',
            borderRadius: 4
          },
          {
            label: 'Budget (₹)',
            data: monthSeries.map((m) => m.budget),
            backgroundColor: 'rgba(164, 171, 187, 0.18)',
            borderColor: 'rgba(164, 171, 187, 0.35)',
            borderWidth: 1,
            borderRadius: 4
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { ticks: { color: tickColor, font: monoFont }, grid: { display: false } },
          y: { ticks: { color: tickColor, font: monoFont }, grid: { color: gridColor }, beginAtZero: true }
        },
        plugins: {
          legend: { labels: { color: '#a4abbb', boxWidth: 10 } }
        }
      }
    });
  }

  // 3. Line Chart (daily trend within month)
  const lineCanvas = container.querySelector('#chartLine');
  if (lineCanvas && summary.monthExpenses.length > 0) {
    const days = Array.from({ length: summary.daysInMonth }, (_, i) => i + 1);
    const dailyTotals = days.map((day) => {
      const dd = String(day).padStart(2, '0');
      const targetDate = `${state.selectedMonth}-${dd}`;
      return summary.monthExpenses
        .filter((e) => e.date === targetDate)
        .reduce((s, e) => s + Number(e.amount || 0), 0);
    });

    chartInstances.line = new window.Chart(lineCanvas, {
      type: 'line',
      data: {
        labels: days.map((d) => String(d)),
        datasets: [
          {
            label: 'Daily spend (₹)',
            data: dailyTotals,
            borderColor: '#14b8a6',
            backgroundColor: 'rgba(20, 184, 166, 0.10)',
            borderWidth: 2,
            tension: 0.25,
            fill: true,
            pointRadius: 2.5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { ticks: { color: tickColor, font: monoFont }, grid: { display: false } },
          y: { ticks: { color: tickColor, font: monoFont }, grid: { color: gridColor }, beginAtZero: true }
        },
        plugins: {
          legend: { labels: { color: '#a4abbb', boxWidth: 10 } }
        }
      }
    });
  }
}
