/**
 * SpendWise Interactive Spending Assistant
 * Modular rule-based engine grounded strictly in the logged-in user's real data.
 * Designed with a clean provider interface so an external AI API can be plugged in later.
 */

import { calculateBudgetHealthScore, generateSmartTips, getCategoryBreakdown } from './analytics.js';
import { calculateMonthSummary } from './budget.js';
import { escapeHTML, formatINR, formatMonthLabel, getPreviousMonthKey } from './utils.js';

const QUICK_PROMPTS = [
  'How much have I spent this month?',
  'How much money is remaining?',
  'Which category costs me the most?',
  'Can I afford ₹500?',
  'How can I reduce spending?',
  'What is my budget health score?'
];

/**
 * Modular rule-based responder.
 * @param {string} rawQuestion
 * @param {object} state
 * @returns {Promise<string>}
 */
export async function generateAssistantReply(rawQuestion, state) {
  const q = String(rawQuestion || '').trim().toLowerCase();
  const monthKey = state.selectedMonth;
  const monthName = formatMonthLabel(monthKey);
  const summary = calculateMonthSummary(state.data, monthKey);
  const breakdown = getCategoryBreakdown(summary.monthExpenses, summary.totalSpent);
  const health = calculateBudgetHealthScore(state.data, monthKey);
  const tips = generateSmartTips(state.data, monthKey);

  if (!q) {
    return 'Ask me anything about your spending, remaining budget, affordability, or Budget Health Score.';
  }

  // 1. Affordability check e.g. "Can I afford ₹500?" or "afford 1200"
  const affordMatch = q.match(/afford[^0-9]*([0-9]+(?:\.[0-9]+)?)/) || q.match(/(?:buy|spend)\s*(?:₹|rs\.?|inr)?\s*([0-9]+(?:\.[0-9]+)?)/);
  if (affordMatch || q.includes('afford')) {
    const amount = affordMatch ? Number(affordMatch[1]) : null;
    if (!amount || amount <= 0) {
      return `Please specify an amount, e.g. "Can I afford ₹500?". Right now your remaining budget for ${monthName} is ${formatINR(summary.remainingBudget)} and your available pocket money balance is ${formatINR(summary.availableBalance)}.`;
    }

    const afterBudget = summary.remainingBudget - amount;
    const afterBalance = summary.availableBalance - amount;
    const daysRemaining = Math.max(1, summary.daysInMonth - summary.elapsedDays + 1);
    const newDailyAllowance = afterBudget > 0 ? afterBudget / daysRemaining : 0;

    if (afterBalance < 0) {
      return `No — spending ${formatINR(amount)} would exceed your available pocket money balance (${formatINR(summary.availableBalance)}) by ${formatINR(Math.abs(afterBalance))}.`;
    }
    if (summary.monthlyBudget > 0 && afterBudget < 0) {
      return `Caution: You have enough pocket money (${formatINR(summary.availableBalance)}), but spending ${formatINR(amount)} will push ${monthName} over your monthly budget by ${formatINR(Math.abs(afterBudget))}.`;
    }
    return `Yes, you can afford ${formatINR(amount)} in ${monthName}.\n• Remaining budget after purchase: ${formatINR(afterBudget)}\n• Remaining pocket balance: ${formatINR(afterBalance)}\n• Daily budget left for remaining ${daysRemaining} days: ${formatINR(newDailyAllowance)}/day.`;
  }

  // 2. Budget Health Score
  if (q.includes('health') || q.includes('score')) {
    const parts = health.components
      .map((c) => `• ${c.label}: ${c.score}/${c.max}`)
      .join('\n');
    return `Your Budget Health Score for ${monthName} is ${health.total}/100 (${health.rating}).\n\nBreakdown:\n${parts}`;
  }

  // 3. Highest spending category
  if (q.includes('category') || q.includes('most') || q.includes('highest') || q.includes('top')) {
    if (breakdown.length === 0) {
      return `You have not logged any expenses in ${monthName} yet, so there is no highest category.`;
    }
    const top = breakdown[0];
    const second = breakdown[1];
    let reply = `Your highest spending category in ${monthName} is ${top.category} at ${formatINR(top.amount)} (${top.percentage.toFixed(1)}% of your monthly spending).`;
    if (second) {
      reply += `\nSecond highest: ${second.category} at ${formatINR(second.amount)} (${second.percentage.toFixed(1)}%).`;
    }
    return reply;
  }

  // 4. Remaining money / balance
  if (q.includes('remaining') || q.includes('left') || q.includes('balance')) {
    return `For ${monthName}:\n• Monthly Budget Remaining: ${formatINR(summary.remainingBudget)} (out of ${formatINR(summary.monthlyBudget)})\n• Available Pocket Money Balance: ${formatINR(summary.availableBalance)}\n• Budget Used: ${summary.usagePercent.toFixed(1)}%`;
  }

  // 5. Total spent
  if (q.includes('spent') || q.includes('spend') && q.includes('how much') || q.includes('total')) {
    return `In ${monthName}, you have spent ${formatINR(summary.totalSpent)} across ${summary.expenseCount} expense${summary.expenseCount === 1 ? '' : 's'}.\nYour daily average is ${formatINR(summary.dailyAverage)}/day.`;
  }

  // 6. Reduce spending / tips / advice
  if (q.includes('reduce') || q.includes('save') || q.includes('tip') || q.includes('advice') || q.includes('control')) {
    const topTips = tips.slice(0, 3).map((t) => `• ${t.title}: ${t.text}`).join('\n');
    return `Here are personalized rule-based suggestions from your ${monthName} data:\n${topTips}`;
  }

  // 7. Month comparison
  if (q.includes('compare') || q.includes('last month') || q.includes('previous')) {
    const prevKey = getPreviousMonthKey(monthKey);
    const prev = calculateMonthSummary(state.data, prevKey);
    const diff = summary.totalSpent - prev.totalSpent;
    return `Comparison:\n• ${monthName}: ${formatINR(summary.totalSpent)}\n• ${formatMonthLabel(prevKey)}: ${formatINR(prev.totalSpent)}\n• Difference: ${diff >= 0 ? '+' : '-'}${formatINR(Math.abs(diff))}`;
  }

  // 8. Goals
  if (q.includes('goal')) {
    const goals = state.data.goals || [];
    if (goals.length === 0) {
      return 'You have not created any savings goals yet. Open "Savings Goals" from the sidebar to add one.';
    }
    const lines = goals.map((g) => `• ${g.title}: ${formatINR(g.savedAmount)} / ${formatINR(g.targetAmount)}`).join('\n');
    return `Your active savings goals:\n${lines}`;
  }

  // Default helpful summary
  return `I answer questions using your live ${monthName} data (rule-based engine). Try asking:\n• "How much have I spent this month?"\n• "How much money is remaining?"\n• "Which category costs me the most?"\n• "Can I afford ₹500?"\n• "What is my budget health score?"`;
}

/**
 * Render SpendWise Assistant view.
 */
export function renderAssistantView(container, state) {
  if (!Array.isArray(state.chatHistory) || state.chatHistory.length === 0) {
    state.chatHistory = [
      {
        role: 'bot',
        text: `Hi ${state.data.profile.name}. I answer questions using your actual expenses, budget, and savings goals (rule-based, with no fabricated figures).`
      }
    ];
  }

  container.innerHTML = `
    <div class="assistant-shell">
      <div class="chat-box">
        <div class="card-header" style="padding:16px 20px; margin-bottom:0; border-bottom:1px solid var(--border-subtle);">
          <div>
            <h2 class="card-title">SpendWise assistant</h2>
            <p class="card-subtitle">Rule-based Q&amp;A using ${formatMonthLabel(state.selectedMonth)} data</p>
          </div>
          <span class="badge badge-teal">Live data</span>
        </div>

        <div id="chatMessages" class="chat-messages">
          ${state.chatHistory
            .map(
              (m) => `<div class="chat-msg ${m.role}">${escapeHTML(m.text)}</div>`
            )
            .join('')}
        </div>

        <form id="assistantForm" class="chat-input-bar">
          <input type="text" id="assistantInput" class="form-control" placeholder="Ask e.g. Can I afford ₹500" autocomplete="off" required />
          <button type="submit" class="btn btn-primary">Send</button>
        </form>
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:4px;">Suggested questions</h3>
        <p class="card-subtitle" style="margin-bottom:12px;">Click a prompt to query your actual numbers</p>
        <div class="quick-prompts">
          ${QUICK_PROMPTS.map(
            (p) => `<button type="button" class="quick-prompt-btn" data-prompt="${escapeHTML(p)}">${escapeHTML(p)}</button>`
          ).join('')}
        </div>
      </div>
    </div>
  `;

  const msgBox = container.querySelector('#chatMessages');
  msgBox.scrollTop = msgBox.scrollHeight;

  const submitQuery = async (text) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    state.chatHistory.push({ role: 'user', text: trimmed });
    const reply = await generateAssistantReply(trimmed, state);
    state.chatHistory.push({ role: 'bot', text: reply });
    renderAssistantView(container, state);
  };

  container.querySelector('#assistantForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = container.querySelector('#assistantInput');
    submitQuery(input.value);
  });

  container.querySelectorAll('[data-prompt]').forEach((btn) => {
    btn.addEventListener('click', () => submitQuery(btn.dataset.prompt));
  });
}
