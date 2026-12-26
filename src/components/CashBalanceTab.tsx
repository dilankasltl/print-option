'use client';

import React, { useState, useEffect } from 'react';
import {
  DollarSign,
  Calendar,
  Plus,
  Trash2,
  RefreshCw,
  Save,
  ArrowUpRight,
  ArrowDownRight,
  Wallet,
  Receipt,
  Scale,
  TrendingUp,
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  ArrowRight,
  CheckCircle2,
  Clock,
} from 'lucide-react';

interface CashBalanceTabProps {
  onNavigateToLoans?: () => void;
}

interface ExpenseItem {
  id: string;
  description: string;
  amount: number;
  category: string;
  time: string;
  status?: 'Pending' | 'Settled';
  settledDate?: string;
}

interface PendingPettyItem {
  id: string;
  dateString: string;
  description: string;
  amount: number;
  category: string;
  time: string;
  status: 'Pending' | 'Settled';
}

function getLocalTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysToDateString(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().split('T')[0];
}

export default function CashBalanceTab({ onNavigateToLoans }: CashBalanceTabProps = {}) {
  const todayStr = getLocalTodayStr();
  const currentMonthStr = todayStr.substring(0, 7);

  // View modes: 'date' (Date Wise) | 'week' (Week Wise) | 'month' (Month Wise)
  const [viewMode, setViewMode] = useState<'date' | 'week' | 'month'>('date');

  // Date Wise State
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedStatus, setSavedStatus] = useState<string>('Saved');

  const [openingCash, setOpeningCash] = useState<number>(0);
  const [openingCashManual, setOpeningCashManual] = useState<boolean>(false);
  const [prevExpectedDrawer, setPrevExpectedDrawer] = useState<number | null>(null);
  const [cashSales, setCashSales] = useState<number>(0);
  const [cashSalesBreakdown, setCashSalesBreakdown] = useState<{
    posCashSales: number;
    settledPettyCash: number;
  }>({ posCashSales: 0, settledPettyCash: 0 });
  const [loanCashReceived, setLoanCashReceived] = useState<number>(0);
  const [loanActivity, setLoanActivity] = useState<{
    collections: any[];
    loansIssued: any[];
    totalLoanCashReceived: number;
    totalLoansIssuedAmount: number;
  }>({
    collections: [],
    loansIssued: [],
    totalLoanCashReceived: 0,
    totalLoansIssuedAmount: 0,
  });
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [actualClosingCash, setActualClosingCash] = useState<string>('');
  const [notes, setNotes] = useState('');

  // Add expense form
  const [newExpenseDesc, setNewExpenseDesc] = useState('');
  const [newExpenseAmount, setNewExpenseAmount] = useState<number>(0);
  const [newExpenseCategory, setNewExpenseCategory] = useState('Shop Supplies');
  const [newExpenseStatus, setNewExpenseStatus] = useState<'Settled' | 'Pending'>('Pending');
  const [allPendingExpenses, setAllPendingExpenses] = useState<PendingPettyItem[]>([]);

  // Week & Month Summary State
  const [summaryData, setSummaryData] = useState<any>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);

  const getAuthHeaders = () => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('print_option_token') : null;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  };

  // 1. Load Single Date Wise Data
  const loadDailyData = async (dateStr: string) => {
    setLoading(true);
    setSavedStatus('Loading...');
    try {
      const res = await fetch(`/api/cash-balance?date=${dateStr}`, {
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (data.success && data.data) {
        const d = data.data;
        setOpeningCash(d.openingCash || 0);
        setOpeningCashManual(Boolean(d.openingCashManual));
        setPrevExpectedDrawer(
          data.meta?.prevExpectedDrawer !== undefined ? data.meta.prevExpectedDrawer : null
        );
        setCashSales(d.cashSales || 0);
        setCashSalesBreakdown({
          posCashSales: data.meta?.posCashSales ?? d.cashSales ?? 0,
          settledPettyCash: data.meta?.settledPettyCash ?? 0,
        });
        setLoanCashReceived(d.loanCashReceived || 0);
        setExpenses(d.expenses || []);
        setActualClosingCash(d.actualClosingCash !== undefined ? String(d.actualClosingCash) : '');
        setNotes(d.notes || '');
        if (data.loanActivity) {
          setLoanActivity(data.loanActivity);
        } else {
          setLoanActivity({
            collections: [],
            loansIssued: [],
            totalLoanCashReceived: d.loanCashReceived || 0,
            totalLoansIssuedAmount: 0,
          });
        }
        setSavedStatus(`Saved for ${dateStr}`);
      } else {
        setSavedStatus(data.error || 'Error loading');
      }
    } catch (err) {
      console.error(err);
      setSavedStatus('Error loading');
    } finally {
      setLoading(false);
    }
  };

  const loadPendingExpenses = async () => {
    try {
      const res = await fetch('/api/petty-expenses?status=Pending', { headers: getAuthHeaders() });
      const data = await res.json();
      if (data.success) {
        setAllPendingExpenses(data.pendingExpenses || []);
      }
    } catch (err) {
      console.error('Load pending expenses error:', err);
    }
  };

  useEffect(() => {
    if (viewMode === 'date') {
      loadDailyData(selectedDate);
      loadPendingExpenses();
    }
  }, [selectedDate, viewMode]);

  // 2. Load Summary Data for Week Wise or Month Wise
  const loadSummaryData = async () => {
    setSummaryLoading(true);
    try {
      let url = `/api/cash-balance?type=summary&period=${viewMode === 'week' ? 'week' : 'month'}`;
      if (viewMode === 'month') {
        url += `&month=${selectedMonth}`;
      } else {
        url += `&date=${selectedDate}`;
      }

      const res = await fetch(url, { headers: getAuthHeaders() });
      const data = await res.json();
      if (data.success) {
        setSummaryData(data);
      } else {
        setSummaryData(null);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSummaryLoading(false);
    }
  };

  useEffect(() => {
    if (viewMode === 'week' || viewMode === 'month') {
      loadSummaryData();
    }
  }, [viewMode, selectedMonth, selectedDate]);

  // Save Cash Balance to MongoDB
  const saveCashData = async (
    newOpening?: number,
    newExpenses?: ExpenseItem[],
    newActual?: string,
    newNotes?: string,
    manualOpeningFlag?: boolean
  ) => {
    setSaving(true);
    const openingToSave = newOpening !== undefined ? newOpening : Number(openingCash) || 0;
    const expensesToSave = newExpenses !== undefined ? newExpenses : expenses;
    const actualToSave = newActual !== undefined ? newActual : actualClosingCash;
    const notesToSave = newNotes !== undefined ? newNotes : notes;

    try {
      const res = await fetch('/api/cash-balance', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          dateString: selectedDate,
          openingCash: openingToSave,
          openingCashManual:
            manualOpeningFlag !== undefined ? manualOpeningFlag : undefined,
          expenses: expensesToSave,
          actualClosingCash: actualToSave !== '' ? Number(actualToSave) : undefined,
          notes: notesToSave,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save');

      if (data.data) {
        setOpeningCash(data.data.openingCash || 0);
        setOpeningCashManual(Boolean(data.data.openingCashManual));
        setCashSales(data.data.cashSales || 0);
        setLoanCashReceived(data.data.loanCashReceived || 0);
        setExpenses(data.data.expenses || []);
      }
      if (data.meta) {
        setPrevExpectedDrawer(
          data.meta.prevExpectedDrawer !== undefined ? data.meta.prevExpectedDrawer : null
        );
        setCashSalesBreakdown({
          posCashSales: data.meta.posCashSales ?? 0,
          settledPettyCash: data.meta.settledPettyCash ?? 0,
        });
      }

      setSavedStatus(`Saved to Database (${new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })})`);
      loadPendingExpenses();
    } catch (err: any) {
      console.error('Save error:', err);
      setSavedStatus('Failed to save');
    } finally {
      setSaving(false);
    }
  };

  // Add an expense & Immediately auto-save
  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExpenseDesc || newExpenseAmount <= 0) return;

    const newItem: ExpenseItem = {
      id: Date.now().toString(),
      description: newExpenseDesc,
      amount: newExpenseAmount,
      category: newExpenseCategory,
      time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      status: newExpenseStatus,
      settledDate: newExpenseStatus === 'Settled' ? selectedDate : undefined,
    };

    const updatedExpenses = [...expenses, newItem];
    setExpenses(updatedExpenses);
    setNewExpenseDesc('');
    setNewExpenseAmount(0);

    await saveCashData(undefined, updatedExpenses, undefined, undefined);
  };

  // Mark an expense settled or pending right inside Cash Balance
  const handleToggleExpenseStatus = async (id: string, nextStatus: 'Pending' | 'Settled') => {
    const updatedExpenses = expenses.map((it) =>
      it.id === id
        ? {
            ...it,
            status: nextStatus,
            settledDate: nextStatus === 'Settled' ? todayStr : undefined,
          }
        : it
    );
    setExpenses(updatedExpenses);
    await saveCashData(undefined, updatedExpenses, undefined, undefined);
  };

  // Settle any pending expense from another date right from Cash Balance
  const handleSettleCrossDatePending = async (item: PendingPettyItem) => {
    try {
      const res = await fetch('/api/petty-expenses', {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          dateString: item.dateString,
          expenseId: item.id,
          status: 'Settled',
          settledDate: todayStr,
        }),
      });
      if (res.ok) {
        await loadPendingExpenses();
        await loadDailyData(selectedDate);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Remove an expense & Immediately auto-save
  const handleRemoveExpense = async (id: string) => {
    const updatedExpenses = expenses.filter((it) => it.id !== id);
    setExpenses(updatedExpenses);
    await saveCashData(undefined, updatedExpenses, undefined, undefined);
  };

  // Day navigation shortcuts (timezone-safe UTC calendar arithmetic)
  const handleNavigateDay = (delta: number) => {
    setSelectedDate((prev) => addDaysToDateString(prev, delta));
  };

  // Month navigation shortcuts
  const handleNavigateMonth = (delta: number) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    const newMonthStr = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    setSelectedMonth(newMonthStr);
  };

  // Week navigation shortcuts (timezone-safe UTC calendar arithmetic)
  const handleNavigateWeek = (deltaDays: number) => {
    setSelectedDate((prev) => addDaysToDateString(prev, deltaDays));
  };

  // Calculations for Single Date (Pending Petty Cash counts under Petty Cash Expenses; Settled adds to Cash Sales)
  const pendingExpensesList = expenses.filter((it) => it.status !== 'Settled');
  const settledInDateCount = expenses.filter((it) => it.status === 'Settled').length;
  const totalExpenses = pendingExpensesList.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);
  const expectedClosingCash =
    Number(openingCash) + Number(cashSales) + Number(loanCashReceived) - totalExpenses;
  const counted = actualClosingCash !== '' ? Number(actualClosingCash) : null;
  const difference = counted !== null ? counted - expectedClosingCash : null;

  return (
    <div className="space-y-8">
      {/* Top Banner & Mode Toggle (Date Wise | Week Wise | Month Wise) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-3xl border border-slate-800">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2.5">
            <Scale className="w-6 h-6 text-sky-400" />
            <span>Daily Cash Balance & Register</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Reconcile and view cash flow: Date wise, Week wise, and Month wise.
          </p>
        </div>

        {/* 3 Main Tabs: Date Wise | Week Wise | Month Wise */}
        <div className="flex items-center gap-1.5 bg-slate-950 p-1.5 rounded-2xl border border-slate-800 self-start sm:self-auto">
          <button
            onClick={() => setViewMode('date')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
              viewMode === 'date'
                ? 'bg-sky-600 text-white shadow-md shadow-sky-600/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Date Wise</span>
          </button>

          <button
            onClick={() => setViewMode('week')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
              viewMode === 'week'
                ? 'bg-sky-600 text-white shadow-md shadow-sky-600/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Week Wise</span>
          </button>

          <button
            onClick={() => setViewMode('month')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
              viewMode === 'month'
                ? 'bg-sky-600 text-white shadow-md shadow-sky-600/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Month Wise</span>
          </button>
        </div>
      </div>

      {/* ========================================================
          TAB 1: DATE WISE VIEW (SINGLE DATE SELECTION & BALANCING)
         ======================================================== */}
      {viewMode === 'date' && (
        <div className="space-y-6">
          {/* Date Selector Bar with Previous/Next & Today Shortcuts */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/50 p-3.5 rounded-2xl border border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 mr-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-sky-400" /> Select Date:
              </span>

              {/* Prev Day */}
              <button
                onClick={() => handleNavigateDay(-1)}
                className="p-1.5 rounded-lg bg-slate-950 border border-slate-700 hover:bg-slate-800 text-slate-300 hover:text-white transition"
                title="Previous Day"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {/* Main Date Picker Input */}
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-slate-950 border border-sky-500/40 rounded-xl px-3 py-1.5 text-white font-mono text-xs focus:outline-none focus:ring-1 focus:ring-sky-500"
              />

              {/* Next Day */}
              <button
                onClick={() => handleNavigateDay(1)}
                className="p-1.5 rounded-lg bg-slate-950 border border-slate-700 hover:bg-slate-800 text-slate-300 hover:text-white transition"
                title="Next Day"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              {/* Quick Today Button */}
              {selectedDate !== todayStr && (
                <button
                  onClick={() => setSelectedDate(todayStr)}
                  className="px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/40 text-sky-300 border border-sky-500/30 text-xs font-semibold transition"
                >
                  Today
                </button>
              )}

              <button
                onClick={() => loadDailyData(selectedDate)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                title="Refresh"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Auto-Save Indicator */}
            <div className="flex items-center gap-2 text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-emerald-400 font-mono text-[11px]">{savedStatus}</span>
            </div>
          </div>

          {/* 5 Formula Cards (Joined with Loan Book Collections) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {/* 1. Opening Cash */}
            <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-3xl shadow-lg relative">
              <div className="flex items-center justify-between text-slate-400 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-sky-400">
                  1. Opening Cash
                </span>
                <Wallet className="w-4 h-4 text-sky-400" />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-xs text-slate-400 font-mono">Rs.</span>
                <input
                  type="number"
                  min="0"
                  value={openingCash || ''}
                  onChange={(e) => setOpeningCash(Number(e.target.value))}
                  onBlur={() => {
                    const isOverride =
                      prevExpectedDrawer !== null &&
                      Number(openingCash || 0) !== Number(prevExpectedDrawer);
                    saveCashData(openingCash, undefined, undefined, undefined, isOverride);
                  }}
                  placeholder="0.00"
                  className="w-full bg-transparent font-mono font-black text-2xl text-white focus:outline-none border-b border-dashed border-slate-700 focus:border-sky-500"
                />
              </div>
              <div className="mt-2 flex items-center justify-between gap-1 text-[10px]">
                <span className="text-slate-500">
                  {prevExpectedDrawer !== null && !openingCashManual
                    ? 'Auto from last Expected Drawer'
                    : openingCashManual && prevExpectedDrawer !== null
                    ? 'Manual override'
                    : 'Click out to auto-save'}
                </span>
                {openingCashManual && prevExpectedDrawer !== null && (
                  <button
                    type="button"
                    onClick={() =>
                      saveCashData(prevExpectedDrawer, undefined, undefined, undefined, false)
                    }
                    className="text-sky-400 hover:underline font-bold shrink-0"
                  >
                    Use Auto
                  </button>
                )}
              </div>
            </div>

            {/* 2. Cash In / Sales */}
            <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-3xl shadow-lg relative">
              <div className="flex items-center justify-between text-slate-400 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1">
                  <ArrowUpRight className="w-3.5 h-3.5" /> 2. Cash Sales
                </span>
                <DollarSign className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="font-mono font-black text-2xl text-emerald-400">
                Rs. {Number(cashSales).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[10px] text-slate-500 mt-2">
                {cashSalesBreakdown.settledPettyCash > 0
                  ? `POS Rs. ${cashSalesBreakdown.posCashSales.toFixed(0)} + Settled Petty Rs. ${cashSalesBreakdown.settledPettyCash.toFixed(0)}`
                  : 'POS cash sales + settled petty cash'}
              </p>
            </div>

            {/* 3. Loan Cash Received (From Loan Book) */}
            <div className="bg-gradient-to-br from-amber-950/30 to-slate-900 border border-amber-500/30 p-5 rounded-3xl shadow-lg relative">
              <div className="flex items-center justify-between text-slate-400 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5" /> 3. Loan Collections
                </span>
                <ArrowUpRight className="w-4 h-4 text-amber-400" />
              </div>
              <p className="font-mono font-black text-2xl text-amber-400">
                + Rs. {Number(loanCashReceived).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[10px] text-amber-300/80 mt-2">
                Loan advances &amp; settlements (Cash, Card, Transfer)
              </p>
            </div>

            {/* 4. Petty Cash Expenses */}
            <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-3xl shadow-lg relative">
              <div className="flex items-center justify-between text-slate-400 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-rose-400 flex items-center gap-1">
                  <ArrowDownRight className="w-3.5 h-3.5" /> 4. Petty Cash Expenses
                </span>
                <Receipt className="w-4 h-4 text-rose-400" />
              </div>
              <p className="font-mono font-black text-2xl text-rose-400">
                - Rs. {totalExpenses.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[10px] text-slate-500 mt-2">
                {pendingExpensesList.length} pending{settledInDateCount > 0 ? ` • ${settledInDateCount} settled to Cash Sales` : ''}
              </p>
            </div>

            {/* 5. Expected In Drawer */}
            <div className="bg-gradient-to-br from-sky-950/60 to-slate-900 border border-sky-500/40 p-5 rounded-3xl shadow-lg relative sm:col-span-2 lg:col-span-1">
              <div className="flex items-center justify-between text-sky-400 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider">
                  5. Expected Drawer
                </span>
                <Scale className="w-4 h-4 text-sky-400" />
              </div>
              <p className="font-mono font-black text-2xl text-white">
                Rs. {expectedClosingCash.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[10px] text-sky-300/80 mt-2">
                Opening + Sales + Loan Cash - Expenses
              </p>
            </div>
          </div>

          {/* Expenses & Drawer Count Split Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* Left: Petty Cash Expenses with Instant Auto-Save */}
            <div className="lg:col-span-7 bg-slate-900/80 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-rose-400" />
                  <span>Petty Cash Expenses</span>
                </h3>
                <span className="text-xs font-mono text-slate-400">
                  Pending Total: <strong className="text-rose-400">Rs. {totalExpenses.toFixed(2)}</strong>
                </span>
              </div>

              {/* Add Expense Form */}
              <form onSubmit={handleAddExpense} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
                <div className="sm:col-span-4">
                  <input
                    type="text"
                    placeholder="Description (e.g. Tea, Courier)"
                    value={newExpenseDesc}
                    onChange={(e) => setNewExpenseDesc(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:ring-1 focus:ring-sky-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="Amount"
                    value={newExpenseAmount || ''}
                    onChange={(e) => setNewExpenseAmount(Number(e.target.value))}
                    required
                    className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:ring-1 focus:ring-sky-500 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-3">
                  <select
                    value={newExpenseCategory}
                    onChange={(e) => setNewExpenseCategory(e.target.value)}
                    className="w-full px-2 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:ring-1 focus:ring-sky-500 focus:outline-none"
                  >
                    <option value="Shop Supplies">Shop Supplies</option>
                    <option value="Refreshments">Refreshments / Tea</option>
                    <option value="Transport">Transport / Courier</option>
                    <option value="Maintenance">Maintenance</option>
                    <option value="Utilities">Utilities</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div className="sm:col-span-3 flex items-center gap-1.5">
                  <select
                    value={newExpenseStatus}
                    onChange={(e) => setNewExpenseStatus(e.target.value as 'Settled' | 'Pending')}
                    className="w-full px-2 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:ring-1 focus:ring-sky-500 focus:outline-none"
                  >
                    <option value="Pending">Pending</option>
                    <option value="Settled">Settled</option>
                  </select>
                  <button
                    type="submit"
                    className="p-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white shrink-0 shadow-md shadow-rose-600/30"
                    title="Add and Auto-save"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </form>

              {/* Expenses List for Selected Date */}
              <div className="border border-slate-800 rounded-2xl bg-slate-950/60 overflow-hidden">
                {expenses.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500">
                    No petty expenses logged for {selectedDate}.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-800/80 text-xs">
                    {expenses.map((item) => {
                      const isSettled = item.status === 'Settled';
                      return (
                        <div key={item.id} className="p-3 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-semibold text-white">{item.description}</p>
                              <span
                                className={`px-1.5 py-0.2 rounded-full text-[9px] font-bold border ${
                                  isSettled
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                }`}
                              >
                                {isSettled ? 'Settled -> Cash Sale' : 'Pending (Expense)'}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-400">
                              {selectedDate} &bull; {item.category} &bull; {item.time}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`font-mono font-bold ${
                                isSettled ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {isSettled ? '+ ' : '- '}Rs. {Number(item.amount).toFixed(2)}
                            </span>
                            {!isSettled && (
                              <button
                                type="button"
                                onClick={() => handleToggleExpenseStatus(item.id, 'Settled')}
                                className="px-2 py-1 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold flex items-center gap-1"
                                title="Settle & Add to Cash Sales"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Settle</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveExpense(item.id)}
                              className="p-1 text-slate-500 hover:text-rose-400"
                              title="Remove"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Pending Expenses Across All Dates */}
              {allPendingExpenses.length > 0 && (
                <div className="border border-amber-500/30 rounded-2xl bg-amber-950/20 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      All Pending Petty Expenses ({allPendingExpenses.length})
                    </span>
                    <span className="font-mono text-xs font-bold text-amber-300">
                      Rs.{' '}
                      {allPendingExpenses
                        .reduce((s, e) => s + (Number(e.amount) || 0), 0)
                        .toFixed(2)}
                    </span>
                  </div>
                  <div className="divide-y divide-amber-500/15 max-h-44 overflow-y-auto pr-1 text-xs">
                    {allPendingExpenses.map((p) => (
                      <div
                        key={`${p.dateString}-${p.id}`}
                        className="py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-bold">
                              {p.dateString}
                            </span>
                            <span className="font-semibold text-white truncate">
                              {p.description}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-400">{p.category}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-amber-300">
                            Rs. {Number(p.amount).toFixed(2)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleSettleCrossDatePending(p)}
                            className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold"
                          >
                            Settle
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right: Actual Drawer Count & Reconcile Verification */}
            <div className="lg:col-span-5 bg-slate-900/80 border border-slate-800 rounded-3xl p-6 shadow-xl space-y-5 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="pb-3 border-b border-slate-800 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Scale className="w-4 h-4 text-sky-400" />
                    <span>Drawer Physical Verification</span>
                  </h3>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                    Counted Cash in Drawer (End of Day)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Enter physical cash counted"
                    value={actualClosingCash}
                    onChange={(e) => setActualClosingCash(e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-700 text-white font-mono font-black text-xl focus:ring-2 focus:ring-sky-500 focus:outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Count notes & coins in drawer to check difference.
                  </p>
                </div>

                {/* Over / Short Difference Alert Box */}
                {difference !== null && (
                  <div
                    className={`p-4 rounded-2xl border ${
                      difference === 0
                        ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                        : difference > 0
                        ? 'bg-sky-950/60 border-sky-500/40 text-sky-300'
                        : 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold text-sm">
                      <span>
                        {difference === 0
                          ? 'Perfect Match!'
                          : difference > 0
                          ? 'Cash Excess (Surplus)'
                          : 'Cash Shortage (Deficit)'}
                      </span>
                      <span className="font-mono text-base font-black">
                        {difference > 0 ? `+ Rs. ${difference.toFixed(2)}` : `Rs. ${difference.toFixed(2)}`}
                      </span>
                    </div>
                    <p className="text-[11px] opacity-80 mt-1">
                      {difference === 0
                        ? 'Physical cash matches expected calculation exactly.'
                        : difference > 0
                        ? `You have Rs. ${difference.toFixed(2)} more cash than recorded sales.`
                        : `You are short by Rs. ${Math.abs(difference).toFixed(2)}. Check unrecorded receipts.`}
                    </p>
                  </div>
                )}

                {/* Closing Notes */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                    Closing Notes
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. All bills verified, Rs. 500 kept in drawer for tomorrow's opening."
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:ring-1 focus:ring-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Explicit Save Button */}
              <button
                type="button"
                onClick={() => saveCashData()}
                disabled={saving}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-sky-600 via-cyan-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-extrabold text-sm shadow-xl shadow-sky-600/30 flex items-center justify-center gap-2 transition-all hover:scale-[1.02] disabled:opacity-50"
              >
                {saving ? (
                  <RefreshCw className="w-5 h-5 animate-spin" />
                ) : (
                  <>
                    <Save className="w-5 h-5" />
                    <span>Save Daily Cash Balance</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Connected Loan Book Activity for Selected Date */}
          <div className="bg-slate-900/80 border border-amber-500/30 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-amber-400" />
                  <span>Loan Book Activity on {selectedDate}</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Cash, Card &amp; Bank Transfer payments received from Loan customers automatically add to Expected Balance.
                </p>
              </div>
              {onNavigateToLoans && (
                <button
                  type="button"
                  onClick={onNavigateToLoans}
                  className="self-start sm:self-auto px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <span>Open Loan Book</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Column A: Loan Payments Collected on this Date */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-300">
                    Loan Payments Received ({loanActivity.collections.length})
                  </span>
                  <span className="font-mono text-xs font-bold text-emerald-400">
                    Total: +Rs. {Number(loanCashReceived).toFixed(2)}
                  </span>
                </div>

                {loanActivity.collections.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    No loan payments collected on {selectedDate}.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-800/80 max-h-52 overflow-y-auto pr-1 text-xs">
                    {loanActivity.collections.map((c, idx) => (
                      <div key={idx} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-white truncate">
                            {c.customerName}
                            {c.invoiceNo && (
                              <span className="ml-2 font-mono text-[10px] text-sky-400">
                                {c.invoiceNo}
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {c.description}
                            {c.note ? ` • ${c.note}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0 font-mono">
                          <span className="font-bold text-emerald-400 block">
                            +Rs. {Number(c.amount).toFixed(2)}
                          </span>
                          <span
                            className={`text-[10px] px-1.5 py-0.2 rounded ${
                              c.paymentMethod === 'Cash'
                                ? 'bg-amber-500/20 text-amber-300'
                                : c.paymentMethod === 'Card'
                                ? 'bg-sky-500/20 text-sky-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {c.paymentMethod} (Added to Balance)
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Column B: New Loans Issued on this Date */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-rose-300">
                    New Loans Issued ({loanActivity.loansIssued.length})
                  </span>
                  <span className="font-mono text-xs font-bold text-rose-400">
                    Total: Rs. {Number(loanActivity.totalLoansIssuedAmount || 0).toFixed(2)}
                  </span>
                </div>

                {loanActivity.loansIssued.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    No new loans issued on {selectedDate}.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-800/80 max-h-52 overflow-y-auto pr-1 text-xs">
                    {loanActivity.loansIssued.map((l, idx) => (
                      <div key={idx} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-white truncate">
                            {l.customerName}
                            {l.invoiceNo && (
                              <span className="ml-2 font-mono text-[10px] text-sky-400">
                                {l.invoiceNo}
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">{l.description}</p>
                        </div>
                        <div className="text-right shrink-0 font-mono">
                          <span className="font-bold text-white block">
                            Rs. {Number(l.totalAmount).toFixed(2)}
                          </span>
                          <span className="text-[10px] text-rose-400">
                            Bal: Rs. {Number(l.balanceAmount).toFixed(2)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 2: WEEK WISE VIEW (MONDAY TO SUNDAY SCHEDULE)
         ======================================================== */}
      {viewMode === 'week' && (
        <div className="space-y-6">
          {/* Week Selector Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/50 p-4 rounded-2xl border border-slate-800">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-sky-400" />
                <span>
                  Week Wise Summary ({summaryData?.summary?.startDate || '...'} to {summaryData?.summary?.endDate || '...'})
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Monday to Sunday full 7-day schedule with cash sales and petty expenses.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => handleNavigateWeek(-7)}
                className="p-1.5 rounded-lg bg-slate-950 border border-slate-700 hover:bg-slate-800 text-slate-300 transition"
                title="Previous Week"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1.5 bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-700 text-xs">
                <span className="text-slate-400">Select Date in Week:</span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="bg-transparent text-white font-mono focus:outline-none"
                />
              </div>

              <button
                onClick={() => handleNavigateWeek(7)}
                className="p-1.5 rounded-lg bg-slate-950 border border-slate-700 hover:bg-slate-800 text-slate-300 transition"
                title="Next Week"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <button
                onClick={loadSummaryData}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${summaryLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* 4 Weekly KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-800 p-5 rounded-3xl shadow-xl">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 block mb-1">
                Week Cash Sales
              </span>
              <p className="font-mono font-black text-2xl sm:text-3xl text-emerald-400">
                Rs. {Number(summaryData?.summary?.totalSales || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-slate-400 mt-2">POS cash sales this week</p>
            </div>

            <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-amber-500/30 p-5 rounded-3xl shadow-xl">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400 block mb-1">
                Week Loan Cash In
              </span>
              <p className="font-mono font-black text-2xl sm:text-3xl text-amber-400">
                + Rs. {Number(summaryData?.summary?.totalLoanCash || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-slate-400 mt-2">Loan cash collected this week</p>
            </div>

            <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-800 p-5 rounded-3xl shadow-xl">
              <span className="text-xs font-bold uppercase tracking-wider text-rose-400 block mb-1">
                Week Petty Expenses
              </span>
              <p className="font-mono font-black text-2xl sm:text-3xl text-rose-400">
                - Rs. {Number(summaryData?.summary?.totalExpenses || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-slate-400 mt-2">Petty cash spent this week</p>
            </div>

            <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-sky-500/40 p-5 rounded-3xl shadow-xl">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-400 block mb-1">
                Week Net Cash Flow
              </span>
              <p className="font-mono font-black text-2xl sm:text-3xl text-white">
                Rs. {Number(summaryData?.summary?.netCashFlow || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-sky-300/80 mt-2">Sales + Loan Cash - Expenses</p>
            </div>
          </div>

          {/* 7-Day Weekly Breakdown Table */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              7-Day Weekly Breakdown (Monday to Sunday)
            </h4>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-950/80 text-slate-400 uppercase tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4">Day & Date</th>
                    <th className="py-3 px-4 text-right">Opening Cash</th>
                    <th className="py-3 px-4 text-right">Cash Sales</th>
                    <th className="py-3 px-4 text-right">Loan Cash In</th>
                    <th className="py-3 px-4 text-right">Expenses</th>
                    <th className="py-3 px-4 text-right">Expected Drawer</th>
                    <th className="py-3 px-4 text-right">Counted</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {!summaryData?.dailyBreakdown || summaryData.dailyBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-8 text-slate-500 font-sans">
                        No cash records logged for this week.
                      </td>
                    </tr>
                  ) : (
                    summaryData.dailyBreakdown.map((row: any) => (
                      <tr key={row.dateString} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-4">
                          <span className="font-bold text-sky-400 block">{row.dayName}</span>
                          <span className="text-[10px] text-slate-500 font-sans">{row.dateString}</span>
                        </td>
                        <td className="py-3 px-4 text-right text-slate-300">
                          Rs. {Number(row.openingCash).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-400">
                          Rs. {Number(row.cashSales).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-amber-400">
                          +Rs. {Number(row.loanCashReceived || 0).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right text-rose-400">
                          -Rs. {Number(row.totalExpenses).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-white">
                          Rs. {Number(row.expectedClosingCash).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {row.actualClosingCash !== undefined ? (
                            <span
                              className={`font-bold ${
                                row.difference === 0
                                  ? 'text-emerald-400'
                                  : row.difference > 0
                                  ? 'text-sky-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              Rs. {Number(row.actualClosingCash).toFixed(2)}
                            </span>
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            onClick={() => {
                              setSelectedDate(row.dateString);
                              setViewMode('date');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/40 text-sky-300 border border-sky-500/30 text-[11px] font-sans font-semibold transition"
                          >
                            Open Date
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 3: MONTH WISE VIEW (MONTH SELECTOR & FULL BREAKDOWN)
         ======================================================== */}
      {viewMode === 'month' && (
        <div className="space-y-6">
          {/* Month Selector Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/50 p-4 rounded-2xl border border-slate-800">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-sky-400" />
                <span>
                  Month Wise Summary ({selectedMonth})
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Monthly cash sales, petty expenses, and full calendar breakdown.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => handleNavigateMonth(-1)}
                className="p-1.5 rounded-lg bg-slate-950 border border-slate-700 hover:bg-slate-800 text-slate-300 transition"
                title="Previous Month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1.5 bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-700 text-xs">
                <span className="text-slate-400">Select Month:</span>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="bg-transparent text-white font-mono focus:outline-none"
                />
              </div>

              <button
                onClick={() => handleNavigateMonth(1)}
                className="p-1.5 rounded-lg bg-slate-950 border border-slate-700 hover:bg-slate-800 text-slate-300 transition"
                title="Next Month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <button
                onClick={loadSummaryData}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${summaryLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* 4 Monthly KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-800 p-5 rounded-3xl shadow-xl">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 block mb-1">
                Month Cash Sales
              </span>
              <p className="font-mono font-black text-2xl sm:text-3xl text-emerald-400">
                Rs. {Number(summaryData?.summary?.totalSales || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-slate-400 mt-2">POS cash sales in {selectedMonth}</p>
            </div>

            <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-amber-500/30 p-5 rounded-3xl shadow-xl">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400 block mb-1">
                Month Loan Cash In
              </span>
              <p className="font-mono font-black text-2xl sm:text-3xl text-amber-400">
                + Rs. {Number(summaryData?.summary?.totalLoanCash || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-slate-400 mt-2">Loan cash collected in {selectedMonth}</p>
            </div>

            <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-800 p-5 rounded-3xl shadow-xl">
              <span className="text-xs font-bold uppercase tracking-wider text-rose-400 block mb-1">
                Month Petty Expenses
              </span>
              <p className="font-mono font-black text-2xl sm:text-3xl text-rose-400">
                - Rs. {Number(summaryData?.summary?.totalExpenses || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-slate-400 mt-2">All petty cash spent in {selectedMonth}</p>
            </div>

            <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-sky-500/40 p-5 rounded-3xl shadow-xl">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-400 block mb-1">
                Month Net Cash Flow
              </span>
              <p className="font-mono font-black text-2xl sm:text-3xl text-white">
                Rs. {Number(summaryData?.summary?.netCashFlow || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] text-sky-300/80 mt-2">Sales + Loan Cash - Expenses</p>
            </div>
          </div>

          {/* Monthly Breakdown Table */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Active Days in {selectedMonth} ({summaryData?.dailyBreakdown?.length || 0} Days Recorded)
            </h4>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-950/80 text-slate-400 uppercase tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4 text-right">Opening Cash</th>
                    <th className="py-3 px-4 text-right">Cash Sales</th>
                    <th className="py-3 px-4 text-right">Loan Cash In</th>
                    <th className="py-3 px-4 text-right">Expenses</th>
                    <th className="py-3 px-4 text-right">Expected Drawer</th>
                    <th className="py-3 px-4 text-right">Counted</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {!summaryData?.dailyBreakdown || summaryData.dailyBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-8 text-slate-500 font-sans">
                        No cash records found for {selectedMonth}.
                      </td>
                    </tr>
                  ) : (
                    summaryData.dailyBreakdown.map((row: any) => (
                      <tr key={row.dateString} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-4 font-bold text-sky-400">
                          {row.dateString}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-300">
                          Rs. {Number(row.openingCash).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-emerald-400">
                          Rs. {Number(row.cashSales).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-amber-400">
                          +Rs. {Number(row.loanCashReceived || 0).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right text-rose-400">
                          -Rs. {Number(row.totalExpenses).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-white">
                          Rs. {Number(row.expectedClosingCash).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {row.actualClosingCash !== undefined ? (
                            <span
                              className={`font-bold ${
                                row.difference === 0
                                  ? 'text-emerald-400'
                                  : row.difference > 0
                                  ? 'text-sky-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              Rs. {Number(row.actualClosingCash).toFixed(2)}
                            </span>
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            onClick={() => {
                              setSelectedDate(row.dateString);
                              setViewMode('date');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/40 text-sky-300 border border-sky-500/30 text-[11px] font-sans font-semibold transition"
                          >
                            Open Date
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
