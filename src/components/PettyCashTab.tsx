'use client';

import React, { useState, useEffect } from 'react';
import {
  Receipt,
  Clock,
  CheckCircle2,
  Plus,
  Trash2,
  RefreshCw,
  Calendar,
  Search,
  AlertCircle,
} from 'lucide-react';

interface PettyExpenseItem {
  id: string;
  dateString: string;
  description: string;
  amount: number;
  category: string;
  time: string;
  status: 'Pending' | 'Settled';
  settledDate?: string;
}

function getLocalTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function PettyCashTab() {
  const todayStr = getLocalTodayStr();

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [expenses, setExpenses] = useState<PettyExpenseItem[]>([]);
  const [pendingExpenses, setPendingExpenses] = useState<PettyExpenseItem[]>([]);
  const [summary, setSummary] = useState({
    pendingCount: 0,
    pendingTotal: 0,
    settledCount: 0,
    settledTotal: 0,
  });

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | 'Pending' | 'Settled'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Add Form
  const [formDate, setFormDate] = useState(todayStr);
  const [formDesc, setFormDesc] = useState('');
  const [formAmount, setFormAmount] = useState<string>('');
  const [formCategory, setFormCategory] = useState('Shop Supplies');
  const [formStatus, setFormStatus] = useState<'Pending' | 'Settled'>('Pending');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const loadExpenses = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/petty-expenses');
      const data = await res.json();
      if (data.success) {
        setExpenses(data.expenses || []);
        setPendingExpenses(data.pendingExpenses || []);
        setSummary(
          data.summary || {
            pendingCount: 0,
            pendingTotal: 0,
            settledCount: 0,
            settledTotal: 0,
          }
        );
      }
    } catch (err) {
      console.error('Load petty expenses error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExpenses();
  }, []);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const amt = Number(formAmount);
    if (!formDesc.trim() || !amt || amt <= 0) {
      setFeedback({ type: 'err', msg: 'Please enter a valid description and amount.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/petty-expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateString: formDate,
          description: formDesc.trim(),
          amount: amt,
          category: formCategory,
          status: formStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add petty expense');

      setFormDesc('');
      setFormAmount('');
      setFeedback({ type: 'ok', msg: data.message || 'Petty expense saved!' });
      await loadExpenses();
    } catch (err: any) {
      setFeedback({ type: 'err', msg: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (item: PettyExpenseItem, nextStatus: 'Pending' | 'Settled') => {
    try {
      const res = await fetch('/api/petty-expenses', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateString: item.dateString,
          expenseId: item.id,
          status: nextStatus,
          settledDate: nextStatus === 'Settled' ? todayStr : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update status');
      await loadExpenses();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleDelete = async (item: PettyExpenseItem) => {
    if (!confirm(`Delete expense "${item.description}" (${item.dateString})?`)) return;
    try {
      const res = await fetch(
        `/api/petty-expenses?dateString=${encodeURIComponent(item.dateString)}&expenseId=${encodeURIComponent(item.id)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete expense');
      await loadExpenses();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const filteredList = expenses.filter((e) => {
    if (statusFilter !== 'all' && e.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        e.description.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.dateString.includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-3xl border border-slate-800">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2.5">
            <Receipt className="w-6 h-6 text-rose-400" />
            <span>Petty Cash / Daily Expenses</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Track pending &amp; settled daily expenses with dates. Settling an expense updates Cash Balance automatically.
          </p>
        </div>

        <button
          onClick={loadExpenses}
          disabled={loading}
          className="self-start sm:self-auto px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-2 transition"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-amber-950/30 border border-amber-500/40 p-5 rounded-3xl">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
            <Clock className="w-4 h-4" /> Pending Expenses ({summary.pendingCount})
          </p>
          <p className="font-mono font-black text-2xl text-amber-300 mt-2">
            Rs. {Number(summary.pendingTotal || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-amber-200/70 mt-1">
            Awaiting settlement across all dates
          </p>
        </div>

        <div className="bg-emerald-950/30 border border-emerald-500/40 p-5 rounded-3xl">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> Settled Expenses ({summary.settledCount})
          </p>
          <p className="font-mono font-black text-2xl text-emerald-300 mt-2">
            Rs. {Number(summary.settledTotal || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-emerald-200/70 mt-1">
            Deducted in Daily Cash Balance
          </p>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 p-5 rounded-3xl">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Receipt className="w-4 h-4 text-rose-400" /> Combined Total
          </p>
          <p className="font-mono font-black text-2xl text-white mt-2">
            Rs.{' '}
            {Number((summary.pendingTotal || 0) + (summary.settledTotal || 0)).toLocaleString(
              'en-US',
              { minimumFractionDigits: 2 }
            )}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {summary.pendingCount + summary.settledCount} total logged entries
          </p>
        </div>
      </div>

      {/* ALREADY PENDING LIST WITH DATES (Highlighted) */}
      <div className="bg-slate-900/80 border border-amber-500/40 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-amber-300 uppercase tracking-wider flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400" />
              <span>Pending Petty Expenses ({pendingExpenses.length})</span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Pending items listed with their original date. Click &ldquo;Mark Settled&rdquo; once paid.
            </p>
          </div>
          <span className="font-mono text-sm font-black text-amber-400">
            Total Pending: Rs. {Number(summary.pendingTotal || 0).toFixed(2)}
          </span>
        </div>

        {pendingExpenses.length === 0 ? (
          <div className="p-6 rounded-2xl bg-slate-950/60 border border-slate-800/80 text-center text-xs text-slate-400">
            No pending petty expenses right now. All expenses are settled!
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80 rounded-2xl border border-amber-500/20 bg-slate-950/70 overflow-hidden">
            {pendingExpenses.map((item) => (
              <div
                key={`${item.dateString}-${item.id}`}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-amber-500/5 transition"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono text-[11px] font-bold flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {item.dateString}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 text-[10px] font-semibold">
                      {item.category}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 text-[10px] font-bold">
                      PENDING
                    </span>
                  </div>
                  <p className="font-bold text-white text-sm">{item.description}</p>
                  {item.time && (
                    <p className="text-[10px] text-slate-500 font-mono">Logged at {item.time}</p>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span className="font-mono font-black text-base text-amber-300">
                    Rs. {Number(item.amount).toFixed(2)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(item, 'Settled')}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/25 transition"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark Settled</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    className="p-2 rounded-xl text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                    title="Delete expense"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ADD NEW PETTY EXPENSE */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2 pb-3 border-b border-slate-800">
          <Plus className="w-4 h-4 text-rose-400" />
          <span>Add New Petty Cash / Expense</span>
        </h3>

        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs ${
              feedback.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {feedback.msg}
          </div>
        )}

        <form onSubmit={handleAddExpense} className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Date *
            </label>
            <input
              type="date"
              value={formDate}
              onChange={(e) => setFormDate(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono focus:ring-1 focus:ring-rose-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Description *
            </label>
            <input
              type="text"
              placeholder="e.g. Tea, Paper Roll, Courier, Transport"
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:ring-1 focus:ring-rose-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Amount (LKR) *
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={formAmount}
              onChange={(e) => setFormAmount(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono focus:ring-1 focus:ring-rose-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Category
            </label>
            <select
              value={formCategory}
              onChange={(e) => setFormCategory(e.target.value)}
              className="w-full px-2.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:ring-1 focus:ring-rose-500 focus:outline-none"
            >
              <option value="Shop Supplies">Shop Supplies</option>
              <option value="Refreshments">Refreshments / Tea</option>
              <option value="Transport">Transport / Courier</option>
              <option value="Maintenance">Maintenance</option>
              <option value="Utilities">Utilities</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div className="sm:col-span-2 flex flex-col justify-end">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Status
            </label>
            <div className="flex items-center gap-2">
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as 'Pending' | 'Settled')}
                className="w-full px-2 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-semibold focus:ring-1 focus:ring-rose-500 focus:outline-none"
              >
                <option value="Pending">Pending</option>
                <option value="Settled">Settled</option>
              </select>
              <button
                type="submit"
                disabled={submitting}
                className="px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold shrink-0 shadow-md shadow-rose-600/30 disabled:opacity-50"
                title="Add Expense"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* ALL PETTY EXPENSES LOG */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider">
            All Petty Expenses History ({filteredList.length})
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search description, date..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:ring-1 focus:ring-sky-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
              {(['all', 'Pending', 'Settled'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                    statusFilter === st
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {st === 'all' ? 'All' : st}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Description</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-slate-500">
                    No petty expenses found.
                  </td>
                </tr>
              ) : (
                filteredList.map((item) => (
                  <tr key={`${item.dateString}-${item.id}`} className="hover:bg-slate-800/40">
                    <td className="py-3 px-3 font-mono text-slate-300 whitespace-nowrap">
                      {item.dateString}
                      {item.time && (
                        <span className="block text-[10px] text-slate-500">{item.time}</span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-semibold text-white">
                      {item.description}
                      {item.status === 'Settled' && item.settledDate && (
                        <span className="block text-[10px] text-emerald-400/80 font-mono">
                          Settled: {item.settledDate}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-400">{item.category}</td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-rose-400">
                      Rs. {Number(item.amount).toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          item.status === 'Pending'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {item.status === 'Pending' ? (
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(item, 'Settled')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/30 font-bold text-[11px]"
                          >
                            Settle
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(item, 'Pending')}
                            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-amber-300 text-[10px]"
                            title="Reopen as Pending"
                          >
                            Reopen
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="p-1 rounded-lg text-slate-500 hover:text-rose-400"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
