/**
 * Monthly Budget Management & Threshold Calculation
 */

import { saveUserSlice } from './storage.js';
import { formatINR, getCurrentMonthKey, getDaysInMonth } from './utils.js';

/**
 * Get the configured budget limit for a specific month (YYYY-MM).
 */
export function getMonthlyBudgetLimit(budgetState, monthKey) {
  const perMonth = budgetState?.monthlyBudgets?.[monthKey];
  if (typeof perMonth === 'number' && perMonth >= 0) {
    return perMonth;
  }
  return Number(budgetState?.defaultMonthlyLimit) || 0;
}

/**
 * Compute comprehensive monthly summary metrics for a selected month.
 */
export function calculateMonthSummary(data, monthKey) {
  const monthExpenses = (data.expenses || []).filter((e) => String(e.date).startsWith(monthKey));
  const totalSpent = monthExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const monthlyBudget = getMonthlyBudgetLimit(data.budget, monthKey);
  const remainingBudget = monthlyBudget - totalSpent;
  const pocketMoneyBalance = Number(data.budget?.pocketMoneyBalance ?? 0);
  const availableBalance = pocketMoneyBalance - totalSpent;

  const usagePercent = monthlyBudget > 0 ? (totalSpent / monthlyBudget) * 100 : (totalSpent > 0 ? 100 : 0);

  const daysInMonth = getDaysInMonth(monthKey);
  const currentMonth = getCurrentMonthKey();
  let elapsedDays = daysInMonth;
  if (monthKey === currentMonth) {
    elapsedDays = Math.max(1, new Date().getDate());
  } else if (monthKey > currentMonth) {
    elapsedDays = 1;
  }

  const dailyAverage = totalSpent / elapsedDays;
  const recommendedDaily = monthlyBudget > 0 ? monthlyBudget / daysInMonth : 0;
  const projectedSpend = dailyAverage * daysInMonth;

  // Budget threshold status: 50%, 80%, 100%, >100%
  let status = {
    level: 'normal',
    label: 'Healthy Pace',
    badgeClass: 'badge-success',
    barClass: '',
    message: 'Your spending is comfortably within your monthly budget.'
  };

  if (monthlyBudget <= 0) {
    status = {
      level: 'unset',
      label: 'No Budget Set',
      badgeClass: 'badge-muted',
      barClass: '',
      message: 'Set a monthly budget to unlock pace tracking and alerts.'
    };
  } else if (usagePercent > 100) {
    status = {
      level: 'over',
      label: 'Over Budget',
      badgeClass: 'badge-danger',
      barClass: 'is-danger',
      message: `Over budget by ${formatINR(Math.abs(remainingBudget))}. Pause non-essential spending.`
    };
  } else if (usagePercent >= 100) {
    status = {
      level: 'reached',
      label: '100% Budget Reached',
      badgeClass: 'badge-danger',
      barClass: 'is-danger',
      message: 'You have reached 100% of your monthly budget limit.'
    };
  } else if (usagePercent >= 80) {
    status = {
      level: 'warning',
      label: '80% Warning',
      badgeClass: 'badge-warning',
      barClass: 'is-warning',
      message: `Careful: ${usagePercent.toFixed(0)}% of your budget is used with ${formatINR(remainingBudget)} left.`
    };
  } else if (usagePercent >= 50) {
    status = {
      level: 'progress',
      label: '50%+ Used',
      badgeClass: 'badge-teal',
      barClass: '',
      message: `Normal progress: ${usagePercent.toFixed(0)}% used so far this month.`
    };
  }

  return {
    monthKey,
    monthExpenses,
    expenseCount: monthExpenses.length,
    totalExpenseCountAllTime: (data.expenses || []).length,
    totalSpent,
    monthlyBudget,
    remainingBudget,
    pocketMoneyBalance,
    availableBalance,
    usagePercent,
    daysInMonth,
    elapsedDays,
    dailyAverage,
    recommendedDaily,
    projectedSpend,
    status
  };
}

/**
 * Save updated budget for a specific month and pocket money balance.
 */
export async function updateMonthlyBudget(state, monthKey, monthlyAmount, pocketBalance) {
  const limit = Number(monthlyAmount);
  const pocket = Number(pocketBalance);

  if (!Number.isFinite(limit) || limit <= 0) {
    throw new Error('Monthly budget must be greater than ₹0.');
  }
  if (!Number.isFinite(pocket) || pocket < 0) {
    throw new Error('Pocket money balance cannot be negative.');
  }

  const nextBudget = {
    ...(state.data.budget || {}),
    defaultMonthlyLimit: limit,
    pocketMoneyBalance: Math.round(pocket * 100) / 100,
    monthlyBudgets: {
      ...(state.data.budget?.monthlyBudgets || {}),
      [monthKey]: Math.round(limit * 100) / 100
    }
  };

  state.data.budget = nextBudget;
  await saveUserSlice(state.session.uid, 'budget', nextBudget, state.session.firebaseCtx);
}
