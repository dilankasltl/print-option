'use client';

import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  Plus,
  Trash2,
  RefreshCw,
  Search,
  Edit3,
  Check,
  X,
  DollarSign,
  Layers,
} from 'lucide-react';

interface InvestmentRecord {
  _id: string;
  description: string;
  qtyOrDate?: string;
  amount: number;
  dateString?: string;
  note?: string;
}

export default function InvestTab() {
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [records, setRecords] = useState<InvestmentRecord[]>([]);
  const [grandTotal, setGrandTotal] = useState<number>(0);
  const [filteredTotal, setFilteredTotal] = useState<number>(0);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState('');

  // Add new item form
  const [newDesc, setNewDesc] = useState('');
  const [newQtyOrDate, setNewQtyOrDate] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newNote, setNewNote] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDesc, setEditDesc] = useState('');
  const [editQtyOrDate, setEditQtyOrDate] = useState('');
  const [editAmount, setEditAmount] = useState('');

  const loadInvestments = async (query = searchQuery) => {
    setLoading(true);
    try {
      const url = query.trim()
        ? `/api/investments?q=${encodeURIComponent(query.trim())}`
        : '/api/investments';
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        setRecords(data.records || []);
        setGrandTotal(Number(data.grandTotal) || 0);
        setFilteredTotal(Number(data.filteredTotal) || 0);
        setTotalCount(Number(data.totalCount) || 0);
      }
    } catch (err) {
      console.error('Load investments error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInvestments('');
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadInvestments(searchQuery);
    }, 200);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const handleAddInvestment = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const amt = Number(newAmount);
    if (!newDesc.trim() || isNaN(amt) || amt <= 0) {
      setFeedback({ type: 'err', msg: 'Please enter an item description and valid amount.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/investments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: newDesc.trim(),
          qtyOrDate: newQtyOrDate.trim(),
          amount: amt,
          note: newNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add investment');

      setNewDesc('');
      setNewQtyOrDate('');
      setNewAmount('');
      setNewNote('');
      setFeedback({ type: 'ok', msg: 'New investment added to list!' });
      await loadInvestments(searchQuery);
    } catch (err: any) {
      setFeedback({ type: 'err', msg: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (rec: InvestmentRecord) => {
    setEditingId(rec._id);
    setEditDesc(rec.description);
    setEditQtyOrDate(rec.qtyOrDate || '');
    setEditAmount(String(rec.amount));
  };

  const handleSaveEdit = async (id: string) => {
    const amt = Number(editAmount);
    if (!editDesc.trim() || isNaN(amt) || amt < 0) return;
    try {
      const res = await fetch(`/api/investments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: editDesc.trim(),
          qtyOrDate: editQtyOrDate.trim(),
          amount: amt,
        }),
      });
      if (res.ok) {
        setEditingId(null);
        await loadInvestments(searchQuery);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDelete = async (rec: InvestmentRecord) => {
    if (!confirm(`Delete investment "${rec.description}" (Rs. ${Number(rec.amount).toFixed(2)})?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/investments/${rec._id}`, { method: 'DELETE' });
      if (res.ok) {
        await loadInvestments(searchQuery);
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/60 p-5 sm:p-6 rounded-3xl border border-slate-800">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2.5">
            <TrendingUp className="w-6 h-6 text-emerald-400" />
            <span>Invest &amp; Capital Tracker</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Complete register of equipment, repairs, stock capital, and total shop investments.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadInvestments(searchQuery)}
          disabled={loading}
          className="self-start sm:self-auto px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-2 transition"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-gradient-to-br from-emerald-950/60 to-slate-900 border border-emerald-500/40 p-5 sm:p-6 rounded-3xl shadow-lg">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <DollarSign className="w-4 h-4" /> Total Investment Amount
          </p>
          <p className="font-mono font-black text-2xl sm:text-3xl text-white mt-2">
            Rs. {grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-emerald-300/80 mt-1">
            Combined total across all {totalCount} investment entries
          </p>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 p-5 sm:p-6 rounded-3xl shadow-lg">
          <p className="text-xs font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
            <Layers className="w-4 h-4" /> Entries &amp; Filtered Subtotal
          </p>
          <p className="font-mono font-black text-2xl sm:text-3xl text-sky-300 mt-2">
            {records.length}{' '}
            <span className="text-sm font-semibold text-slate-400">
              {searchQuery.trim() ? `of ${totalCount} items` : 'items recorded'}
            </span>
          </p>
          <p className="text-[11px] text-slate-400 mt-1 font-mono">
            Showing total: Rs. {filteredTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
        </div>
      </div>

      {/* Add More Investment Form */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2 pb-3 border-b border-slate-800">
          <Plus className="w-4 h-4 text-emerald-400" />
          <span>Add New Investment Item</span>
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

        <form onSubmit={handleAddInvestment} className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
          <div className="sm:col-span-5">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Item / Description *
            </label>
            <input
              type="text"
              placeholder="e.g. Laminator Machine, Ink Pack, Paper"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:ring-1 focus:ring-emerald-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Qty / Date (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. 1, 10, or 26-Dec"
              value={newQtyOrDate}
              onChange={(e) => setNewQtyOrDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono focus:ring-1 focus:ring-emerald-500 focus:outline-none"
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
              value={newAmount}
              onChange={(e) => setNewAmount(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono focus:ring-1 focus:ring-emerald-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/30 disabled:opacity-50 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Add</span>
            </button>
          </div>
        </form>
      </div>

      {/* Investments Table */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider">
            Investment Items List ({records.length})
          </h3>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search item, qty, date..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                <th className="py-2.5 px-3 w-12">#</th>
                <th className="py-2.5 px-3">Item / Description</th>
                <th className="py-2.5 px-3 text-center">Qty / Date</th>
                <th className="py-2.5 px-3 text-right">Amount (LKR)</th>
                <th className="py-2.5 px-3 text-center w-24">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-slate-500">
                    No investment items found.
                  </td>
                </tr>
              ) : (
                records.map((rec, idx) => {
                  const isEditing = editingId === rec._id;
                  return (
                    <tr key={rec._id} className="hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-mono text-slate-500">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-semibold text-white">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editDesc}
                            onChange={(e) => setEditDesc(e.target.value)}
                            className="w-full px-2 py-1 rounded bg-slate-950 border border-sky-500 text-white text-xs focus:outline-none"
                          />
                        ) : (
                          rec.description
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono text-slate-300">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editQtyOrDate}
                            onChange={(e) => setEditQtyOrDate(e.target.value)}
                            className="w-24 px-2 py-1 rounded bg-slate-950 border border-sky-500 text-center text-white text-xs focus:outline-none"
                          />
                        ) : rec.qtyOrDate ? (
                          <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/70">
                            {rec.qtyOrDate}
                          </span>
                        ) : (
                          <span className="text-slate-600">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-400">
                        {isEditing ? (
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={editAmount}
                            onChange={(e) => setEditAmount(e.target.value)}
                            className="w-28 px-2 py-1 rounded bg-slate-950 border border-sky-500 text-right text-white text-xs focus:outline-none"
                          />
                        ) : (
                          `Rs. ${Number(rec.amount).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {isEditing ? (
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(rec._id)}
                              className="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white"
                              title="Save"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-1 rounded bg-slate-700 hover:bg-slate-600 text-slate-200"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEdit(rec)}
                              className="p-1 rounded text-slate-400 hover:text-sky-400 hover:bg-sky-500/10"
                              title="Edit"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(rec)}
                              className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-emerald-500/40 bg-emerald-950/30 font-mono">
                <td colSpan={3} className="py-3.5 px-3 text-right font-black uppercase text-emerald-300 text-xs sm:text-sm">
                  {searchQuery.trim() ? 'Filtered Total:' : 'Grand Total Investment:'}
                </td>
                <td className="py-3.5 px-3 text-right font-black text-white text-sm sm:text-base whitespace-nowrap">
                  Rs. {filteredTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
