'use client';

import React, { useState, useEffect, useRef } from 'react';
import StockDeductPicker, { DeductItemSelection } from '@/components/StockDeductPicker';
import {
  BookOpen,
  Plus,
  Search,
  RefreshCw,
  Phone,
  MessageCircle,
  CheckCircle2,
  Clock,
  AlertCircle,
  Trash2,
  X,
  DollarSign,
  Users,
  Calendar,
  Banknote,
  CreditCard,
  Building,
  History,
  UserCheck,
  Package,
  ChevronDown,
} from 'lucide-react';

interface StockItemOption {
  _id: string;
  itno: string;
  itemName: string;
  availableQty: number;
  actualPrice?: number;
  unitPrice: number;
  reason?: string;
  isPrintout?: boolean;
}

interface SelectedLoanItem {
  itno: string;
  itemName: string;
  qty: number;
  unitPrice: number;
  availableQty: number;
  isPrintout?: boolean;
  deductFromItno?: string;
  deductItems?: DeductItemSelection[];
}

interface CreditPayment {
  id: string;
  amount: number;
  dateString: string;
  paymentMethod: 'Cash' | 'Card' | 'Bank Transfer';
  note?: string;
  recordedBy: string;
  paidAt: string;
}

interface CreditRecordType {
  _id: string;
  customerName: string;
  customerPhone?: string;
  dateString: string;
  dueDate?: string;
  invoiceNo?: string;
  description: string;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  status: 'Pending' | 'Partial' | 'Settled';
  payments: CreditPayment[];
  notes?: string;
  recordedBy: string;
  createdAt: string;
}

interface CreditTabProps {
  isAdmin?: boolean;
  items?: StockItemOption[];
  onRefreshItems?: () => void;
}

function formatWhatsAppNumber(phone?: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('0') && digits.length === 10) {
    return '94' + digits.substring(1);
  }
  if (digits.startsWith('94')) return digits;
  if (digits.length === 9) return '94' + digits;
  return digits;
}

function getLocalTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function CreditTab({
  isAdmin = false,
  items = [],
  onRefreshItems,
}: CreditTabProps) {
  const todayStr = getLocalTodayStr();

  const [records, setRecords] = useState<CreditRecordType[]>([]);
  const [customersList, setCustomersList] = useState<Array<{ name: string; phone: string }>>([]);
  const [summary, setSummary] = useState({
    totalCreditAmount: 0,
    totalPaidAmount: 0,
    totalOutstandingBalance: 0,
    pendingCount: 0,
    settledCount: 0,
    totalRecords: 0,
  });
  const [loading, setLoading] = useState(false);

  // Filters & view mode
  const [viewMode, setViewMode] = useState<'customers' | 'entries'>('customers');
  const [statusFilter, setStatusFilter] = useState<'Unsettled' | 'All' | 'Settled'>('Unsettled');
  const [searchQuery, setSearchQuery] = useState('');

  // Add Credit Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addForm, setAddForm] = useState({
    customerName: '',
    customerPhone: '',
    description: '',
    totalAmount: '',
    paidAmount: '',
    dateString: todayStr,
    dueDate: '',
    notes: '',
  });
  const [addSubmitting, setAddSubmitting] = useState(false);
  const [addError, setAddError] = useState('');

  // Stock Item Selector state inside Add Loan Modal
  const [loanItemSearch, setLoanItemSearch] = useState('');
  const [isLoanItemDropdownOpen, setIsLoanItemDropdownOpen] = useState(false);
  const [selectedLoanItems, setSelectedLoanItems] = useState<SelectedLoanItem[]>([]);
  const [deductStockOnLoan, setDeductStockOnLoan] = useState(true);
  const loanItemDropdownRef = useRef<HTMLDivElement>(null);

  const sortedStockItems = [...items].sort((a, b) =>
    (a.itno || '').localeCompare(b.itno || '', undefined, {
      numeric: true,
      sensitivity: 'base',
    })
  );

  const filteredStockItems = sortedStockItems.filter((it) => {
    const q = loanItemSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      it.itemName.toLowerCase().includes(q) ||
      it.itno.toLowerCase().includes(q) ||
      (it.reason && it.reason.toLowerCase().includes(q))
    );
  });

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        loanItemDropdownRef.current &&
        !loanItemDropdownRef.current.contains(event.target as Node)
      ) {
        setIsLoanItemDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const syncFormWithSelectedItems = (updatedItems: SelectedLoanItem[]) => {
    setSelectedLoanItems(updatedItems);
    if (updatedItems.length > 0) {
      const desc = updatedItems
        .map((it) => {
          if (it.deductItems && it.deductItems.length > 0) {
            const listStr = it.deductItems.map((d) => `${d.itno} x${d.qty}`).join(', ');
            return `${it.itno} - ${it.itemName} (x${it.qty}, from ${listStr})`;
          }
          return it.deductFromItno
            ? `${it.itno} - ${it.itemName} (x${it.qty}, from ${it.deductFromItno})`
            : `${it.itno} - ${it.itemName} (x${it.qty})`;
        })
        .join(', ');
      const total = updatedItems.reduce(
        (sum, it) => sum + (Number(it.qty) || 1) * (Number(it.unitPrice) || 0),
        0
      );
      setAddForm((prev) => ({
        ...prev,
        description: desc,
        totalAmount: total > 0 ? total.toFixed(2) : prev.totalAmount,
      }));
    }
  };

  const handlePickStockItem = (stockItem: StockItemOption) => {
    const existingIndex = selectedLoanItems.findIndex(
      (s) => s.itno === stockItem.itno
    );
    let updated: SelectedLoanItem[];
    if (existingIndex > -1) {
      updated = selectedLoanItems.map((s, idx) =>
        idx === existingIndex ? { ...s, qty: s.qty + 1 } : s
      );
    } else {
      updated = [
        ...selectedLoanItems,
        {
          itno: stockItem.itno,
          itemName: stockItem.itemName,
          qty: 1,
          unitPrice: Number(stockItem.unitPrice) || 0,
          availableQty: Number(stockItem.availableQty) || 0,
          isPrintout: Boolean(stockItem.isPrintout),
          deductItems: [],
        },
      ];
    }
    setDeductStockOnLoan(true);
    syncFormWithSelectedItems(updated);
    setLoanItemSearch('');
    setIsLoanItemDropdownOpen(false);
  };

  const handleUpdateSelectedDeductItems = (index: number, deductItems: DeductItemSelection[]) => {
    const updated = selectedLoanItems.map((it, idx) =>
      idx === index ? { ...it, deductItems } : it
    );
    syncFormWithSelectedItems(updated);
  };

  const handleUpdateSelectedQty = (index: number, newQty: number) => {
    const updated = selectedLoanItems.map((it, idx) =>
      idx === index ? { ...it, qty: Math.max(1, newQty || 1) } : it
    );
    syncFormWithSelectedItems(updated);
  };

  const handleUpdateSelectedPrice = (index: number, newPrice: number) => {
    const updated = selectedLoanItems.map((it, idx) =>
      idx === index ? { ...it, unitPrice: Math.max(0, newPrice || 0) } : it
    );
    syncFormWithSelectedItems(updated);
  };

  const handleRemoveSelectedItem = (index: number) => {
    const updated = selectedLoanItems.filter((_, idx) => idx !== index);
    syncFormWithSelectedItems(updated);
  };

  // Payment / Settlement Modal
  const [selectedCredit, setSelectedCredit] = useState<CreditRecordType | null>(null);
  const [payAmount, setPayAmount] = useState<string>('');
  const [payMethod, setPayMethod] = useState<'Cash' | 'Card' | 'Bank Transfer'>('Cash');
  const [payDate, setPayDate] = useState(todayStr);
  const [payNote, setPayNote] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payError, setPayError] = useState('');

  const getAuthHeaders = () => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('print_option_token') : null;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  };

  const fetchCredits = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('status', statusFilter);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());

      const res = await fetch(`/api/credits?${params.toString()}`);
      const data = await res.json();
      if (data.success) {
        setRecords(data.records || []);
        setSummary(
          data.summary || {
            totalCreditAmount: 0,
            totalPaidAmount: 0,
            totalOutstandingBalance: 0,
            pendingCount: 0,
            settledCount: 0,
            totalRecords: 0,
          }
        );
        setCustomersList(data.customers || []);
      }
    } catch (err) {
      console.error('Fetch credits error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCredits();
  }, [statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchCredits();
  };

  // Add New Credit Entry
  const handleAddCredit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError('');

    if (!addForm.customerName.trim()) {
      setAddError('Customer name is required');
      return;
    }
    if (!addForm.description.trim()) {
      setAddError('Description / Items note is required');
      return;
    }
    const total = Number(addForm.totalAmount);
    if (!total || total <= 0) {
      setAddError('Please enter a valid amount greater than 0');
      return;
    }

    if (deductStockOnLoan && selectedLoanItems.length > 0) {
      const requestedTotals: Record<string, number> = {};
      for (const it of selectedLoanItems) {
        if (it.isPrintout) {
          if (it.deductItems && it.deductItems.length > 0) {
            for (const d of it.deductItems) {
              requestedTotals[d.itno] = (requestedTotals[d.itno] || 0) + d.qty;
              const target = items.find((s) => s.itno === d.itno);
              if (target && requestedTotals[d.itno] > target.availableQty) {
                setAddError(
                  `Insufficient stock in ${target.itno} (${target.itemName}) for "${it.itemName}". Available: ${target.availableQty}, Requested total: ${requestedTotals[d.itno]}.`
                );
                return;
              }
            }
          }
        } else {
          requestedTotals[it.itno] = (requestedTotals[it.itno] || 0) + it.qty;
          if (requestedTotals[it.itno] > it.availableQty) {
            setAddError(
              `Insufficient stock for "${it.itemName}" (${it.itno}). Available: ${it.availableQty}, Requested: ${requestedTotals[it.itno]}.`
            );
            return;
          }
        }
      }
    }

    setAddSubmitting(true);
    try {
      const res = await fetch('/api/credits', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          ...addForm,
          totalAmount: total,
          paidAmount: Number(addForm.paidAmount) || 0,
          selectedItems: selectedLoanItems.map((it) => ({
            itno: it.itno,
            itemName: it.itemName,
            qty: it.qty,
            unitPrice: it.unitPrice,
            isPrintout: it.isPrintout,
            deductItems:
              it.isPrintout && it.deductItems && it.deductItems.length > 0
                ? it.deductItems.map((d) => ({ itno: d.itno, qty: d.qty }))
                : undefined,
          })),
          deductStock: deductStockOnLoan && selectedLoanItems.length > 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add loan entry');

      setIsAddModalOpen(false);
      setAddForm({
        customerName: '',
        customerPhone: '',
        description: '',
        totalAmount: '',
        paidAmount: '',
        dateString: todayStr,
        dueDate: '',
        notes: '',
      });
      setSelectedLoanItems([]);
      setLoanItemSearch('');
      setDeductStockOnLoan(true);
      fetchCredits();
      if (deductStockOnLoan && selectedLoanItems.length > 0 && onRefreshItems) {
        onRefreshItems();
      }
    } catch (err: any) {
      setAddError(err.message);
    } finally {
      setAddSubmitting(false);
    }
  };

  // Open Payment Modal
  const handleOpenPayment = (record: CreditRecordType) => {
    setSelectedCredit(record);
    setPayAmount(record.balanceAmount > 0 ? String(record.balanceAmount) : '');
    setPayMethod('Cash');
    setPayDate(todayStr);
    setPayNote('');
    setPayError('');
  };

  // Submit Payment
  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCredit) return;

    const amount = Number(payAmount);
    if (!amount || amount <= 0) {
      setPayError('Please enter a valid payment amount');
      return;
    }

    setPaySubmitting(true);
    setPayError('');
    try {
      const res = await fetch(`/api/credits/${selectedCredit._id}`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          paymentAmount: amount,
          paymentMethod: payMethod,
          dateString: payDate,
          note: payNote,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record payment');

      setSelectedCredit(null);
      fetchCredits();
      if (onRefreshItems) {
        onRefreshItems();
      }
    } catch (err: any) {
      setPayError(err.message);
    } finally {
      setPaySubmitting(false);
    }
  };

  // Delete Credit Entry (Admin only)
  const handleDeleteCredit = async (record: CreditRecordType) => {
    if (!confirm(`Delete credit entry for "${record.customerName}" (Rs. ${record.totalAmount.toFixed(2)})?`)) {
      return;
    }

    try {
      const res = await fetch(`/api/credits/${record._id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete');
      fetchCredits();
      if (onRefreshItems) {
        onRefreshItems();
      }
    } catch (err: any) {
      alert(err.message);
    }
  };

  // Client-side instant search filter over loaded records
  const filteredRecords = records.filter((r) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      r.customerName.toLowerCase().includes(q) ||
      (r.customerPhone && r.customerPhone.toLowerCase().includes(q)) ||
      (r.invoiceNo && r.invoiceNo.toLowerCase().includes(q)) ||
      r.description.toLowerCase().includes(q)
    );
  });

  // Group records by Customer Name for "By Customer" view
  const groupedCustomers = Object.values(
    filteredRecords.reduce((acc: Record<string, any>, rec) => {
      const key = rec.customerName.trim().toLowerCase();
      if (!acc[key]) {
        acc[key] = {
          customerName: rec.customerName.trim(),
          customerPhone: rec.customerPhone || '',
          totalAmount: 0,
          paidAmount: 0,
          balanceAmount: 0,
          entries: [],
        };
      }
      if (!acc[key].customerPhone && rec.customerPhone) {
        acc[key].customerPhone = rec.customerPhone;
      }
      acc[key].totalAmount += rec.totalAmount || 0;
      acc[key].paidAmount += rec.paidAmount || 0;
      acc[key].balanceAmount += rec.balanceAmount || 0;
      acc[key].entries.push(rec);
      return acc;
    }, {})
  ).sort((a: any, b: any) => b.balanceAmount - a.balanceAmount);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-3xl border border-slate-800">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2.5">
            <BookOpen className="w-6 h-6 text-amber-400" />
            <span>Loan Book</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Manage customer loans, track balances, record settlements, and send reminders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              setAddError('');
              setSelectedLoanItems([]);
              setLoanItemSearch('');
              setDeductStockOnLoan(true);
              setIsAddModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold text-xs sm:text-sm shadow-lg shadow-amber-600/30 transition-all hover:scale-105"
          >
            <Plus className="w-4 h-4" />
            <span>Add Loan Entry</span>
          </button>

          <button
            onClick={fetchCredits}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
            title="Refresh Loan Book"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-rose-500/30 p-5 rounded-3xl shadow-xl">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-rose-400">
              Outstanding Loan
            </span>
            <AlertCircle className="w-4 h-4 text-rose-400" />
          </div>
          <p className="font-mono font-black text-2xl sm:text-3xl text-rose-400">
            Rs. {Number(summary.totalOutstandingBalance || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-slate-400 mt-2">
            Total loan balance yet to be collected
          </p>
        </div>

        <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-emerald-500/30 p-5 rounded-3xl shadow-xl">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
              Total Collected
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="font-mono font-black text-2xl sm:text-3xl text-emerald-400">
            Rs. {Number(summary.totalPaidAmount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-slate-400 mt-2">
            Payments received from loan customers
          </p>
        </div>

        <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-800 p-5 rounded-3xl shadow-xl">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-sky-400">
              Total Loan Issued
            </span>
            <DollarSign className="w-4 h-4 text-sky-400" />
          </div>
          <p className="font-mono font-black text-2xl sm:text-3xl text-white">
            Rs. {Number(summary.totalCreditAmount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-slate-400 mt-2">
            Across {summary.totalRecords || 0} loan bills / entries
          </p>
        </div>

        <div className="bg-gradient-to-br from-slate-900 to-slate-950 border border-amber-500/30 p-5 rounded-3xl shadow-xl">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Pending Bills
            </span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <p className="font-mono font-black text-3xl text-amber-400">
            {summary.pendingCount || 0}
          </p>
          <p className="text-[11px] text-slate-400 mt-2">
            {summary.settledCount || 0} fully settled bills
          </p>
        </div>
      </div>

      {/* Filters & View Toggles Bar */}
      <div className="bg-slate-900/70 p-4 rounded-2xl border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search customer name, phone, invoice, item..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white placeholder-slate-500 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </form>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status Filter */}
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
            {(['Unsettled', 'All', 'Settled'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  statusFilter === st
                    ? 'bg-amber-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {st === 'Unsettled' ? 'Pending' : st}
              </button>
            ))}
          </div>

          {/* View Mode Switch */}
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button
              onClick={() => setViewMode('customers')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                viewMode === 'customers'
                  ? 'bg-sky-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>By Customer</span>
            </button>
            <button
              onClick={() => setViewMode('entries')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                viewMode === 'entries'
                  ? 'bg-sky-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>All Bills</span>
            </button>
          </div>
        </div>
      </div>

      {/* VIEW 1: GROUPED BY CUSTOMER */}
      {viewMode === 'customers' && (
        <div className="space-y-4">
          {loading && records.length === 0 ? (
            <div className="bg-slate-900/70 border border-slate-800 rounded-3xl p-12 text-center text-slate-400">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-amber-400" />
              <span className="text-xs">Loading loan accounts...</span>
            </div>
          ) : groupedCustomers.length === 0 ? (
            <div className="bg-slate-900/70 border border-slate-800 rounded-3xl p-12 text-center text-slate-400">
              <BookOpen className="w-8 h-8 mx-auto mb-2 text-slate-600" />
              <p className="font-semibold text-slate-300 text-sm">No loan records found</p>
              <p className="text-xs text-slate-500 mt-1">
                Click &ldquo;Add Loan Entry&rdquo; or select &ldquo;Loan&rdquo; payment during Mark Stock OUT.
              </p>
            </div>
          ) : (
            groupedCustomers.map((cust: any, idx: number) => {
              const waNum = formatWhatsAppNumber(cust.customerPhone);
              const waMsg = encodeURIComponent(
                `Hello ${cust.customerName}, friendly reminder from PRINT OPTION regarding your pending loan balance of Rs. ${Number(
                  cust.balanceAmount
                ).toFixed(2)}. Hotline: +94 71 723 7290. Thank you!`
              );

              return (
                <div
                  key={idx}
                  className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-4"
                >
                  {/* Customer Card Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base sm:text-lg font-black text-white">
                          {cust.customerName}
                        </h3>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                          {cust.entries.length} {cust.entries.length === 1 ? 'bill' : 'bills'}
                        </span>
                      </div>

                      {cust.customerPhone && (
                        <div className="flex flex-wrap items-center gap-2 mt-1.5">
                          <a
                            href={`tel:${cust.customerPhone}`}
                            className="inline-flex items-center gap-1 text-xs text-sky-400 hover:underline font-mono"
                          >
                            <Phone className="w-3 h-3" />
                            <span>{cust.customerPhone}</span>
                          </a>

                          {waNum && cust.balanceAmount > 0 && (
                            <a
                              href={`https://wa.me/${waNum}?text=${waMsg}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 text-[11px] font-semibold transition"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>WhatsApp Reminder</span>
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 font-mono">
                      <div className="text-left sm:text-right">
                        <span className="block text-[10px] uppercase text-slate-400">Paid</span>
                        <span className="text-xs sm:text-sm font-bold text-emerald-400">
                          Rs. {Number(cust.paidAmount).toFixed(2)}
                        </span>
                      </div>
                      <div className="text-left sm:text-right px-3 py-1.5 rounded-2xl bg-slate-950 border border-slate-800">
                        <span className="block text-[10px] uppercase text-slate-400">
                          Remaining Balance
                        </span>
                        <span
                          className={`text-base sm:text-lg font-black ${
                            cust.balanceAmount > 0 ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          Rs. {Number(cust.balanceAmount).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Customer's Individual Bills */}
                  <div className="divide-y divide-slate-800/70">
                    {cust.entries.map((entry: CreditRecordType) => {
                      const isOverdue =
                        entry.status !== 'Settled' &&
                        entry.dueDate &&
                        entry.dueDate < todayStr;

                      return (
                        <div
                          key={entry._id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-slate-400">{entry.dateString}</span>
                              {entry.invoiceNo && (
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sky-950 text-sky-300 border border-sky-800/60">
                                  {entry.invoiceNo}
                                </span>
                              )}
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  entry.status === 'Settled'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : entry.status === 'Partial'
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {entry.status}
                              </span>
                              {isOverdue && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600/30 text-rose-200 border border-rose-500/40">
                                  Due: {entry.dueDate}
                                </span>
                              )}
                            </div>
                            <p className="font-semibold text-white text-xs sm:text-sm">
                              {entry.description}
                            </p>
                            {entry.notes && (
                              <p className="text-[11px] text-slate-400">{entry.notes}</p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 font-mono shrink-0">
                            <div className="text-left sm:text-right">
                              <p className="text-slate-400 text-[10px]">
                                Total: Rs. {Number(entry.totalAmount).toFixed(2)}
                              </p>
                              <p
                                className={`font-black text-xs sm:text-sm ${
                                  entry.balanceAmount > 0 ? 'text-amber-400' : 'text-emerald-400'
                                }`}
                              >
                                Bal: Rs. {Number(entry.balanceAmount).toFixed(2)}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 font-sans">
                              <button
                                onClick={() => handleOpenPayment(entry)}
                                className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1 transition ${
                                  entry.balanceAmount > 0
                                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20'
                                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                                }`}
                              >
                                {entry.balanceAmount > 0 ? (
                                  <>
                                    <DollarSign className="w-3.5 h-3.5" />
                                    <span>Pay / Settle</span>
                                  </>
                                ) : (
                                  <>
                                    <History className="w-3.5 h-3.5" />
                                    <span>History</span>
                                  </>
                                )}
                              </button>

                              {isAdmin && (
                                <button
                                  onClick={() => handleDeleteCredit(entry)}
                                  className="p-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition"
                                  title="Delete Entry (Admin)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* VIEW 2: ALL CREDIT ENTRIES TABLE */}
      {viewMode === 'entries' && (
        <div className="bg-slate-900/80 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-950/80 text-slate-400 text-xs uppercase font-mono tracking-wider border-b border-slate-800">
                <tr>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Customer</th>
                  <th className="py-3.5 px-4">Description / Invoice</th>
                  <th className="py-3.5 px-4 text-right">Total</th>
                  <th className="py-3.5 px-4 text-right">Paid</th>
                  <th className="py-3.5 px-4 text-right">Balance</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  <th className="py-3.5 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredRecords.length === 0 ? (
                  <td colSpan={8} className="text-center py-10 text-slate-400 text-xs">
                    No matching loan bills found.
                  </td>
                ) : (
                  filteredRecords.map((rec) => (
                    <tr key={rec._id} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-4 font-mono text-xs text-slate-300 whitespace-nowrap">
                        {rec.dateString}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-white text-xs sm:text-sm">{rec.customerName}</p>
                        {rec.customerPhone && (
                          <p className="text-[11px] font-mono text-sky-400">{rec.customerPhone}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <p className="text-slate-200 text-xs">{rec.description}</p>
                        {rec.invoiceNo && (
                          <span className="font-mono text-[10px] text-sky-400">{rec.invoiceNo}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-300">
                        Rs. {Number(rec.totalAmount).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-400">
                        Rs. {Number(rec.paidAmount).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-rose-400">
                        Rs. {Number(rec.balanceAmount).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            rec.status === 'Settled'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : rec.status === 'Partial'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {rec.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleOpenPayment(rec)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/30 text-xs font-semibold"
                          >
                            {rec.balanceAmount > 0 ? 'Pay' : 'View'}
                          </button>
                          {isAdmin && (
                            <button
                              onClick={() => handleDeleteCredit(rec)}
                              className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: ADD CREDIT ENTRY */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-3xl p-6 sm:p-7 shadow-2xl relative my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-amber-400" />
                <span>Add Loan Entry</span>
              </h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {addError && (
              <div className="mt-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
                {addError}
              </div>
            )}

            <form onSubmit={handleAddCredit} className="mt-4 space-y-4 text-xs">
              {customersList.length > 0 && (
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                  <p className="text-[11px] font-semibold text-slate-400 mb-1.5 flex items-center gap-1">
                    <UserCheck className="w-3.5 h-3.5 text-amber-400" />
                    <span>Existing Loan Customers:</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                    {customersList.slice(0, 12).map((c, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setAddForm({
                            ...addForm,
                            customerName: c.name,
                            customerPhone: c.phone || addForm.customerPhone,
                          })
                        }
                        className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-amber-600/20 border border-slate-700 hover:border-amber-500/40 text-[11px] text-slate-200 transition"
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold uppercase tracking-wider text-slate-300 mb-1">
                    Customer Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={addForm.customerName}
                    onChange={(e) => setAddForm({ ...addForm, customerName: e.target.value })}
                    placeholder="e.g. Kasun Perera"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold uppercase tracking-wider text-slate-300 mb-1">
                    Phone Number (WhatsApp)
                  </label>
                  <input
                    type="text"
                    value={addForm.customerPhone}
                    onChange={(e) => setAddForm({ ...addForm, customerPhone: e.target.value })}
                    placeholder="07X XXXXXXX"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Searchable Stock Item Selector */}
              <div ref={loanItemDropdownRef} className="relative">
                <label className="block font-semibold uppercase tracking-wider text-slate-300 mb-1 flex items-center justify-between">
                  <span>Select Items from Stock</span>
                  <span className="text-[10px] text-slate-500 font-normal normal-case">
                    Type name/ITNO or click to browse ({sortedStockItems.length} items)
                  </span>
                </label>
                <div className="relative">
                  <Package className="w-4 h-4 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={loanItemSearch}
                    onFocus={() => setIsLoanItemDropdownOpen(true)}
                    onChange={(e) => {
                      setLoanItemSearch(e.target.value);
                      setIsLoanItemDropdownOpen(true);
                    }}
                    placeholder="Type item name or code to pick from stock..."
                    className="w-full pl-9 pr-14 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white placeholder-slate-500 text-xs sm:text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {loanItemSearch && (
                      <button
                        type="button"
                        onClick={() => {
                          setLoanItemSearch('');
                          setIsLoanItemDropdownOpen(true);
                        }}
                        className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800"
                        title="Clear search"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsLoanItemDropdownOpen((prev) => !prev)}
                      className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800"
                      title="Toggle item list"
                    >
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${
                          isLoanItemDropdownOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {isLoanItemDropdownOpen && (
                  <div className="absolute z-30 left-0 right-0 mt-1.5 max-h-56 overflow-y-auto rounded-2xl bg-slate-950 border border-slate-700 shadow-2xl divide-y divide-slate-800/80">
                    {filteredStockItems.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-400">
                        No matching items found for &ldquo;{loanItemSearch}&rdquo;.
                      </div>
                    ) : (
                      filteredStockItems.map((it) => (
                        <button
                          key={it._id}
                          type="button"
                          onClick={() => handlePickStockItem(it)}
                          className="w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-amber-500/10 transition text-xs"
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2">
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-950 text-cyan-300 border border-sky-800/60 shrink-0">
                              {it.itno}
                            </span>
                            <span className="font-semibold text-white truncate">
                              {it.itemName}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0 font-mono">
                            {it.isPrintout ? (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-fuchsia-500/20 text-fuchsia-300 font-bold">
                                PRINTOUT / OTHER
                              </span>
                            ) : (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded ${
                                  it.availableQty <= 0
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-slate-800 text-slate-300'
                                }`}
                              >
                                Qty: {it.availableQty}
                              </span>
                            )}
                            <span className="font-bold text-emerald-400">
                              Rs. {Number(it.unitPrice).toFixed(2)}
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* Selected Stock Items Cart */}
                {selectedLoanItems.length > 0 && (
                  <div className="mt-2.5 space-y-2 p-2.5 rounded-2xl bg-slate-950/90 border border-amber-500/30">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-amber-300">
                        Selected Items ({selectedLoanItems.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => syncFormWithSelectedItems([])}
                        className="text-[10px] text-rose-400 hover:underline"
                      >
                        Clear all
                      </button>
                    </div>
                    <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                      {selectedLoanItems.map((it, idx) => (
                        <div
                          key={it.itno}
                          className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-[11px] space-y-2"
                        >
                          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-white truncate">
                                <span
                                  className={`font-mono mr-1.5 ${
                                    it.isPrintout ? 'text-fuchsia-400' : 'text-cyan-400'
                                  }`}
                                >
                                  {it.itno}
                                </span>
                                {it.itemName}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0 font-mono">
                              <input
                                type="number"
                                min="1"
                                value={it.qty}
                                onChange={(e) =>
                                  handleUpdateSelectedQty(idx, Number(e.target.value))
                                }
                                className="w-12 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-center text-white font-bold"
                                title="Quantity"
                              />
                              <span className="text-slate-500">&times;</span>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={it.unitPrice}
                                onChange={(e) =>
                                  handleUpdateSelectedPrice(idx, Number(e.target.value))
                                }
                                className="w-20 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-right text-emerald-400 font-bold"
                                title="Unit Price (LKR)"
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveSelectedItem(idx)}
                                className="p-1 rounded text-rose-400 hover:bg-rose-500/20"
                                title="Remove item"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {it.isPrintout && (
                            <StockDeductPicker
                              compact
                              items={items}
                              selectedItems={it.deductItems || []}
                              onChangeSelected={(deductList) =>
                                handleUpdateSelectedDeductItems(idx, deductList)
                              }
                              defaultQty={it.qty}
                              label="Deduct Stock From Item(s) (ITNO)"
                              placeholder="Select stock items (e.g. 032, 031)..."
                            />
                          )}
                        </div>
                      ))}
                    </div>

                    <label className="flex items-center gap-2 pt-1 text-[11px] text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={deductStockOnLoan}
                        onChange={(e) => setDeductStockOnLoan(e.target.checked)}
                        className="w-3.5 h-3.5 rounded border-slate-700 text-amber-500 focus:ring-amber-500 bg-slate-900"
                      />
                      <span>Auto-deduct selected quantities from Stock Inventory</span>
                    </label>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Items / Printing Job Description *
                </label>
                <input
                  type="text"
                  required
                  value={addForm.description}
                  onChange={(e) => setAddForm({ ...addForm, description: e.target.value })}
                  placeholder="Selected items auto-fill here, or type custom job..."
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold uppercase tracking-wider text-slate-300 mb-1">
                    Total Loan Amount (LKR) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={addForm.totalAmount}
                    onChange={(e) => setAddForm({ ...addForm, totalAmount: e.target.value })}
                    placeholder="0.00"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-amber-400 font-mono font-bold text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold uppercase tracking-wider text-slate-300 mb-1">
                    Advance Paid Now (Optional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={addForm.paidAmount}
                    onChange={(e) => setAddForm({ ...addForm, paidAmount: e.target.value })}
                    placeholder="0.00"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-emerald-400 font-mono font-bold text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold uppercase tracking-wider text-slate-300 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={addForm.dateString}
                    onChange={(e) => setAddForm({ ...addForm, dateString: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold uppercase tracking-wider text-slate-300 mb-1">
                    Due Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={addForm.dueDate}
                    onChange={(e) => setAddForm({ ...addForm, dueDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={addForm.notes}
                  onChange={(e) => setAddForm({ ...addForm, notes: e.target.value })}
                  placeholder="Any remarks..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                />
              </div>

              <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold shadow-lg shadow-amber-600/30 flex items-center gap-2 disabled:opacity-50"
                >
                  {addSubmitting && <RefreshCw className="w-4 h-4 animate-spin" />}
                  <span>Save Loan Entry</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: RECORD PAYMENT / PAYMENT HISTORY */}
      {selectedCredit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-3xl p-6 shadow-2xl relative my-8 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-base font-bold text-white">{selectedCredit.customerName}</h3>
                <p className="text-xs text-slate-400">{selectedCredit.description}</p>
              </div>
              <button
                onClick={() => setSelectedCredit(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center font-mono text-xs bg-slate-950 p-3 rounded-2xl border border-slate-800">
              <div>
                <span className="block text-[10px] text-slate-400">Total</span>
                <span className="font-bold text-white">
                  Rs. {Number(selectedCredit.totalAmount).toFixed(2)}
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-400">Paid</span>
                <span className="font-bold text-emerald-400">
                  Rs. {Number(selectedCredit.paidAmount).toFixed(2)}
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-400">Balance</span>
                <span className="font-black text-rose-400">
                  Rs. {Number(selectedCredit.balanceAmount).toFixed(2)}
                </span>
              </div>
            </div>

            {selectedCredit.balanceAmount > 0 && (
              <form onSubmit={handleRecordPayment} className="space-y-3 text-xs">
                {payError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400">
                    {payError}
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold uppercase text-slate-300">
                      Payment Amount (LKR) *
                    </label>
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(selectedCredit.balanceAmount))}
                      className="text-[11px] text-emerald-400 hover:underline font-semibold"
                    >
                      Fill Full Balance
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    max={selectedCredit.balanceAmount}
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-emerald-400 font-mono font-bold text-base focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'Cash', label: 'Cash', icon: Banknote },
                    { id: 'Card', label: 'Card', icon: CreditCard },
                    { id: 'Bank Transfer', label: 'Transfer', icon: Building },
                  ].map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPayMethod(m.id as any)}
                        className={`flex items-center justify-center gap-1 p-2 rounded-xl border font-semibold ${
                          payMethod === m.id
                            ? 'bg-emerald-600/25 border-emerald-500 text-emerald-300'
                            : 'bg-slate-950 border-slate-800 text-slate-400'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">
                      Payment Date
                    </label>
                    <input
                      type="date"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-slate-400 mb-1">
                      Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                      placeholder="Receipt / remark"
                      className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={paySubmitting}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {paySubmitting && <RefreshCw className="w-4 h-4 animate-spin" />}
                  <span>Confirm Payment</span>
                </button>
              </form>
            )}

            {/* Payment History */}
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-sky-400" />
                <span>Payment History ({selectedCredit.payments?.length || 0})</span>
              </p>
              {!selectedCredit.payments || selectedCredit.payments.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-3">No payments recorded yet.</p>
              ) : (
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-800/70 bg-slate-950 rounded-xl border border-slate-800 px-3">
                  {selectedCredit.payments.map((p) => (
                    <div key={p.id} className="py-2 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-white">
                          {p.paymentMethod} {p.note ? `• ${p.note}` : ''}
                        </p>
                        <p className="text-[10px] text-slate-500 font-mono">{p.dateString}</p>
                      </div>
                      <span className="font-mono font-bold text-emerald-400">
                        + Rs. {Number(p.amount).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
