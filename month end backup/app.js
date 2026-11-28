/**
 * Month End – Monthly Expense Tracker
 * Vanilla JavaScript implementation
 * 
 * Features:
 * - Dynamic expense tracking & calculation (Total, Budget Left, Daily Average)
 * - Category breakdown & progress indicators
 * - Month filtering (defaults to current month)
 * - LocalStorage persistence
 * - Input validation & error feedback
 * - Search & category filtering in History
 * - Tab navigation (Dashboard, History, Settings)
 */

// -----------------------------------------------------------------------------
// 1. Storage Keys & State
// -----------------------------------------------------------------------------
const STORAGE_KEYS = {
  EXPENSES: 'month_end_expenses_v1',
  BUDGETS: 'month_end_budgets_v1'
};

// Supabase client (created in import "./supabase.js";)
const db = window.supabaseClient;

// Application State
const state = {
  expenses: [],
  budgets: {}, // { 'YYYY-MM': { Overall: n, Food: n, ... } }
  selectedMonth: '', // Format: 'YYYY-MM'
  currentView: 'dashboard',
  user: null
};

// Category Colors for breakdown progress bars
const CATEGORY_COLORS = {
  Food: '#f97316',
  Travel: '#3b82f6',
  Shopping: '#ec4899',
  Bills: '#8b5cf6',
  Others: '#64748b'
};

// -----------------------------------------------------------------------------
// 2. DOM Elements Cache
// -----------------------------------------------------------------------------
const elements = {
  // Navigation & Views
  navItems: document.querySelectorAll('.nav-item'),
  views: {
    dashboard: document.getElementById('dashboardView'),
    history: document.getElementById('historyView'),
    settings: document.getElementById('settingsView')
  },
  mobileMenuBtn: document.getElementById('mobileMenuBtn'),
  sidebar: document.getElementById('sidebar'),
  sidebarBackdrop: document.getElementById('sidebarBackdrop'),
  viewAllBtn: document.getElementById('viewAllBtn'),

  // Month Selector
  monthSelect: document.getElementById('monthSelect'),

  // Summary Displays
  totalSpentDisplay: document.getElementById('totalSpentDisplay'),
  budgetLeftDisplay: document.getElementById('budgetLeftDisplay'),
  dailyAverageDisplay: document.getElementById('dailyAverageDisplay'),

  // Add Expense Form
  expenseForm: document.getElementById('expenseForm'),
  expenseNameInput: document.getElementById('expenseName'),
  expenseAmountInput: document.getElementById('expenseAmount'),
  expenseCategorySelect: document.getElementById('expenseCategory'),
  expenseDateInput: document.getElementById('expenseDate'),
  formErrorMessage: document.getElementById('formErrorMessage'),

  // Category Breakdown
  categoryEmptyState: document.getElementById('categoryEmptyState'),
  categoryBreakdownContainer: document.getElementById('categoryBreakdownContainer'),
  categoryBreakdownList: document.getElementById('categoryBreakdownList'),

  // Recent Expenses
  recentEmptyState: document.getElementById('recentEmptyState'),
  recentExpensesContainer: document.getElementById('recentExpensesContainer'),
  recentExpensesTbody: document.getElementById('recentExpensesTbody'),

  // History View
  historySearchInput: document.getElementById('historySearchInput'),
  historyCategoryFilter: document.getElementById('historyCategoryFilter'),
  historyExpensesTbody: document.getElementById('historyExpensesTbody'),
  historyTableContainer: document.getElementById('historyTableContainer'),
  historyEmptyState: document.getElementById('historyEmptyState'),

  // Settings
  budgetForm: document.getElementById('budgetForm'),
  monthlyBudgetInput: document.getElementById('monthlyBudgetInput'),
  budgetStatusMessage: document.getElementById('budgetStatusMessage'),
  exportDataBtn: document.getElementById('exportDataBtn'),
  resetDataBtn: document.getElementById('resetDataBtn'),

  budgetLeftLabel: document.getElementById('budgetLeftLabel'),
  todaySpentDisplay: document.getElementById('todaySpentDisplay'),
  weekSpentDisplay: document.getElementById('weekSpentDisplay'),
  topCategoryDisplay: document.getElementById('topCategoryDisplay'),
  monthlyHistoryList: document.getElementById('monthlyHistoryList'),
  monthlyHistoryEmpty: document.getElementById('monthlyHistoryEmpty'),
  historySortSelect: document.getElementById('historySortSelect'),
  budgetCategorySelect: document.getElementById('budgetCategory'),
  logoutBtn: document.getElementById('logoutBtn'),
  userEmail: document.getElementById('userEmail'),

  // Toast
  toast: document.getElementById('toastNotification')
};

// -----------------------------------------------------------------------------
// 3. Helper Functions (Formatting & Dates)
// -----------------------------------------------------------------------------

/**
 * Format a number as Indian Rupee currency (e.g. ₹1,250)
 */
function formatCurrency(amount) {
  const n = roundMoney(amount);
  const abs = Math.abs(n);
  const hasPaise = Math.round(abs * 100) % 100 !== 0;
  const text = abs.toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2
  });
  return (n < 0 ? '-₹' : '₹') + text;
}

/**
 * Round to 2 decimals (avoids 0.1 + 0.2 style float errors)
 */
function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/**
 * Today's date as 'YYYY-MM-DD' in LOCAL time
 * (toISOString() uses UTC and gives the wrong day/month early morning in India)
 */
function getTodayString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Keep the form's date inside the month currently being viewed
 */
function syncFormDateToMonth() {
  const input = elements.expenseDateInput;
  if (!input || (input.value && input.value.startsWith(state.selectedMonth))) return;
  input.value = state.selectedMonth === getCurrentYearMonth()
    ? getTodayString()
    : `${state.selectedMonth}-01`;
}

/**
 * Get the current 'YYYY-MM' string
 */
function getCurrentYearMonth() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Format a 'YYYY-MM' string to human-readable month (e.g. 'November 2026')
 */
function formatMonthName(yearMonthStr) {
  const [year, month] = yearMonthStr.split('-');
  const date = new Date(Number(year), Number(month) - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

/**
 * Format 'YYYY-MM-DD' into readable date (e.g. '16 Nov 2026')
 */
function formatDate(dateString) {
  if (!dateString) return '';
  const [year, month, day] = dateString.split('-');
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Get total days in a given 'YYYY-MM' month
 */
function getDaysInMonth(yearMonthStr) {
  const [year, month] = yearMonthStr.split('-').map(Number);
  return new Date(year, month, 0).getDate();
}

/**
 * Show a floating toast message for user feedback
 */
let toastTimeout;
function showToast(message) {
  if (!elements.toast) return;
  elements.toast.textContent = message;
  elements.toast.classList.add('show');

  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    elements.toast.classList.remove('show');
  }, 2500);
}

// -----------------------------------------------------------------------------
// 4. LocalStorage Management
// -----------------------------------------------------------------------------

/**
 * Fetch all expenses and budgets of the signed-in user from Supabase.
 * (Row Level Security guarantees only this user's rows come back.)
 */
function toAppExpense(r) {
  return { id: r.id, name: r.title, amount: Number(r.amount), category: r.category,
           date: r.expense_date, createdAt: r.created_at };
}

async function loadAllData() {
  const rows = [];
  for (let from = 0; ; from += 1000) {            // page through >1000 rows
    const { data, error } = await db.from('expenses').select('*')
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) break;
  }
  state.expenses = rows.map(toAppExpense);

  const { data: b, error: bErr } = await db.from('budgets').select('*');
  if (bErr) throw bErr;
  state.budgets = {};                              // { 'YYYY-MM': { Overall: n, Food: n, ... } }
  b.forEach(r => {
    const ym = `${r.year}-${String(r.month).padStart(2, '0')}`;
    (state.budgets[ym] ||= {})[r.category] = Number(r.monthly_limit);
  });
}

/**
 * One-time import of data saved in this browser by the old LocalStorage version
 */
async function migrateLocalData() {
  if (localStorage.getItem('month_end_migration_declined')) return;
  let old, oldB;
  try {
    old = JSON.parse(localStorage.getItem(STORAGE_KEYS.EXPENSES) || '[]');
    oldB = JSON.parse(localStorage.getItem(STORAGE_KEYS.BUDGETS) || '{}');
  } catch { return; }
  old = Array.isArray(old) ? old.filter(e => e && e.name && Number(e.amount) > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(e.date) && CATEGORY_COLORS[e.category]) : [];
  const budgets = Object.entries(oldB && typeof oldB === 'object' ? oldB : {})
    .filter(([ym, v]) => /^\d{4}-\d{2}$/.test(ym) && Number(v) > 0);
  if (!old.length && !budgets.length) return;

  if (!window.confirm(`Found ${old.length} expense(s) saved in this browser. Import them into your account?`)) {
    localStorage.setItem('month_end_migration_declined', '1');
    return;
  }
  try {
    for (let i = 0; i < old.length; i += 500) {
      const chunk = old.slice(i, i + 500).map(e => ({
        user_id: state.user.id, title: String(e.name).trim().slice(0, 60),
        amount: roundMoney(e.amount), category: e.category, expense_date: e.date
      }));
      const { error } = await db.from('expenses').insert(chunk);
      if (error) throw error;
    }
    if (budgets.length) {
      const { error } = await db.from('budgets').upsert(budgets.map(([ym, v]) => ({
        user_id: state.user.id, category: 'Overall', monthly_limit: roundMoney(v),
        year: Number(ym.slice(0, 4)), month: Number(ym.slice(5, 7))
      })), { onConflict: 'user_id,category,month,year' });
      if (error) throw error;
    }
    localStorage.removeItem(STORAGE_KEYS.EXPENSES);
    localStorage.removeItem(STORAGE_KEYS.BUDGETS);
    showToast('Imported your old data.');
  } catch (e) {
    console.error(e);
    showToast('Import failed: ' + e.message);
  }
}



// -----------------------------------------------------------------------------
// 5. Month Selector Setup
// -----------------------------------------------------------------------------

/**
 * Populate the Month dropdown with past, current, and upcoming months
 */
function populateMonthSelector() {
  const select = elements.monthSelect;
  if (!select) return;

  select.innerHTML = '';

  // Collect unique months from expenses, plus current month and surrounding 6 months
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0-indexed

  const monthSet = new Set();

  // Add past 6 months to next 6 months
  for (let offset = -6; offset <= 6; offset++) {
    const d = new Date(currentYear, currentMonth + offset, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthSet.add(ym);
  }

  // Also include any months present in expenses
  state.expenses.forEach(expense => {
    if (expense.date) {
      const ym = expense.date.substring(0, 7);
      monthSet.add(ym);
    }
  });

  // Sort descending (newest first)
  const sortedMonths = Array.from(monthSet).sort().reverse();

  sortedMonths.forEach(ym => {
    const option = document.createElement('option');
    option.value = ym;
    option.textContent = formatMonthName(ym);
    if (ym === state.selectedMonth) {
      option.selected = true;
    }
    select.appendChild(option);
  });
}

// -----------------------------------------------------------------------------
// 6. Expense Calculations & Summary Cards
// -----------------------------------------------------------------------------

/**
 * Filter expenses for the currently selected month
 */
function getSelectedMonthExpenses() {
  return state.expenses.filter(expense => {
    return expense.date && expense.date.startsWith(state.selectedMonth);
  });
}

/**
 * Recalculate summary metrics: Total Spent, Budget Left, Daily Average
 */
function updateSummaryCards() {
  const monthExpenses = getSelectedMonthExpenses();

  // 1. Total Spent
  const totalSpent = roundMoney(monthExpenses.reduce((sum, item) => sum + Number(item.amount), 0));
  elements.totalSpentDisplay.textContent = formatCurrency(totalSpent);

  // 2. Budget Left
  const currentMonthBudget = (state.budgets[state.selectedMonth] || {}).Overall;
  if (currentMonthBudget !== undefined && currentMonthBudget !== null && currentMonthBudget > 0) {
    const budgetLeft = roundMoney(currentMonthBudget - totalSpent);
    elements.budgetLeftDisplay.textContent = formatCurrency(Math.abs(budgetLeft));
    elements.budgetLeftLabel.textContent = budgetLeft < 0 ? 'Over Budget By' : 'Budget Left';
    if (budgetLeft < 0) {
      elements.budgetLeftDisplay.style.color = '#ef4444'; // Red when over budget
    } else {
      elements.budgetLeftDisplay.style.color = '';
    }
  } else {
    // No budget set: don't show a misleading ₹0
    elements.budgetLeftDisplay.textContent = 'Not set';
    elements.budgetLeftLabel.textContent = 'Budget Left';
    elements.budgetLeftDisplay.style.color = '';
  }

  // 3. Daily Average
  // If viewing current month, average by days elapsed so far; if past month, by total days in month
  const currentYM = getCurrentYearMonth();
  const totalDaysInMonth = getDaysInMonth(state.selectedMonth);
  let divisorDays = totalDaysInMonth;

  if (state.selectedMonth === currentYM) {
    const today = new Date().getDate();
    divisorDays = Math.max(1, today);
  }

  const dailyAverage = totalSpent > 0 ? (totalSpent / divisorDays) : 0;
  elements.dailyAverageDisplay.textContent = formatCurrency(Math.round(dailyAverage));
}

// -----------------------------------------------------------------------------
// 7. Category Breakdown Rendering
// -----------------------------------------------------------------------------

/**
 * Render category spending list with percentage progress bars
 */
function renderCategoryBreakdown() {
  const monthExpenses = getSelectedMonthExpenses();

  if (monthExpenses.length === 0) {
    elements.categoryEmptyState.classList.remove('hidden');
    elements.categoryBreakdownContainer.classList.add('hidden');
    return;
  }

  elements.categoryEmptyState.classList.add('hidden');
  elements.categoryBreakdownContainer.classList.remove('hidden');

  // Compute category totals
  const categoryTotals = {
    Food: 0,
    Travel: 0,
    Shopping: 0,
    Bills: 0,
    Others: 0
  };

  let overallTotal = 0;

  monthExpenses.forEach(exp => {
    const cat = exp.category || 'Others';
    const amt = Number(exp.amount) || 0;
    if (categoryTotals[cat] !== undefined) {
      categoryTotals[cat] += amt;
    } else {
      categoryTotals.Others += amt;
    }
    overallTotal += amt;
  });

  // Sort categories by amount descending
  const sortedCategories = Object.entries(categoryTotals)
    .filter(([_, amount]) => amount > 0)
    .sort((a, b) => b[1] - a[1]);

  elements.categoryBreakdownList.innerHTML = '';

  sortedCategories.forEach(([category, amount]) => {
    const percentage = overallTotal > 0 ? Math.round((amount / overallTotal) * 100) : 0;
    const accentColor = CATEGORY_COLORS[category] || CATEGORY_COLORS.Others;

    const catLimit = (state.budgets[state.selectedMonth] || {})[category];
    const catOver = catLimit > 0 && amount > catLimit;
    const limitHtml = catLimit > 0
      ? `<span class="category-percentage"${catOver ? ' style="color:#ef4444"' : ''}>/ ${formatCurrency(catLimit)}${catOver ? ' – exceeded' : ''}</span>`
      : '';

    const itemEl = document.createElement('div');
    itemEl.className = 'category-item';

    itemEl.innerHTML = `
      <div class="category-item-header">
        <div class="category-name-group">
          <span class="category-dot" style="background-color: ${accentColor}"></span>
          <span>${category}</span>
        </div>
        <div class="category-amount-group">
          <span class="category-amount">${formatCurrency(amount)}</span>
          <span class="category-percentage">(${percentage}%)</span>
          ${limitHtml}
        </div>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width: ${percentage}%; background-color: ${accentColor}"></div>
      </div>
    `;

    elements.categoryBreakdownList.appendChild(itemEl);
  });
}

// -----------------------------------------------------------------------------
// 8. Recent Expenses Rendering (Dashboard)
// -----------------------------------------------------------------------------

/**
 * Render the 5 most recent expenses for the selected month on the dashboard
 */
function renderRecentExpenses() {
  const monthExpenses = getSelectedMonthExpenses();

  if (monthExpenses.length === 0) {
    elements.recentEmptyState.classList.remove('hidden');
    elements.recentExpensesContainer.classList.add('hidden');
    return;
  }

  elements.recentEmptyState.classList.add('hidden');
  elements.recentExpensesContainer.classList.remove('hidden');

  // Sort by date descending (newest first)
  const sorted = [...monthExpenses].sort((a, b) => new Date(b.date) - new Date(a.date));
  const recent = sorted.slice(0, 5);

  elements.recentExpensesTbody.innerHTML = '';

  recent.forEach(expense => {
    const tr = createExpenseTableRow(expense);
    elements.recentExpensesTbody.appendChild(tr);
  });
}

// -----------------------------------------------------------------------------
// 9. History Table Rendering
// -----------------------------------------------------------------------------

/**
 * Create a single table row for an expense item
 */
function createExpenseTableRow(expense) {
  const tr = document.createElement('tr');
  const safeCat = CATEGORY_COLORS[expense.category] ? expense.category : 'Others';
  const catClass = `badge-${safeCat.toLowerCase()}`;

  tr.innerHTML = `
    <td><strong>${escapeHtml(expense.name)}</strong></td>
    <td><span class="badge ${catClass}">${safeCat}</span></td>
    <td class="expense-date-cell">${formatDate(expense.date)}</td>
    <td class="text-right expense-amount-cell">${formatCurrency(expense.amount)}</td>
    <td class="text-center">
      <button class="btn-delete" data-id="${escapeHtml(expense.id)}" title="Delete expense" aria-label="Delete ${escapeHtml(expense.name)}">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="3 6 5 6 21 6"></polyline>
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          <line x1="10" y1="11" x2="10" y2="17"></line>
          <line x1="14" y1="11" x2="14" y2="17"></line>
        </svg>
      </button>
    </td>
  `;

  // Attach delete event
  const deleteBtn = tr.querySelector('.btn-delete');
  deleteBtn.addEventListener('click', () => {
    handleDeleteExpense(expense.id, expense.name);
  });

  return tr;
}

/**
 * Filter and render the full History view
 */
function renderHistoryView() {
  const monthExpenses = getSelectedMonthExpenses();
  const searchTerm = (elements.historySearchInput.value || '').trim().toLowerCase();
  const selectedCat = elements.historyCategoryFilter.value;

  // Filter based on search & category
  const filtered = monthExpenses.filter(expense => {
    const matchesSearch = !searchTerm || expense.name.toLowerCase().includes(searchTerm);
    const matchesCategory = selectedCat === 'ALL' || expense.category === selectedCat;
    return matchesSearch && matchesCategory;
  });

  // Sort descending by date
  const dir = elements.historySortSelect.value === 'asc' ? 1 : -1;
  filtered.sort((a, b) => dir * (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  elements.historyExpensesTbody.innerHTML = '';

  if (filtered.length === 0) {
    elements.historyTableContainer.classList.add('hidden');
    elements.historyEmptyState.classList.remove('hidden');
  } else {
    elements.historyTableContainer.classList.remove('hidden');
    elements.historyEmptyState.classList.add('hidden');

    filtered.forEach(expense => {
      const tr = createExpenseTableRow(expense);
      elements.historyExpensesTbody.appendChild(tr);
    });
  }
}

/**
 * Sanitize strings to avoid HTML injection
 */
function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

// -----------------------------------------------------------------------------
// 10. Add & Delete Expense Actions
// -----------------------------------------------------------------------------

/**
 * Handle form submission for adding a new expense (saved to Supabase)
 */
async function handleAddExpense(event) {
  event.preventDefault();
  const err = elements.formErrorMessage;
  err.textContent = '';

  const name = elements.expenseNameInput.value.trim();
  const amount = parseFloat(elements.expenseAmountInput.value.trim());
  const category = elements.expenseCategorySelect.value;
  const date = elements.expenseDateInput.value;

  if (!name) { err.textContent = 'Please enter an expense name.'; elements.expenseNameInput.focus(); return; }
  if (name.length > 60) { err.textContent = 'Expense name must be 60 characters or fewer.'; return; }
  if (isNaN(amount) || amount <= 0) { err.textContent = 'Please enter a valid amount greater than ₹0.'; elements.expenseAmountInput.focus(); return; }
  if (amount >= 1e10) { err.textContent = 'Amount is too large.'; return; }
  if (!category) { err.textContent = 'Please select a category.'; elements.expenseCategorySelect.focus(); return; }
  if (!date) { err.textContent = 'Please select a date.'; elements.expenseDateInput.focus(); return; }

  const btn = elements.expenseForm.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = 'Adding…';
  const { data, error } = await db.from('expenses')
    .insert({ user_id: state.user.id, title: name, amount: roundMoney(amount), category, expense_date: date })
    .select().single();
  btn.disabled = false;
  btn.textContent = 'Add Expense';

  if (error) {
    console.error(error);
    err.textContent = 'Could not save expense: ' + error.message;
    return;
  }

  state.expenses.unshift(toAppExpense(data));

  const expenseMonth = date.slice(0, 7);
  if (expenseMonth !== state.selectedMonth) {
    state.selectedMonth = expenseMonth;
    populateMonthSelector();
  }

  elements.expenseNameInput.value = '';
  elements.expenseAmountInput.value = '';
  elements.expenseCategorySelect.selectedIndex = 0;
  elements.expenseNameInput.focus();

  updateUI();
  showToast(`Added "${name}" (${formatCurrency(amount)})`);
}

/**
 * Handle expense deletion (removed from Supabase)
 */
async function handleDeleteExpense(expenseId, expenseName) {
  if (!window.confirm(`Are you sure you want to delete "${expenseName}"?`)) return;

  const { error } = await db.from('expenses').delete().eq('id', expenseId);
  if (error) {
    console.error(error);
    showToast('Could not delete: ' + error.message);
    return;
  }
  state.expenses = state.expenses.filter(item => item.id !== expenseId);
  updateUI();
  showToast(`Deleted "${expenseName}"`);
}

// -----------------------------------------------------------------------------
// 11. Settings & Budget Management
// -----------------------------------------------------------------------------

/**
 * Populate settings view with the selected category's budget for the selected month
 */
function syncSettingsView() {
  const cat = elements.budgetCategorySelect.value || 'Overall';
  const budgets = state.budgets[state.selectedMonth] || {};
  const month = formatMonthName(state.selectedMonth);
  elements.monthlyBudgetInput.value = budgets[cat] ?? '';

  const entries = Object.entries(budgets).map(([c, v]) => `${c}: ${formatCurrency(v)}`);
  elements.budgetStatusMessage.textContent = entries.length
    ? `Budgets for ${month} – ${entries.join(' · ')}`
    : `No budgets configured for ${month}.`;
  elements.budgetStatusMessage.style.color = entries.length ? '#15803d' : '#64748b';
}

/**
 * Save / update / clear a budget (Overall or per category) for the selected month
 */
async function handleSaveBudget(event) {
  event.preventDefault();
  const cat = elements.budgetCategorySelect.value;
  const value = elements.monthlyBudgetInput.value.trim();
  const [year, month] = state.selectedMonth.split('-').map(Number);
  const label = `${cat === 'Overall' ? 'Overall' : cat} budget`;

  if (value === '') {
    const { error } = await db.from('budgets').delete()
      .eq('user_id', state.user.id).eq('category', cat).eq('month', month).eq('year', year);
    if (error) { showToast('Could not clear budget: ' + error.message); return; }
    if (state.budgets[state.selectedMonth]) delete state.budgets[state.selectedMonth][cat];
    updateUI(); syncSettingsView();
    showToast(`${label} cleared for ${formatMonthName(state.selectedMonth)}`);
    return;
  }

  const limit = parseFloat(value);
  if (isNaN(limit) || limit <= 0 || limit >= 1e10) {
    showToast('Enter a budget above ₹0, or leave it empty to clear.');
    return;
  }

  const { error } = await db.from('budgets').upsert(
    { user_id: state.user.id, category: cat, monthly_limit: roundMoney(limit), month, year },
    { onConflict: 'user_id,category,month,year' }
  );
  if (error) { console.error(error); showToast('Could not save budget: ' + error.message); return; }

  (state.budgets[state.selectedMonth] ||= {})[cat] = roundMoney(limit);
  updateUI(); syncSettingsView();
  showToast(`${label} saved: ${formatCurrency(limit)} for ${formatMonthName(state.selectedMonth)}`);
}

/**
 * Export data as downloadable JSON
 */
function handleExportData() {
  const exportPayload = {
    appName: 'Month End',
    exportDate: new Date().toISOString(),
    expenses: state.expenses,
    budgets: state.budgets
  };

  const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
  const blobUrl = URL.createObjectURL(blob);
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute('href', blobUrl);
  downloadAnchor.setAttribute('download', `month-end-backup-${getCurrentYearMonth()}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);

  showToast('Expense data exported successfully.');
}

/**
 * Delete ALL of this user's expenses and budgets from Supabase
 */
async function handleResetData() {
  if (!window.confirm('Are you sure you want to clear all data? This action cannot be undone.')) return;

  const e1 = await db.from('expenses').delete().eq('user_id', state.user.id);
  const e2 = await db.from('budgets').delete().eq('user_id', state.user.id);
  if (e1.error || e2.error) {
    showToast('Could not clear data: ' + (e1.error || e2.error).message);
    return;
  }
  state.expenses = [];
  state.budgets = {};
  state.selectedMonth = getCurrentYearMonth();
  populateMonthSelector();
  elements.expenseDateInput.value = getTodayString();
  updateUI();
  syncSettingsView();
  showToast('All expense data has been cleared.');
}

/**
 * Sign out and go back to the login page
 */
async function handleLogout() {
  await db.auth.signOut();
  window.location.replace('login.html');
}

/**
 * Extra dashboard cards: today, this week (Mon–today), top category of selected month
 */
function updateExtraCards() {
  const today = getTodayString();
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const weekStart = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  let todayTotal = 0, weekTotal = 0;
  state.expenses.forEach(e => {
    if (e.date === today) todayTotal += e.amount;
    if (e.date >= weekStart && e.date <= today) weekTotal += e.amount;
  });
  elements.todaySpentDisplay.textContent = formatCurrency(todayTotal);
  elements.weekSpentDisplay.textContent = formatCurrency(weekTotal);

  const totals = {};
  getSelectedMonthExpenses().forEach(e => {
    const c = CATEGORY_COLORS[e.category] ? e.category : 'Others';
    totals[c] = (totals[c] || 0) + e.amount;
  });
  const top = Object.entries(totals).sort((a, b) => b[1] - a[1])[0];
  elements.topCategoryDisplay.textContent = top ? `${top[0]} · ${formatCurrency(top[1])}` : '—';
}

/**
 * Monthly spending history (all months that have expenses, latest 12)
 */
function renderMonthlyHistory() {
  const totals = {};
  state.expenses.forEach(e => { const ym = e.date.slice(0, 7); totals[ym] = (totals[ym] || 0) + e.amount; });
  const months = Object.keys(totals).sort().reverse().slice(0, 12);

  elements.monthlyHistoryEmpty.classList.toggle('hidden', months.length > 0);
  elements.monthlyHistoryList.classList.toggle('hidden', months.length === 0);
  if (!months.length) return;

  const max = Math.max(...months.map(m => totals[m]));
  elements.monthlyHistoryList.innerHTML = months.map(ym => {
    const total = totals[ym];
    const limit = (state.budgets[ym] || {}).Overall;
    const over = limit > 0 && total > limit;
    const pct = Math.max(2, Math.round((total / max) * 100));
    return `
      <div class="category-item">
        <div class="category-item-header">
          <div class="category-name-group"><span>${formatMonthName(ym)}</span></div>
          <div class="category-amount-group">
            <span class="category-amount">${formatCurrency(total)}</span>
            ${over ? '<span class="category-percentage" style="color:#ef4444">over budget</span>' : ''}
          </div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background-color:${over ? '#ef4444' : '#3b82f6'}"></div></div>
      </div>`;
  }).join('');
}

// -----------------------------------------------------------------------------
// 12. View Navigation & Routing
// -----------------------------------------------------------------------------

/**
 * Switch view between Dashboard, History, and Settings
 */
function switchView(viewName) {
  if (!elements.views[viewName]) return;
  state.currentView = viewName;

  // Update active state in sidebar nav items
  elements.navItems.forEach(btn => {
    if (btn.dataset.view === viewName) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  // Toggle view containers
  Object.keys(elements.views).forEach(key => {
    if (key === viewName) {
      elements.views[key].classList.remove('hidden');
      elements.views[key].classList.add('active');
    } else {
      elements.views[key].classList.add('hidden');
      elements.views[key].classList.remove('active');
    }
  });

  // Close mobile drawer if open
  closeMobileMenu();

  // If entering history or settings, sync them
  if (viewName === 'history') {
    renderHistoryView();
  } else if (viewName === 'settings') {
    syncSettingsView();
  }
}

/**
 * Mobile Drawer Toggle
 */
function openMobileMenu() {
  elements.sidebar.classList.add('open');
  elements.sidebarBackdrop.classList.add('open');
}

function closeMobileMenu() {
  elements.sidebar.classList.remove('open');
  elements.sidebarBackdrop.classList.remove('open');
}

// -----------------------------------------------------------------------------
// 13. UI Synchronization
// -----------------------------------------------------------------------------

/**
 * Central update function to sync all views and components
 */
function updateUI() {
  updateSummaryCards();
  renderCategoryBreakdown();
  renderRecentExpenses();
  updateExtraCards();
  renderMonthlyHistory();

  if (state.currentView === 'history') {
    renderHistoryView();
  } else if (state.currentView === 'settings') {
    syncSettingsView();
  }
}

// -----------------------------------------------------------------------------
// 14. Initialization
// -----------------------------------------------------------------------------

async function initApp() {
  if (!db || !window.supabaseConfigured) {
    showToast('Supabase is not configured – edit import "./supabase.js";');
    return;
  }

  // Auth gate: no session → login page
  const { data: { session } } = await db.auth.getSession();
  if (!session) { window.location.replace('login.html'); return; }
  state.user = session.user;
  db.auth.onAuthStateChange(event => {
    if (event === 'SIGNED_OUT') window.location.replace('login.html');
  });
  if (elements.userEmail) elements.userEmail.textContent = state.user.email;

  state.selectedMonth = getCurrentYearMonth();
  elements.expenseDateInput.value = getTodayString();
  attachEventListeners();
  populateMonthSelector();
  updateUI();

  showToast('Loading your data…');
  try {
    await migrateLocalData();
    await loadAllData();
  } catch (e) {
    console.error(e);
    showToast('Could not load data: ' + e.message);
  }
  populateMonthSelector();
  updateUI();
}

function attachEventListeners() {
  // Navigation buttons
  elements.navItems.forEach(btn => {
    btn.addEventListener('click', () => {
      const view = btn.dataset.view;
      switchView(view);
    });
  });

  // "View All" on Dashboard
  if (elements.viewAllBtn) {
    elements.viewAllBtn.addEventListener('click', () => {
      switchView('history');
    });
  }

  // Mobile menu toggle
  if (elements.mobileMenuBtn) {
    elements.mobileMenuBtn.addEventListener('click', openMobileMenu);
  }
  if (elements.sidebarBackdrop) {
    elements.sidebarBackdrop.addEventListener('click', closeMobileMenu);
  }

  // Month selector change
  if (elements.monthSelect) {
    elements.monthSelect.addEventListener('change', (e) => {
      state.selectedMonth = e.target.value;
      syncFormDateToMonth();
      updateUI();
    });
  }

  // Add Expense form
  if (elements.expenseForm) {
    elements.expenseForm.addEventListener('submit', handleAddExpense);
  }

  // History search & category filter
  if (elements.historySearchInput) {
    elements.historySearchInput.addEventListener('input', renderHistoryView);
  }
  if (elements.historyCategoryFilter) {
    elements.historyCategoryFilter.addEventListener('change', renderHistoryView);
  }

  // Settings budget form
  if (elements.budgetForm) {
    elements.budgetForm.addEventListener('submit', handleSaveBudget);
  }

  if (elements.logoutBtn) elements.logoutBtn.addEventListener('click', handleLogout);
  if (elements.historySortSelect) elements.historySortSelect.addEventListener('change', renderHistoryView);
  if (elements.budgetCategorySelect) elements.budgetCategorySelect.addEventListener('change', syncSettingsView);

  // Export & Reset buttons
  if (elements.exportDataBtn) {
    elements.exportDataBtn.addEventListener('click', handleExportData);
  }
  if (elements.resetDataBtn) {
    elements.resetDataBtn.addEventListener('click', handleResetData);
  }
}

// Run init on DOM ready
document.addEventListener('DOMContentLoaded', initApp);