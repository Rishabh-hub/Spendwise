/**
 * Shared Constants, Formatting Helpers, Modals, and Toasts
 */

export const CATEGORIES = [
  { name: 'Food', color: '#14b8a6', icon: 'utensils' },
  { name: 'Transport', color: '#60a5fa', icon: 'bus' },
  { name: 'Education', color: '#e5a93c', icon: 'book-open' },
  { name: 'Entertainment', color: '#a78bfa', icon: 'film' },
  { name: 'Shopping', color: '#e55365', icon: 'shopping-bag' },
  { name: 'Recharge', color: '#38bdf8', icon: 'smartphone' },
  { name: 'Hostel', color: '#34d399', icon: 'home' },
  { name: 'Other', color: '#7a8396', icon: 'layers' }
];

export const PAYMENT_METHODS = ['UPI', 'Cash', 'Debit Card', 'Credit Card', 'Net Banking', 'Other'];

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2
});

/**
 * Format a numeric value in Indian Rupees (₹) with Indian comma grouping.
 * @param {number} value
 * @returns {string}
 */
export function formatINR(value) {
  const num = Number(value) || 0;
  return inrFormatter.format(num);
}

/**
 * Format YYYY-MM-DD into readable DD MMM YYYY.
 * @param {string} dateStr
 * @returns {string}
 */
export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const parts = String(dateStr).split('-');
  if (parts.length !== 3) return dateStr;
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

/**
 * Format YYYY-MM into readable Month YYYY (e.g., Dec 2026).
 * @param {string} monthKey
 * @returns {string}
 */
export function formatMonthLabel(monthKey) {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return monthKey || '';
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

/**
 * Returns local today's date as YYYY-MM-DD.
 * @returns {string}
 */
export function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns local current month as YYYY-MM.
 * @returns {string}
 */
export function getCurrentMonthKey() {
  return todayISO().slice(0, 7);
}

/**
 * Returns previous month key (YYYY-MM) for a given YYYY-MM.
 * @param {string} monthKey
 * @returns {string}
 */
export function getPreviousMonthKey(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Days in a YYYY-MM month.
 * @param {string} monthKey
 * @returns {number}
 */
export function getDaysInMonth(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/**
 * Generate a collision-resistant local ID.
 * @param {string} prefix
 * @returns {string}
 */
export function generateId(prefix = 'sw') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Escape HTML special characters to prevent XSS.
 * @param {unknown} str
 * @returns {string}
 */
export function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Re-render Lucide icons if loaded.
 */
export function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

/**
 * Display a toast notification.
 * @param {string} message
 * @param {'info'|'success'|'warning'|'error'} type
 * @param {number} durationMs
 */
export function showToast(message, type = 'info', durationMs = 3600) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.setAttribute('role', 'status');

  const iconName =
    type === 'success' ? 'check-circle-2' :
    type === 'error' ? 'alert-circle' :
    type === 'warning' ? 'alert-triangle' : 'info';

  toast.innerHTML = `
    <i data-lucide="${iconName}" aria-hidden="true"></i>
    <span style="flex:1;">${escapeHTML(message)}</span>
  `;
  container.appendChild(toast);
  refreshIcons();

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(6px)';
    toast.style.transition = 'all 180ms ease';
    setTimeout(() => toast.remove(), 200);
  }, durationMs);
}

/**
 * Trigger browser download for CSV/JSON exports.
 * @param {string} filename
 * @param {string} content
 * @param {string} mimeType
 */
export function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Accessible confirmation dialog modal.
 * @param {{title: string, message: string, confirmText?: string, danger?: boolean}} opts
 * @returns {Promise<boolean>}
 */
export function openConfirmModal({ title, message, confirmText = 'Confirm', danger = true }) {
  const modal = document.getElementById('confirmModal');
  if (!modal) {
    return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  }

  const titleEl = document.getElementById('confirmModalTitle');
  const msgEl = document.getElementById('confirmModalMsg');
  const okBtn = document.getElementById('confirmModalOk');
  const cancelBtn = document.getElementById('confirmModalCancel');
  const closeBtn = document.getElementById('confirmModalClose');

  titleEl.textContent = title;
  msgEl.textContent = message;
  okBtn.textContent = confirmText;
  okBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';

  modal.classList.add('open');

  return new Promise((resolve) => {
    const cleanup = (result) => {
      modal.classList.remove('open');
      okBtn.removeEventListener('click', onOk);
      cancelBtn.removeEventListener('click', onCancel);
      closeBtn?.removeEventListener('click', onCancel);
      modal.removeEventListener('click', onBackdrop);
      resolve(result);
    };
    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onBackdrop = (e) => {
      if (e.target === modal) cleanup(false);
    };

    okBtn.addEventListener('click', onOk);
    cancelBtn.addEventListener('click', onCancel);
    closeBtn?.addEventListener('click', onCancel);
    modal.addEventListener('click', onBackdrop);
  });
}

/**
 * Get category metadata color.
 * @param {string} category
 * @returns {string}
 */
export function getCategoryColor(category) {
  return CATEGORIES.find((c) => c.name === category)?.color || '#94a3b8';
}
