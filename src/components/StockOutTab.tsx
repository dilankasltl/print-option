'use client';

import React, { useState, useEffect, useRef } from 'react';
import StockDeductPicker, { DeductItemSelection } from '@/components/StockDeductPicker';
import {
  ShoppingCart,
  Calendar,
  Plus,
  Trash2,
  Printer,
  CheckCircle2,
  AlertCircle,
  Receipt,
  RefreshCw,
  CreditCard,
  Banknote,
  Building,
  Search,
  ChevronDown,
  X,
  UserCheck,
} from 'lucide-react';

interface ItemType {
  _id: string;
  itno: string;
  itemName: string;
  availableQty: number;
  actualPrice?: number;
  unitPrice: number;
  costPrice?: number;
  reason: string;
  minAlertQty: number;
  isPrintout?: boolean;
}

interface CartItem {
  itno: string;
  itemName: string;
  availableQty: number;
  actualPrice?: number;
  unitPrice: number;
  qty: number;
  total: number;
  isPrintout?: boolean;
  deductFromItno?: string;
  deductItems?: Array<{ itno: string; itemName?: string; qty: number }>;
}

interface StockOutTabProps {
  items: ItemType[];
  preselectedItem?: ItemType | null;
  onRefreshItems: () => void;
  onOpenBill: (sale: any) => void;
}

export default function StockOutTab({
  items,
  preselectedItem,
  onRefreshItems,
  onOpenBill,
}: StockOutTabProps) {
  const getLocalTodayStr = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };
  const todayStr = getLocalTodayStr();
  const currentMonthStr = todayStr.substring(0, 7);

  // Sale Entry Form State
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [selectedItno, setSelectedItno] = useState(preselectedItem?.itno || '');
  const [deductItems, setDeductItems] = useState<DeductItemSelection[]>([]);
  const [outQty, setOutQty] = useState<number>(1);
  const [sellingPrice, setSellingPrice] = useState<number>(0);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Card' | 'Bank Transfer' | 'Credit'>('Cash');
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [discount, setDiscount] = useState<number>(0);
  const [dueDate, setDueDate] = useState('');
  const [reason, setReason] = useState('Sale');

  // Searchable Item Combobox State
  const [itemSearchQuery, setItemSearchQuery] = useState('');
  const [isItemDropdownOpen, setIsItemDropdownOpen] = useState(false);
  const itemDropdownRef = useRef<HTMLDivElement>(null);

  // Existing Credit Customers suggestions
  const [creditCustomers, setCreditCustomers] = useState<Array<{ name: string; phone: string }>>([]);

  // Multi-item Cart for POS Billing
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartMode, setCartMode] = useState(false);

  // Submitting state
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // History state (Default: Month Wise showing current month live)
  const [historyRecords, setHistoryRecords] = useState<any[]>([]);
  const [historySummary, setHistorySummary] = useState<{
    totalOutQty: number;
    totalSalesRevenue: number;
    totalCashSales: number;
  }>({ totalOutQty: 0, totalSalesRevenue: 0, totalCashSales: 0 });
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyFilterMode, setHistoryFilterMode] = useState<'month' | 'date' | 'range'>('month');
  const [historyDateFilter, setHistoryDateFilter] = useState(todayStr);
  const [historyStartDate, setHistoryStartDate] = useState(todayStr);
  const [historyEndDate, setHistoryEndDate] = useState(todayStr);
  const [historyMonthFilter, setHistoryMonthFilter] = useState(currentMonthStr);

  // Sort items strictly A-Z by itemName
  const sortedItems = [...items].sort((a, b) =>
    (a.itemName || '').localeCompare(b.itemName || '', undefined, { sensitivity: 'base' })
  );

  // Find currently selected item object from items list
  const activeItem = sortedItems.find((it) => it.itno === selectedItno);
  const exactSelectedLabel = activeItem ? `${activeItem.itno} - ${activeItem.itemName}` : '';
  const effectiveSearchTerm =
    itemSearchQuery === exactSelectedLabel ? '' : itemSearchQuery.trim().toLowerCase();

  const filteredDropdownItems = sortedItems.filter((it) => {
    if (!effectiveSearchTerm) return true;
    return (
      it.itemName.toLowerCase().includes(effectiveSearchTerm) ||
      it.itno.toLowerCase().includes(effectiveSearchTerm) ||
      (it.reason && it.reason.toLowerCase().includes(effectiveSearchTerm))
    );
  });

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (itemDropdownRef.current && !itemDropdownRef.current.contains(event.target as Node)) {
        setIsItemDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Load existing credit customers for quick autocomplete
  useEffect(() => {
    fetch('/api/credits')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.customers)) {
          setCreditCustomers(data.customers);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (preselectedItem) {
      setSelectedItno(preselectedItem.itno);
      setItemSearchQuery(`${preselectedItem.itno} - ${preselectedItem.itemName}`);
      setSellingPrice(preselectedItem.unitPrice);
      setDeductItems([]);
      setOutQty(1);
    }
  }, [preselectedItem]);

  useEffect(() => {
    if (activeItem) {
      setSellingPrice(activeItem.unitPrice);
    }
  }, [selectedItno, activeItem]);

  // Load history records for Date / Date Range / Month
  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      let url = '/api/stock-out?';
      if (historyFilterMode === 'date') {
        url += `date=${historyDateFilter}`;
      } else if (historyFilterMode === 'range') {
        url += `startDate=${historyStartDate}&endDate=${historyEndDate}`;
      } else {
        url += `month=${historyMonthFilter}`;
      }

      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        setHistoryRecords(data.records || []);
        setHistorySummary(
          data.summary || { totalOutQty: 0, totalSalesRevenue: 0, totalCashSales: 0 }
        );
      }
    } catch (err) {
      console.error(err);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [historyFilterMode, historyDateFilter, historyStartDate, historyEndDate, historyMonthFilter]);

  // Add Item to Cart (for multi-item sales)
  const handleAddToCart = () => {
    if (!activeItem) {
      setErrorMsg('Please select an item first');
      return;
    }
    if (outQty <= 0) {
      setErrorMsg('OUT Qty must be at least 1');
      return;
    }

    if (activeItem.isPrintout) {
      for (const d of deductItems) {
        const target = sortedItems.find((it) => it.itno === d.itno);
        if (target && d.qty > target.availableQty) {
          setErrorMsg(
            `Cannot deduct ${d.qty} from ${target.itno} (${target.itemName}). Only ${target.availableQty} available!`
          );
          return;
        }
      }
    } else if (outQty > activeItem.availableQty) {
      setErrorMsg(`Cannot add ${outQty}. Only ${activeItem.availableQty} available in stock!`);
      return;
    }

    const cleanDeductItems = activeItem.isPrintout
      ? deductItems.map((d) => ({ itno: d.itno, itemName: d.itemName, qty: d.qty }))
      : [];
    const deductSig = JSON.stringify(
      [...cleanDeductItems].sort((a, b) => a.itno.localeCompare(b.itno))
    );
    const existingIndex = cart.findIndex((c) => {
      const cSig = JSON.stringify(
        [...(c.deductItems || [])].sort((a, b) => a.itno.localeCompare(b.itno))
      );
      return c.itno === activeItem.itno && cSig === deductSig;
    });
    if (existingIndex > -1) {
      const currentInCart = cart[existingIndex].qty;
      const newTotal = currentInCart + outQty;
      if (!activeItem.isPrintout && newTotal > activeItem.availableQty) {
        setErrorMsg(`Total in cart would be ${newTotal}, but only ${activeItem.availableQty} available!`);
        return;
      }
      const updated = [...cart];
      updated[existingIndex].qty = newTotal;
      updated[existingIndex].total = newTotal * sellingPrice;
      setCart(updated);
    } else {
      setCart([
        ...cart,
        {
          itno: activeItem.itno,
          itemName: activeItem.itemName,
          availableQty: activeItem.availableQty,
          actualPrice: activeItem.actualPrice || activeItem.unitPrice,
          unitPrice: sellingPrice,
          qty: outQty,
          total: outQty * sellingPrice,
          isPrintout: Boolean(activeItem.isPrintout),
          deductItems: cleanDeductItems.length > 0 ? cleanDeductItems : undefined,
        },
      ]);
    }

    setErrorMsg('');
    setSelectedItno('');
    setDeductItems([]);
    setItemSearchQuery('');
    setOutQty(1);
  };

  const handleRemoveFromCart = (index: number) => {
    setCart(cart.filter((_, i) => i !== index));
  };

  // Submit Sale / Stock OUT
  const handleProcessSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    let itemsToSubmit: Array<{
      itno: string;
      qty: number;
      actualPrice?: number;
      unitPrice: number;
      deductFromItno?: string;
      deductItems?: Array<{ itno: string; qty: number }>;
    }> = [];

    if (cartMode) {
      if (cart.length === 0) {
        setErrorMsg('Please add at least one item to the cart');
        return;
      }
      itemsToSubmit = cart.map((c) => ({
        itno: c.itno,
        qty: c.qty,
        actualPrice: c.actualPrice,
        unitPrice: c.unitPrice,
        deductFromItno: c.deductFromItno,
        deductItems: c.deductItems?.map((d) => ({ itno: d.itno, qty: d.qty })),
      }));
    } else {
      if (!activeItem) {
        setErrorMsg('Please choose an item');
        return;
      }
      if (outQty <= 0) {
        setErrorMsg('OUT Qty must be at least 1');
        return;
      }
      if (activeItem.isPrintout) {
        for (const d of deductItems) {
          const target = sortedItems.find((it) => it.itno === d.itno);
          if (target && d.qty > target.availableQty) {
            setErrorMsg(
              `Only ${target.availableQty} units available in ${target.itno} (${target.itemName})!`
            );
            return;
          }
        }
      } else if (outQty > activeItem.availableQty) {
        setErrorMsg(`Only ${activeItem.availableQty} units available for ${activeItem.itemName}!`);
        return;
      }
      itemsToSubmit = [
        {
          itno: activeItem.itno,
          qty: outQty,
          actualPrice: activeItem.actualPrice || activeItem.unitPrice,
          unitPrice: sellingPrice,
          deductItems:
            activeItem.isPrintout && deductItems.length > 0
              ? deductItems.map((d) => ({ itno: d.itno, qty: d.qty }))
              : undefined,
        },
      ];
    }

    if (paymentMethod === 'Credit' && !customerName.trim()) {
      setErrorMsg('Please enter Customer Name for Loan sales');
      return;
    }

    setSubmitting(true);

    try {
      const res = await fetch('/api/stock-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: selectedDate,
          items: itemsToSubmit,
          customerName,
          customerPhone,
          paymentMethod,
          discount: Number(discount) || 0,
          paidAmount: Number(paidAmount) || 0,
          dueDate: paymentMethod === 'Credit' ? dueDate : undefined,
          reason,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record stock out');

      setSuccessMsg(
        paymentMethod === 'Credit'
          ? `Loan Sale recorded in Loan Book! Invoice ${data.record.invoiceNo} created for ${customerName}.`
          : `Success! Deducted ${data.record.totalQty} items from stock. Invoice ${data.record.invoiceNo} created!`
      );

      // Reset form
      setCart([]);
      setSelectedItno('');
      setDeductItems([]);
      setItemSearchQuery('');
      setOutQty(1);
      setCustomerName('');
      setCustomerPhone('');
      setDiscount(0);
      setPaidAmount(0);
      setDueDate('');

      // Refresh items list and history
      onRefreshItems();
      loadHistory();

      // Open printable bill
      onOpenBill(data.record);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // Cancel / Refund a Transaction
  const handleCancelSale = async (saleId: string, invoiceNo: string) => {
    if (!confirm(`Are you sure you want to cancel invoice ${invoiceNo}? This will restore all items back to stock!`)) {
      return;
    }

    try {
      const res = await fetch(`/api/stock-out/${saleId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to cancel transaction');

      alert(data.message);
      onRefreshItems();
      loadHistory();
    } catch (err: any) {
      alert(err.message);
    }
  };

  // Calculations for Single Mode
  const singleTotal = activeItem ? outQty * sellingPrice : 0;
  const singleNewStock = activeItem?.isPrintout
    ? 0
    : activeItem
    ? Math.max(0, activeItem.availableQty - outQty)
    : 0;

  // Calculations for Cart Mode
  const cartSubtotal = cart.reduce((sum, it) => sum + it.total, 0);
  const cartTotalQty = cart.reduce((sum, it) => sum + it.qty, 0);
  const cartNetTotal = Math.max(0, cartSubtotal - (Number(discount) || 0));

  return (
    <div className="space-y-8">
      {/* Top Banner / Mode Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-3xl border border-slate-800">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2.5">
            <ShoppingCart className="w-6 h-6 text-sky-400" />
            <span>Mark Stock OUT / Cash Register</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Deduct outgoing items from stock, calculate daily totals, and auto-generate receipts.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-950 p-1 rounded-2xl border border-slate-800">
          <button
            type="button"
            onClick={() => setCartMode(false)}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
              !cartMode
                ? 'bg-sky-600 text-white shadow-md shadow-sky-600/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Quick 1-Item OUT
          </button>
          <button
            type="button"
            onClick={() => setCartMode(true)}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 ${
              cartMode
                ? 'bg-sky-600 text-white shadow-md shadow-sky-600/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>Multi-Item Bill ({cart.length})</span>
          </button>
        </div>
      </div>

      {/* Main Form Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column: Selection & Out Entry */}
        <div className="lg:col-span-7 bg-slate-900/80 border border-slate-800 rounded-3xl p-6 sm:p-7 shadow-xl space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <span className="text-xs font-bold uppercase tracking-wider text-sky-400">
              Transaction Details
            </span>
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Calendar className="w-4 h-4 text-sky-400" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono text-xs focus:ring-1 focus:ring-sky-500 focus:outline-none"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Searchable Select Item Combobox */}
          <div ref={itemDropdownRef} className="relative">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Select Item from Stock * <span className="text-slate-500 font-normal">(Type to Search A-Z)</span>
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-sky-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={itemSearchQuery}
                onFocus={() => setIsItemDropdownOpen(true)}
                onChange={(e) => {
                  setItemSearchQuery(e.target.value);
                  setIsItemDropdownOpen(true);
                  if (selectedItno && e.target.value !== exactSelectedLabel) {
                    setSelectedItno('');
                  }
                }}
                placeholder={`Type item name or code... (${sortedItems.length} items A-Z)`}
                className="w-full pl-10 pr-16 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none"
              />
              <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {(itemSearchQuery || selectedItno) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedItno('');
                      setItemSearchQuery('');
                      setIsItemDropdownOpen(true);
                    }}
                    className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                    title="Clear selection"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsItemDropdownOpen((prev) => !prev)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                  title="Toggle list"
                >
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${isItemDropdownOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>
            </div>

            {isItemDropdownOpen && (
              <div className="absolute z-30 left-0 right-0 mt-1.5 max-h-64 overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl shadow-black/80 divide-y divide-slate-800/70">
                {filteredDropdownItems.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400">
                    No matching stock items found for &ldquo;{itemSearchQuery}&rdquo;.
                  </div>
                ) : (
                  filteredDropdownItems.map((it) => {
                    const outOfStock = !it.isPrintout && it.availableQty <= 0;
                    const isSelected = it.itno === selectedItno;
                    return (
                      <button
                        key={it._id}
                        type="button"
                        disabled={outOfStock}
                        onClick={() => {
                          setSelectedItno(it.itno);
                          setDeductItems([]);
                          setItemSearchQuery(`${it.itno} - ${it.itemName}`);
                          setIsItemDropdownOpen(false);
                          setErrorMsg('');
                        }}
                        className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs transition ${
                          outOfStock
                            ? 'opacity-40 cursor-not-allowed bg-slate-950/60'
                            : isSelected
                            ? 'bg-sky-600/25 text-white'
                            : 'hover:bg-slate-800/90 text-slate-200'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                                it.isPrintout
                                  ? 'bg-fuchsia-950 text-fuchsia-300 border-fuchsia-800/60'
                                  : 'bg-sky-950 text-cyan-300 border-sky-800/60'
                              }`}
                            >
                              {it.itno}
                            </span>
                            <span className="font-semibold truncate">{it.itemName}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0 font-mono">
                          {it.isPrintout ? (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-fuchsia-500/20 text-fuchsia-300">
                              PRINTOUT / OTHER
                            </span>
                          ) : (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                outOfStock
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-emerald-500/15 text-emerald-400'
                              }`}
                            >
                              {it.availableQty} left
                            </span>
                          )}
                          <span className="font-bold text-sky-300">
                            Rs. {Number(it.unitPrice).toFixed(2)}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Printout Linked Stock Deduction Selector */}
          {activeItem?.isPrintout && (
            <div className="p-3.5 rounded-2xl bg-fuchsia-950/20 border border-fuchsia-500/35 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-fuchsia-300 flex items-center gap-1.5">
                  <Printer className="w-3.5 h-3.5" />
                  <span>PRINTOUT, PHOTOFRAMES &amp; OTHERS ({activeItem.itno})</span>
                </span>
                <span className="text-[10px] text-slate-400">No own stock</span>
              </div>
              <StockDeductPicker
                items={items}
                selectedItems={deductItems}
                onChangeSelected={setDeductItems}
                defaultQty={outQty}
                label="Deduct Stock From Item(s) (Multi-Select ITNO)"
                placeholder="Search & pick stock items to deduct (e.g. 032, 031)..."
              />
            </div>
          )}

          {/* Live Item Stock Preview Card */}
          {activeItem && (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-slate-950 to-slate-900 border border-sky-500/30 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div>
                <p className="text-[10px] text-slate-400 uppercase">
                  {activeItem.isPrintout ? 'Deducting From' : 'Current Stock'}
                </p>
                <p className="text-lg font-black font-mono text-white mt-0.5">
                  {activeItem.isPrintout
                    ? deductItems.length > 0
                      ? `${deductItems.length} item${deductItems.length > 1 ? 's' : ''}`
                      : 'Service'
                    : activeItem.availableQty}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400 uppercase">Deducting (OUT)</p>
                <p className="text-lg font-black font-mono text-rose-400 mt-0.5">
                  - {outQty || 0}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400 uppercase">New Available</p>
                <p className="text-lg font-black font-mono text-emerald-400 mt-0.5">
                  {activeItem.isPrintout ? 'Multi' : singleNewStock}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400 uppercase">Price</p>
                <div className="flex flex-col items-center mt-0.5">
                  <span className="line-through text-slate-500 font-mono text-[10px]">
                    Rs. {(activeItem.actualPrice || Math.round(activeItem.unitPrice * 1.18)).toFixed(2)}
                  </span>
                  <span className="text-base font-black font-mono text-emerald-400">
                    Rs. {sellingPrice}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* OUT QTY and Unit Price */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                OUT Quantity *
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max={activeItem?.isPrintout ? undefined : activeItem?.availableQty}
                  value={outQty}
                  onChange={(e) => setOutQty(Math.max(1, Number(e.target.value)))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold text-base focus:ring-2 focus:ring-sky-500 focus:outline-none"
                />
                {activeItem && !activeItem.isPrintout && (
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    Max: {activeItem.availableQty}
                  </span>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                Selling Unit Price (LKR)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Cart Add Button if in Cart Mode */}
          {cartMode && (
            <button
              type="button"
              onClick={handleAddToCart}
              className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md"
            >
              <Plus className="w-4 h-4" />
              <span>Add to Bill List</span>
            </button>
          )}

          {/* Cart Items List in Cart Mode */}
          {cartMode && (
            <div className="pt-2">
              <span className="text-xs font-bold text-slate-300 block mb-2">
                Items in Bill ({cart.length})
              </span>
              {cart.length === 0 ? (
                <p className="text-xs text-slate-500 p-4 border border-dashed border-slate-800 rounded-xl text-center">
                  Select an item above and click "Add to Bill List".
                </p>
              ) : (
                <div className="divide-y divide-slate-800 border border-slate-800 rounded-2xl bg-slate-950/60 overflow-hidden">
                  {cart.map((c, i) => (
                    <div key={i} className="p-3 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-bold text-white">{c.itemName}</p>
                        <p className="text-slate-400 font-mono">
                          {c.itno} &bull; {c.qty} &times; Rs. {c.unitPrice}
                          {Array.isArray(c.deductItems) && c.deductItems.length > 0 ? (
                            <span className="ml-2 px-1.5 py-0.2 rounded bg-fuchsia-500/20 text-fuchsia-300 text-[10px]">
                              Deducts: {c.deductItems.map((d) => `${d.itno} x${d.qty}`).join(', ')}
                            </span>
                          ) : c.deductFromItno ? (
                            <span className="ml-2 px-1.5 py-0.2 rounded bg-fuchsia-500/20 text-fuchsia-300 text-[10px]">
                              Deducts from: {c.deductFromItno}
                            </span>
                          ) : null}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-bold text-sky-400">
                          Rs. {c.total.toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveFromCart(i)}
                          className="p-1 rounded text-rose-400 hover:bg-rose-500/20"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Customer & Reason Info */}
          <div className="space-y-3 pt-2">
            {paymentMethod === 'Credit' && creditCustomers.length > 0 && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25">
                <p className="text-[11px] font-semibold text-amber-300 mb-1.5 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Quick-Pick Existing Loan Customer:</span>
                </p>
                <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                  {creditCustomers.slice(0, 12).map((c, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        setCustomerName(c.name);
                        if (c.phone) setCustomerPhone(c.phone);
                      }}
                      className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-amber-600/20 border border-slate-700 hover:border-amber-500/40 text-[11px] text-slate-200 transition"
                    >
                      {c.name} {c.phone ? `(${c.phone})` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Customer Name {paymentMethod === 'Credit' && <span className="text-amber-400">*</span>}
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={paymentMethod === 'Credit' ? 'Required for Loan' : 'Walk-in Customer'}
                  className={`w-full px-3 py-2 rounded-xl bg-slate-950 border text-white text-xs focus:ring-1 focus:ring-sky-500 focus:outline-none ${
                    paymentMethod === 'Credit' && !customerName.trim()
                      ? 'border-amber-500/60'
                      : 'border-slate-700'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Customer Phone
                </label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="07X XXXXXXX"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:ring-1 focus:ring-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Reason / Note
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Sale / Damage / Sample"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:ring-1 focus:ring-sky-500 focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Checkout Summary & Complete Sale */}
        <div className="lg:col-span-5 bg-slate-900/80 border border-slate-800 rounded-3xl p-6 sm:p-7 shadow-xl flex flex-col justify-between space-y-6">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-sky-400 block pb-3 border-b border-slate-800">
              Payment & Bill Summary
            </span>

            {/* Payment Method Selector */}
            <div className="mt-4">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
                Payment Method
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'Cash', label: 'Cash', icon: Banknote },
                  { id: 'Card', label: 'Card / POS', icon: CreditCard },
                  { id: 'Bank Transfer', label: 'Bank Transfer', icon: Building },
                  { id: 'Credit', label: 'Loan', icon: Receipt },
                ].map((m) => {
                  const Icon = m.icon;
                  const isSelected = paymentMethod === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id as any)}
                      className={`flex items-center gap-2 p-2.5 rounded-xl text-xs font-semibold border transition-all ${
                        isSelected
                          ? 'bg-sky-600/20 border-sky-500 text-sky-300 shadow-sm'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 text-sky-400" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Financial Breakdown */}
            <div className="mt-6 p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5 text-xs font-mono">
              <div className="flex justify-between text-slate-400">
                <span>Subtotal ({cartMode ? cartTotalQty : outQty} items):</span>
                <span>Rs. {(cartMode ? cartSubtotal : singleTotal).toFixed(2)}</span>
              </div>

              <div className="flex items-center justify-between text-slate-400">
                <span>Discount (LKR):</span>
                <input
                  type="number"
                  min="0"
                  value={discount}
                  onChange={(e) => setDiscount(Number(e.target.value))}
                  className="w-24 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-right text-emerald-400 font-bold focus:outline-none"
                />
              </div>

              <div className="pt-2 border-t border-slate-800 flex justify-between items-center text-sm font-sans">
                <span className="font-bold text-white">Net Bill Amount:</span>
                <span className="font-mono font-black text-xl text-sky-400">
                  Rs. {(cartMode ? cartNetTotal : Math.max(0, singleTotal - discount)).toFixed(2)}
                </span>
              </div>

              {/* Cash tendered input OR Credit advance / due date */}
              {paymentMethod === 'Cash' && (
                <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-slate-300">
                  <span>Cash Tendered:</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="Enter cash given"
                    value={paidAmount || ''}
                    onChange={(e) => setPaidAmount(Number(e.target.value))}
                    className="w-28 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-right text-white font-mono font-bold focus:outline-none"
                  />
                </div>
              )}

              {paymentMethod === 'Cash' && paidAmount > 0 && (
                <div className="flex justify-between text-slate-300 font-bold">
                  <span>Change to Return:</span>
                  <span className="text-emerald-400">
                    Rs. {Math.max(0, paidAmount - (cartMode ? cartNetTotal : singleTotal - discount)).toFixed(2)}
                  </span>
                </div>
              )}

              {paymentMethod === 'Credit' && (
                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Advance Paid (Opt):</span>
                    <input
                      type="number"
                      min="0"
                      placeholder="0"
                      value={paidAmount || ''}
                      onChange={(e) => setPaidAmount(Number(e.target.value))}
                      className="w-28 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-right text-emerald-400 font-mono font-bold focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Due Date (Opt):</span>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-32 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-right text-white font-mono text-[11px] focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-between items-center pt-1 text-amber-400 font-bold">
                    <span>Loan Balance:</span>
                    <span>
                      Rs.{' '}
                      {Math.max(
                        0,
                        (cartMode ? cartNetTotal : Math.max(0, singleTotal - discount)) -
                          (Number(paidAmount) || 0)
                      ).toFixed(2)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="button"
            onClick={handleProcessSale}
            disabled={
              submitting ||
              (cartMode ? cart.length === 0 : !activeItem || outQty <= 0)
            }
            className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-sky-600 via-cyan-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-extrabold text-sm shadow-xl shadow-sky-600/30 flex items-center justify-center gap-2 transition-all hover:scale-[1.02] disabled:opacity-50"
          >
            {submitting ? (
              <RefreshCw className="w-5 h-5 animate-spin" />
            ) : (
              <>
                <Printer className="w-5 h-5" />
                <span>Confirm OUT & Generate Bill</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Stock OUT History Section */}
      <div className="bg-slate-900/60 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Receipt className="w-5 h-5 text-sky-400" />
              <span>Stock OUT / Sales Log</span>
            </h3>
            <p className="text-xs text-slate-400">
              Live current month sales by default &mdash; filter by Month Wise, Date Wise, or Date Range Wise.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            {/* Mode Switcher: Month Wise / Date Wise / Date Range Wise */}
            <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setHistoryFilterMode('month')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  historyFilterMode === 'month'
                    ? 'bg-sky-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Month Wise
              </button>
              <button
                type="button"
                onClick={() => setHistoryFilterMode('date')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  historyFilterMode === 'date'
                    ? 'bg-sky-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Date Wise
              </button>
              <button
                type="button"
                onClick={() => setHistoryFilterMode('range')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  historyFilterMode === 'range'
                    ? 'bg-sky-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Date Range
              </button>
            </div>

            {/* Dynamic Date / Range / Month Picker */}
            <div className="flex flex-wrap items-center gap-2">
              {historyFilterMode === 'month' && (
                <input
                  type="month"
                  value={historyMonthFilter}
                  onChange={(e) => setHistoryMonthFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-mono text-xs focus:ring-1 focus:ring-sky-500 focus:outline-none"
                />
              )}

              {historyFilterMode === 'date' && (
                <input
                  type="date"
                  value={historyDateFilter}
                  onChange={(e) => setHistoryDateFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-mono text-xs focus:ring-1 focus:ring-sky-500 focus:outline-none"
                />
              )}

              {historyFilterMode === 'range' && (
                <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 px-2.5 py-1 rounded-xl border border-slate-700 text-xs">
                  <span className="text-slate-400 text-[11px]">From:</span>
                  <input
                    type="date"
                    value={historyStartDate}
                    onChange={(e) => setHistoryStartDate(e.target.value)}
                    className="bg-transparent text-white font-mono text-xs focus:outline-none"
                  />
                  <span className="text-slate-400 text-[11px] ml-1">To:</span>
                  <input
                    type="date"
                    value={historyEndDate}
                    onChange={(e) => setHistoryEndDate(e.target.value)}
                    className="bg-transparent text-white font-mono text-xs focus:outline-none"
                  />
                </div>
              )}

              <button
                type="button"
                onClick={loadHistory}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition"
                title="Refresh Sales Log"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        {/* Live Period Summary Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-slate-950/70 border border-slate-800/80 rounded-2xl px-4 py-3 flex items-center justify-between">
            <span className="text-xs text-slate-400 font-semibold">Transactions</span>
            <span className="font-mono font-black text-base text-sky-400">
              {historyRecords.length}
            </span>
          </div>
          <div className="bg-slate-950/70 border border-slate-800/80 rounded-2xl px-4 py-3 flex items-center justify-between">
            <span className="text-xs text-slate-400 font-semibold">Total OUT Qty</span>
            <span className="font-mono font-black text-base text-rose-400">
              {historySummary.totalOutQty || 0}
            </span>
          </div>
          <div className="bg-slate-950/70 border border-slate-800/80 rounded-2xl px-4 py-3 flex items-center justify-between">
            <span className="text-xs text-slate-400 font-semibold">Total Sales</span>
            <span className="font-mono font-black text-base text-emerald-400">
              Rs. {Number(historySummary.totalSalesRevenue || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>

        {/* History Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 text-slate-400 uppercase font-mono tracking-wider border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">Invoice #</th>
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Items Sold</th>
                <th className="py-3 px-4 text-center">Total Qty</th>
                <th className="py-3 px-4 text-right">Net Amount</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {historyLoading ? (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-sky-400" />
                    <span>Loading sales records...</span>
                  </td>
                </tr>
              ) : historyRecords.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-slate-400">
                    {historyFilterMode === 'month'
                      ? `No stock out records in ${historyMonthFilter}.`
                      : historyFilterMode === 'range'
                      ? `No stock out records between ${historyStartDate} and ${historyEndDate}.`
                      : `No stock out records on ${historyDateFilter}.`}
                  </td>
                </tr>
              ) : (
                historyRecords.map((rec) => (
                  <tr key={rec._id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3 px-4 font-mono font-bold text-sky-400 whitespace-nowrap">
                      {rec.invoiceNo}
                    </td>
                    <td className="py-3 px-4 text-slate-400 font-mono whitespace-nowrap">
                      <span className="text-slate-300">{rec.dateString}</span>{' '}
                      <span className="text-[11px] text-slate-500">
                        {new Date(rec.createdAt).toLocaleTimeString('en-US', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium text-white max-w-xs">
                      {rec.items
                        ?.map((it: any) => {
                          if (Array.isArray(it.deductItems) && it.deductItems.length > 0) {
                            const dStr = it.deductItems
                              .map((d: any) => `${d.itno} x${d.qty}`)
                              .join(', ');
                            return `${it.itemName} (${it.qty}, from ${dStr})`;
                          }
                          return it.deductFromItno
                            ? `${it.itemName} (${it.qty}, from ${it.deductFromItno})`
                            : `${it.itemName} (${it.qty})`;
                        })
                        .join(', ')}
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-bold text-rose-400">
                      -{rec.totalQty}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-400">
                      Rs. {Number(rec.netAmount).toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-slate-300">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] border ${
                          rec.paymentMethod === 'Credit'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30 font-semibold'
                            : 'bg-slate-800 border-slate-700'
                        }`}
                      >
                        {rec.paymentMethod === 'Credit' ? 'Loan' : rec.paymentMethod}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => onOpenBill(rec)}
                          className="px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/40 text-sky-300 border border-sky-500/30 flex items-center gap-1"
                          title="Print Receipt"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Bill</span>
                        </button>
                        <button
                          onClick={() => handleCancelSale(rec._id, rec.invoiceNo)}
                          className="p-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400"
                          title="Refund & Restore Stock"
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
