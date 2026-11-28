/**
 * Month End – Monthly Expense Tracker
 * Vanilla JavaScript Implementation with Supabase Integration
 *
 * Features:
 * - Dynamic expense tracking & calculation (Total, Budget Left, Daily Average)
 * - Additional analytics (Today Spent, Week Spent, Top Category, Monthly History)
 * - Category breakdown & progress indicators with budget caps
 * - Month filtering (defaults to current month)
 * - Supabase persistence with RLS & LocalStorage fallback / Guest Mode
 * - Input validation & robust error feedback
 * - Search, filter by category & sort in History view
 * - Tab navigation (Dashboard, History, Settings)
 * - Budget management (Overall and per category)
 * - Export and safe Clear Data functionality
 */

import { supabase, isConfigured } from './supabase.js';

// -----------------------------------------------------------------------------
// 1. Constants, Keys & Application State
// -----------------------------------------------------------------------------
const STORAGE_KEYS = {
  EXPENSES: 'month_end_expenses_v1',
  BUDGETS: 'month_end_budgets_v1',
  GUEST_MODE: 'month_end_guest_mode'
};

const db = supabase;

// Application State
const state = {
  expenses: [],
  budgets: {}, // Structure: { 'YYYY-MM': { Overall: number, Food: number, ... } }
  selectedMonth: '', // Format: 'YYYY-MM'
  currentView: 'dashboard',
  user: null,
  isGuest: false
};

// Refined Category Colors (harmonized with navy theme)
const CATEGORY_COLORS = {
  Food: '#B86B3E',
  Travel: '#3A6B88',
  Shopping: '#7E5A82',
  Bills: '#446E65',
  Others: '#697A8D'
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
  budgetLeftLabel: document.getElementById('budgetLeftLabel'),
  dailyAverageDisplay: document.getElementById('dailyAverageDisplay'),
  todaySpentDisplay: document.getElementById('todaySpentDisplay'),
  weekSpentDisplay: document.getElementById('weekSpentDisplay'),
  topCategoryDisplay: document.getElementById('topCategoryDisplay'),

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

  // Monthly History
  monthlyHistoryCard: document.querySelector('.monthly-history-card'),
  monthlyHistoryEmpty: document.getElementById('monthlyHistoryEmpty'),
  monthlyHistoryList: document.getElementById('monthlyHistoryList'),

  // Recent Expenses
  recentEmptyState: document.getElementById('recentEmptyState'),
  recentExpensesContainer: document.getElementById('recentExpensesContainer'),
  recentExpensesTbody: document.getElementById('recentExpensesTbody'),

  // History View
  historySearchInput: document.getElementById('historySearchInput'),
  historySortSelect: document.getElementById('historySortSelect'),
  historyCategoryFilter: document.getElementById('historyCategoryFilter'),
  historyExpensesTbody: document.getElementById('historyExpensesTbody'),
  historyTableContainer: document.getElementById('historyTableContainer'),
  historyEmptyState: document.getElementById('historyEmptyState'),

  // Settings & Budgets
  budgetForm: document.getElementById('budgetForm'),
  budgetCategorySelect: document.getElementById('budgetCategory'),
  monthlyBudgetInput: document.getElementById('monthlyBudgetInput'),
  budgetStatusMessage: document.getElementById('budgetStatusMessage'),
  exportDataBtn: document.getElementById('exportDataBtn'),
  resetDataBtn: document.getElementById('resetDataBtn'),

  // User Profile & Logout
  userEmail: document.getElementById('userEmail'),
  logoutBtn: document.getElementById('logoutBtn'),

  // Toast
  toast: document.getElementById('toastNotification')
};

// -----------------------------------------------------------------------------
// 3. Helper Functions (Formatting & Dates)
// -----------------------------------------------------------------------------

/**
 * Format a number as Indian Rupee currency (e.g. ₹1,250 or ₹1,250.50)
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
 * Round to 2 decimal places to avoid floating point issues
 */
function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/**
 * Today's date as 'YYYY-MM-DD' in LOCAL timezone
 */
function getTodayString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Sync form date input to the selected month
 */
function syncFormDateToMonth() {
  const input = elements.expenseDateInput;
  if (!input) return;
  if (input.value && input.value.startsWith(state.selectedMonth)) return;

  input.value = state.selectedMonth === getCurrentYearMonth()
    ? getTodayString()
    : `${state.selectedMonth}-01`;
}

/**
 * Get current year-month 'YYYY-MM'
 */
function getCurrentYearMonth() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Format 'YYYY-MM' into human-readable string (e.g. 'November 2026')
 */
function formatMonthName(yearMonthStr) {
  if (!yearMonthStr) return '';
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
 * Total days in given month 'YYYY-MM'
 */
function getDaysInMonth(yearMonthStr) {
  if (!yearMonthStr) return 30;
  const [year, month] = yearMonthStr.split('-').map(Number);
  return new Date(year, month, 0).getDate();
}

/**
 * Toast feedback notification
 */
let toastTimeout;
function showToast(message) {
  if (!elements.toast) return;
  elements.toast.textContent = message;
  elements.toast.classList.add('show');

  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    elements.toast.classList.remove('show');
  }, 2800);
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
// 4. Data Persistence & Synchronization
// -----------------------------------------------------------------------------

/**
 * Map a Supabase row to the application's internal expense model
 */
function toAppExpense(r) {
  return {
    id: r.id,
    name: r.title,
    amount: Number(r.amount),
    category: r.category,
    date: r.expense_date,
    createdAt: r.created_at
  };
}

/**
 * Save current state to LocalStorage for offline resilience
 */
function saveLocalBackup() {
  try {
    localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(state.expenses));
    localStorage.setItem(STORAGE_KEYS.BUDGETS, JSON.stringify(state.budgets));
  } catch (err) {
    console.warn('LocalStorage save error:', err);
  }
}

/**
 * Load all expenses and budgets (from Supabase if authenticated, else LocalStorage)
 */
async function loadAllData() {
  // If in guest mode or Supabase client is not available, load from LocalStorage
  if (state.isGuest || !db) {
    try {
      const storedExp = localStorage.getItem(STORAGE_KEYS.EXPENSES);
      const storedBud = localStorage.getItem(STORAGE_KEYS.BUDGETS);
      state.expenses = storedExp ? JSON.parse(storedExp) : [];
      state.budgets = storedBud ? JSON.parse(storedBud) : {};
    } catch (e) {
      console.warn('Error reading local data:', e);
      state.expenses = [];
      state.budgets = {};
    }
    return;
  }

  // Authenticated Supabase fetch
  try {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from('expenses')
        .select('*')
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(from, from + 999);

      if (error) throw error;
      if (data) rows.push(...data);
      if (!data || data.length < 1000) break;
    }
    state.expenses = rows.map(toAppExpense);

    const { data: bData, error: bErr } = await db.from('budgets').select('*');
    if (bErr) throw bErr;

    state.budgets = {};
    if (bData) {
      bData.forEach(r => {
        const ym = `${r.year}-${String(r.month).padStart(2, '0')}`;
        (state.budgets[ym] ||= {})[r.category] = Number(r.monthly_limit);
      });
    }

    saveLocalBackup();
  } catch (error) {
    console.error('Supabase fetch failed:', error);
    showToast('Offline / Supabase unreachable. Using locally cached data.');
    try {
      const storedExp = localStorage.getItem(STORAGE_KEYS.EXPENSES);
      const storedBud = localStorage.getItem(STORAGE_KEYS.BUDGETS);
      state.expenses = storedExp ? JSON.parse(storedExp) : [];
      state.budgets = storedBud ? JSON.parse(storedBud) : {};
    } catch {
      state.expenses = [];
      state.budgets = {};
    }
  }
}

// -----------------------------------------------------------------------------
// 5. Month Selector
// -----------------------------------------------------------------------------

/**
 * Populate Month dropdown with months surrounding the current date & any recorded months
 */
function populateMonthSelector() {
  const select = elements.monthSelect;
  if (!select) return;

  const currentSelection = state.selectedMonth || getCurrentYearMonth();
  select.innerHTML = '';

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  const monthSet = new Set();

  // Add past 6 months up to next 6 months
  for (let offset = -6; offset <= 6; offset++) {
    const d = new Date(currentYear, currentMonth + offset, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthSet.add(ym);
  }

  // Include any months that exist in the expenses array
  state.expenses.forEach(expense => {
    if (expense.date) {
      monthSet.add(expense.date.substring(0, 7));
    }
  });

  // Sort descending (newest first)
  const sortedMonths = Array.from(monthSet).sort().reverse();

  sortedMonths.forEach(ym => {
    const option = document.createElement('option');
    option.value = ym;
    option.textContent = formatMonthName(ym);
    if (ym === currentSelection) {
      option.selected = true;
    }
    select.appendChild(option);
  });

  state.selectedMonth = select.value || getCurrentYearMonth();
}

// -----------------------------------------------------------------------------
// 6. Expense Calculations & Summary Cards
// -----------------------------------------------------------------------------

/**
 * Filter expenses for currently selected month
 */
function getSelectedMonthExpenses() {
  return state.expenses.filter(expense => {
    return expense.date && expense.date.startsWith(state.selectedMonth);
  });
}

/**
 * Update the 3 main summary cards: Total Spent, Budget Left, Daily Average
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
    elements.budgetLeftDisplay.style.color = budgetLeft < 0 ? 'var(--color-danger)' : '';
  } else {
    elements.budgetLeftDisplay.textContent = 'Not set';
    elements.budgetLeftLabel.textContent = 'Budget Left';
    elements.budgetLeftDisplay.style.color = '';
  }

  // 3. Daily Average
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

/**
 * Extra dashboard cards: Spent Today, Spent This Week, Top Category
 */
function updateExtraCards() {
  const today = getTodayString();
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday of current week
  const weekStart = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  let todayTotal = 0;
  let weekTotal = 0;

  state.expenses.forEach(e => {
    const amt = Number(e.amount) || 0;
    if (e.date === today) todayTotal += amt;
    if (e.date >= weekStart && e.date <= today) weekTotal += amt;
  });

  elements.todaySpentDisplay.textContent = formatCurrency(roundMoney(todayTotal));
  elements.weekSpentDisplay.textContent = formatCurrency(roundMoney(weekTotal));

  // Top category for selected month
  const categoryTotals = {};
  getSelectedMonthExpenses().forEach(e => {
    const cat = CATEGORY_COLORS[e.category] ? e.category : 'Others';
    categoryTotals[cat] = (categoryTotals[cat] || 0) + (Number(e.amount) || 0);
  });

  const sorted = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);
  const top = sorted.length > 0 && sorted[0][1] > 0 ? sorted[0] : null;
  elements.topCategoryDisplay.textContent = top ? `${top[0]} · ${formatCurrency(top[1])}` : '—';
}

// -----------------------------------------------------------------------------
// 7. Category Breakdown & Monthly History
// -----------------------------------------------------------------------------

/**
 * Render category spending list with percentage progress bars and budget limits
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
      ? `<span class="category-percentage"${catOver ? ' style="color:var(--color-danger)"' : ''}>/ ${formatCurrency(catLimit)}${catOver ? ' – exceeded' : ''}</span>`
      : '';

    const itemEl = document.createElement('div');
    itemEl.className = 'category-item';

    itemEl.innerHTML = `
      <div class="category-item-header">
        <div class="category-name-group">
          <span class="category-dot" style="background-color: ${accentColor}"></span>
          <span>${escapeHtml(category)}</span>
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

/**
 * Render monthly spending history list (latest 12 months with expenses)
 */
function renderMonthlyHistory() {
  const totals = {};
  state.expenses.forEach(e => {
    if (e.date) {
      const ym = e.date.slice(0, 7);
      totals[ym] = (totals[ym] || 0) + (Number(e.amount) || 0);
    }
  });

  const months = Object.keys(totals).sort().reverse().slice(0, 12);

  if (months.length === 0) {
    elements.monthlyHistoryEmpty.classList.remove('hidden');
    elements.monthlyHistoryList.classList.add('hidden');
    return;
  }

  elements.monthlyHistoryEmpty.classList.add('hidden');
  elements.monthlyHistoryList.classList.remove('hidden');

  const maxTotal = Math.max(...months.map(m => totals[m]), 1);

  elements.monthlyHistoryList.innerHTML = months.map(ym => {
    const total = totals[ym];
    const limit = (state.budgets[ym] || {}).Overall;
    const over = limit > 0 && total > limit;
    const pct = Math.max(3, Math.round((total / maxTotal) * 100));

    return `
      <div class="category-item">
        <div class="category-item-header">
          <div class="category-name-group">
            <span>${escapeHtml(formatMonthName(ym))}</span>
          </div>
          <div class="category-amount-group">
            <span class="category-amount">${formatCurrency(total)}</span>
            ${over ? '<span class="category-percentage" style="color:var(--color-danger)">over budget</span>' : ''}
          </div>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pct}%; background-color:${over ? 'var(--color-danger)' : 'var(--color-primary)'}"></div>
        </div>
      </div>
    `;
  }).join('');
}

// -----------------------------------------------------------------------------
// 8. Recent Expenses (Dashboard)
// -----------------------------------------------------------------------------

/**
 * Render the 5 most recent expenses of the selected month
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
    <td><span class="badge ${catClass}">${escapeHtml(safeCat)}</span></td>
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

  const deleteBtn = tr.querySelector('.btn-delete');
  deleteBtn.addEventListener('click', () => {
    handleDeleteExpense(expense.id, expense.name);
  });

  return tr;
}

/**
 * Filter, sort and render the full History view
 */
function renderHistoryView() {
  const monthExpenses = getSelectedMonthExpenses();
  const searchTerm = (elements.historySearchInput ? elements.historySearchInput.value : '').trim().toLowerCase();
  const selectedCat = elements.historyCategoryFilter ? elements.historyCategoryFilter.value : 'ALL';
  const sortDirection = elements.historySortSelect ? elements.historySortSelect.value : 'desc';

  const filtered = monthExpenses.filter(expense => {
    const matchesSearch = !searchTerm || (expense.name && expense.name.toLowerCase().includes(searchTerm));
    const matchesCategory = selectedCat === 'ALL' || expense.category === selectedCat;
    return matchesSearch && matchesCategory;
  });

  const dir = sortDirection === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    if (a.date !== b.date) {
      return dir * (a.date < b.date ? -1 : 1);
    }
    return dir * ((a.createdAt || '') < (b.createdAt || '') ? -1 : 1);
  });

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

// -----------------------------------------------------------------------------
// 10. Add & Delete Expense Actions
// -----------------------------------------------------------------------------

/**
 * Handle form submission for adding a new expense
 */
async function handleAddExpense(event) {
  event.preventDefault();
  const err = elements.formErrorMessage;
  err.textContent = '';

  const name = elements.expenseNameInput.value.trim();
  const amount = parseFloat(elements.expenseAmountInput.value.trim());
  const category = elements.expenseCategorySelect.value;
  const date = elements.expenseDateInput.value;

  if (!name) {
    err.textContent = 'Please enter an expense name.';
    elements.expenseNameInput.focus();
    return;
  }
  if (name.length > 60) {
    err.textContent = 'Expense name must be 60 characters or fewer.';
    return;
  }
  if (isNaN(amount) || amount <= 0) {
    err.textContent = 'Please enter a valid amount greater than ₹0.';
    elements.expenseAmountInput.focus();
    return;
  }
  if (amount >= 1e10) {
    err.textContent = 'Amount is too large.';
    return;
  }
  if (!category) {
    err.textContent = 'Please select a category.';
    elements.expenseCategorySelect.focus();
    return;
  }
  if (!date) {
    err.textContent = 'Please select a date.';
    elements.expenseDateInput.focus();
    return;
  }

  const submitBtn = elements.expenseForm.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Adding…';

  // Guest / Offline Mode
  if (state.isGuest || !db) {
    const localExpense = {
      id: 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      name,
      amount: roundMoney(amount),
      category,
      date,
      createdAt: new Date().toISOString()
    };

    state.expenses.unshift(localExpense);
    saveLocalBackup();

    const expenseMonth = date.slice(0, 7);
    if (expenseMonth !== state.selectedMonth) {
      state.selectedMonth = expenseMonth;
      populateMonthSelector();
    }

    elements.expenseNameInput.value = '';
    elements.expenseAmountInput.value = '';
    elements.expenseCategorySelect.selectedIndex = 0;
    elements.expenseNameInput.focus();

    submitBtn.disabled = false;
    submitBtn.textContent = 'Add Expense';

    updateUI();
    showToast(`Added "${name}" (${formatCurrency(amount)})`);
    return;
  }

  // Supabase Online Mode
  try {
    const { data, error } = await db.from('expenses')
      .insert({
        user_id: state.user.id,
        title: name,
        amount: roundMoney(amount),
        category,
        expense_date: date
      })
      .select()
      .single();

    if (error) throw error;

    state.expenses.unshift(toAppExpense(data));
    saveLocalBackup();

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
  } catch (error) {
    console.error('Error adding expense:', error);
    err.textContent = 'Could not save expense: ' + (error.message || 'Network error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Add Expense';
  }
}

/**
 * Handle expense deletion
 */
async function handleDeleteExpense(expenseId, expenseName) {
  if (!window.confirm(`Are you sure you want to delete "${expenseName}"?`)) return;

  // Guest Mode or local item
  if (state.isGuest || !db || String(expenseId).startsWith('local-')) {
    state.expenses = state.expenses.filter(item => item.id !== expenseId);
    saveLocalBackup();
    updateUI();
    showToast(`Deleted "${expenseName}"`);
    return;
  }

  // Supabase Delete
  try {
    const { error } = await db.from('expenses').delete().eq('id', expenseId);
    if (error) throw error;

    state.expenses = state.expenses.filter(item => item.id !== expenseId);
    saveLocalBackup();
    updateUI();
    showToast(`Deleted "${expenseName}"`);
  } catch (error) {
    console.error('Error deleting expense:', error);
    showToast('Could not delete: ' + (error.message || 'Network error'));
  }
}

// -----------------------------------------------------------------------------
// 11. Settings & Budget Management
// -----------------------------------------------------------------------------

/**
 * Populate settings view with the selected category's budget for the selected month
 */
function syncSettingsView() {
  const cat = elements.budgetCategorySelect ? elements.budgetCategorySelect.value : 'Overall';
  const budgets = state.budgets[state.selectedMonth] || {};
  const monthName = formatMonthName(state.selectedMonth);

  if (elements.monthlyBudgetInput) {
    elements.monthlyBudgetInput.value = budgets[cat] ?? '';
  }

  const entries = Object.entries(budgets).map(([c, v]) => `${c}: ${formatCurrency(v)}`);
  if (elements.budgetStatusMessage) {
    elements.budgetStatusMessage.textContent = entries.length
      ? `Budgets for ${monthName} – ${entries.join(' · ')}`
      : `No budgets configured for ${monthName}.`;
    elements.budgetStatusMessage.style.color = entries.length ? 'var(--color-success)' : 'var(--color-text-muted)';
  }
}

/**
 * Save, update or clear a budget (Overall or per category)
 */
async function handleSaveBudget(event) {
  event.preventDefault();
  const cat = elements.budgetCategorySelect.value;
  const value = elements.monthlyBudgetInput.value.trim();
  const [year, month] = state.selectedMonth.split('-').map(Number);
  const label = `${cat === 'Overall' ? 'Overall' : cat} budget`;

  // Clear budget when input is empty
  if (value === '') {
    if (state.isGuest || !db) {
      if (state.budgets[state.selectedMonth]) {
        delete state.budgets[state.selectedMonth][cat];
      }
      saveLocalBackup();
      updateUI();
      syncSettingsView();
      showToast(`${label} cleared for ${formatMonthName(state.selectedMonth)}`);
      return;
    }

    try {
      const { error } = await db.from('budgets').delete()
        .eq('user_id', state.user.id)
        .eq('category', cat)
        .eq('month', month)
        .eq('year', year);

      if (error) throw error;

      if (state.budgets[state.selectedMonth]) {
        delete state.budgets[state.selectedMonth][cat];
      }
      saveLocalBackup();
      updateUI();
      syncSettingsView();
      showToast(`${label} cleared for ${formatMonthName(state.selectedMonth)}`);
    } catch (err) {
      showToast('Could not clear budget: ' + err.message);
    }
    return;
  }

  const limit = parseFloat(value);
  if (isNaN(limit) || limit < 0 || limit >= 1e10) {
    showToast('Enter a valid budget amount or leave empty to clear.');
    return;
  }

  // Guest / Offline Mode
  if (state.isGuest || !db) {
    (state.budgets[state.selectedMonth] ||= {})[cat] = roundMoney(limit);
    saveLocalBackup();
    updateUI();
    syncSettingsView();
    showToast(`${label} saved: ${formatCurrency(limit)} for ${formatMonthName(state.selectedMonth)}`);
    return;
  }

  // Supabase Upsert
  try {
    const { error } = await db.from('budgets').upsert(
      {
        user_id: state.user.id,
        category: cat,
        monthly_limit: roundMoney(limit),
        month,
        year
      },
      { onConflict: 'user_id,category,month,year' }
    );

    if (error) throw error;

    (state.budgets[state.selectedMonth] ||= {})[cat] = roundMoney(limit);
    saveLocalBackup();
    updateUI();
    syncSettingsView();
    showToast(`${label} saved: ${formatCurrency(limit)} for ${formatMonthName(state.selectedMonth)}`);
  } catch (err) {
    console.error('Error saving budget:', err);
    showToast('Could not save budget: ' + err.message);
  }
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
  downloadAnchor.setAttribute('download', `month-end-backup-${state.selectedMonth || getCurrentYearMonth()}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);

  showToast('Expense data exported successfully.');
}

/**
 * Reset all data (only after user confirmation)
 */
async function handleResetData() {
  if (!window.confirm('Are you sure you want to clear all data? This action cannot be undone.')) {
    return;
  }

  if (!state.isGuest && db && state.user) {
    try {
      const e1 = await db.from('expenses').delete().eq('user_id', state.user.id);
      const e2 = await db.from('budgets').delete().eq('user_id', state.user.id);
      if (e1.error || e2.error) {
        throw (e1.error || e2.error);
      }
    } catch (err) {
      console.warn('Could not clear Supabase data:', err);
      showToast('Could not completely clear cloud data: ' + err.message);
    }
  }

  localStorage.removeItem(STORAGE_KEYS.EXPENSES);
  localStorage.removeItem(STORAGE_KEYS.BUDGETS);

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
 * Sign out and return to login page
 */
async function handleLogout() {
  localStorage.removeItem(STORAGE_KEYS.GUEST_MODE);
  if (!state.isGuest && db && db.auth) {
    try {
      await db.auth.signOut();
    } catch (e) {
      console.warn('Sign out error:', e);
    }
  }
  window.location.replace('login.html');
}

// -----------------------------------------------------------------------------
// 12. View Navigation & Routing
// -----------------------------------------------------------------------------

function switchView(viewName) {
  if (!elements.views[viewName]) return;
  state.currentView = viewName;

  elements.navItems.forEach(btn => {
    if (btn.dataset.view === viewName) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });

  Object.keys(elements.views).forEach(key => {
    if (key === viewName) {
      elements.views[key].classList.remove('hidden');
      elements.views[key].classList.add('active');
    } else {
      elements.views[key].classList.add('hidden');
      elements.views[key].classList.remove('active');
    }
  });

  closeMobileMenu();

  if (viewName === 'history') {
    renderHistoryView();
  } else if (viewName === 'settings') {
    syncSettingsView();
  }
}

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
  const isGuestModeActive = localStorage.getItem(STORAGE_KEYS.GUEST_MODE) === 'true';

  if (!isConfigured) {
    state.isGuest = true;
    state.user = { id: 'guest', email: 'Guest (Local Mode)' };
  } else if (isGuestModeActive) {
    state.isGuest = true;
    state.user = { id: 'guest', email: 'Guest User (Local)' };
  } else {
    try {
      const { data, error } = await db.auth.getSession();
      if (error) throw error;

      if (data && data.session) {
        state.user = data.session.user;
        state.isGuest = false;
      } else {
        window.location.replace('login.html');
        return;
      }
    } catch (authError) {
      console.warn('Supabase Auth error (network/offline):', authError);
      // If network fails (e.g. project paused or offline), fallback to guest mode
      state.isGuest = true;
      state.user = { id: 'guest', email: 'Guest (Offline)' };
    }
  }

  if (db && db.auth) {
    db.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') {
        localStorage.removeItem(STORAGE_KEYS.GUEST_MODE);
        window.location.replace('login.html');
      }
    });
  }

  if (elements.userEmail && state.user) {
    elements.userEmail.textContent = state.user.email || 'Signed in';
  }

  state.selectedMonth = getCurrentYearMonth();
  elements.expenseDateInput.value = getTodayString();

  attachEventListeners();
  populateMonthSelector();
  updateUI();

  try {
    await loadAllData();
  } catch (e) {
    console.error('Data load error:', e);
    showToast('Could not load data: ' + e.message);
  }

  populateMonthSelector();
  updateUI();
}

function attachEventListeners() {
  elements.navItems.forEach(btn => {
    btn.addEventListener('click', () => {
      switchView(btn.dataset.view);
    });
  });

  if (elements.viewAllBtn) {
    elements.viewAllBtn.addEventListener('click', () => {
      switchView('history');
    });
  }

  if (elements.mobileMenuBtn) {
    elements.mobileMenuBtn.addEventListener('click', openMobileMenu);
  }
  if (elements.sidebarBackdrop) {
    elements.sidebarBackdrop.addEventListener('click', closeMobileMenu);
  }

  if (elements.monthSelect) {
    elements.monthSelect.addEventListener('change', (e) => {
      state.selectedMonth = e.target.value;
      syncFormDateToMonth();
      updateUI();
    });
  }

  if (elements.expenseForm) {
    elements.expenseForm.addEventListener('submit', handleAddExpense);
  }

  if (elements.historySearchInput) {
    elements.historySearchInput.addEventListener('input', renderHistoryView);
  }
  if (elements.historyCategoryFilter) {
    elements.historyCategoryFilter.addEventListener('change', renderHistoryView);
  }
  if (elements.historySortSelect) {
    elements.historySortSelect.addEventListener('change', renderHistoryView);
  }

  if (elements.budgetForm) {
    elements.budgetForm.addEventListener('submit', handleSaveBudget);
  }
  if (elements.budgetCategorySelect) {
    elements.budgetCategorySelect.addEventListener('change', syncSettingsView);
  }

  if (elements.logoutBtn) {
    elements.logoutBtn.addEventListener('click', handleLogout);
  }

  if (elements.exportDataBtn) {
    elements.exportDataBtn.addEventListener('click', handleExportData);
  }
  if (elements.resetDataBtn) {
    elements.resetDataBtn.addEventListener('click', handleResetData);
  }
}

// Run init on DOM ready
document.addEventListener('DOMContentLoaded', initApp);
