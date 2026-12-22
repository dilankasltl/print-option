'use client';

import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, X, Package, Plus, Trash2 } from 'lucide-react';

export interface StockItemOption {
  _id?: string;
  itno: string;
  itemName: string;
  availableQty: number;
  unitPrice?: number;
  isPrintout?: boolean;
}

export interface DeductItemSelection {
  itno: string;
  itemName: string;
  availableQty: number;
  qty: number;
}

interface StockDeductPickerProps {
  items: StockItemOption[];
  // Multi-select props
  selectedItems?: DeductItemSelection[];
  onChangeSelected?: (entries: DeductItemSelection[]) => void;
  defaultQty?: number;
  // Legacy single-select fallback props
  value?: string;
  onChange?: (itno: string, item?: StockItemOption) => void;
  requiredQty?: number;
  label?: string;
  placeholder?: string;
  compact?: boolean;
}

export default function StockDeductPicker({
  items,
  selectedItems,
  onChangeSelected,
  defaultQty = 1,
  value = '',
  onChange,
  requiredQty = 1,
  label = 'Deduct Stock From Item(s)',
  placeholder = 'Search & pick stock ITNO(s) (e.g. 032, 031)...',
  compact = false,
}: StockDeductPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const isMulti = typeof onChangeSelected === 'function';
  const multiList: DeductItemSelection[] = isMulti ? selectedItems || [] : [];

  // Only physical stock items (non-printout), sorted in ITNO order
  const stockItems = [...items]
    .filter((it) => !it.isPrintout)
    .sort((a, b) =>
      (a.itno || '').localeCompare(b.itno || '', undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );

  const singleSelectedItem = !isMulti ? stockItems.find((it) => it.itno === value) : undefined;
  const singleSelectedLabel = singleSelectedItem
    ? `${singleSelectedItem.itno} - ${singleSelectedItem.itemName}`
    : '';

  useEffect(() => {
    if (!isMulti) {
      if (singleSelectedItem) {
        setSearch(`${singleSelectedItem.itno} - ${singleSelectedItem.itemName}`);
      } else if (!value) {
        setSearch('');
      }
    }
  }, [isMulti, value, singleSelectedItem?.itno, singleSelectedItem?.itemName]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        if (!isMulti) {
          if (singleSelectedItem) {
            setSearch(`${singleSelectedItem.itno} - ${singleSelectedItem.itemName}`);
          } else {
            setSearch('');
          }
        }
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isMulti, singleSelectedItem]);

  const effectiveTerm =
    !isMulti && search === singleSelectedLabel ? '' : search.trim().toLowerCase();

  const filtered = stockItems.filter((it) => {
    if (!effectiveTerm) return true;
    return (
      it.itno.toLowerCase().includes(effectiveTerm) ||
      it.itemName.toLowerCase().includes(effectiveTerm)
    );
  });

  const handleToggleOrAddMulti = (it: StockItemOption) => {
    if (!onChangeSelected) return;
    const existsIdx = multiList.findIndex((m) => m.itno === it.itno);
    if (existsIdx > -1) {
      const updated = multiList.map((m, i) =>
        i === existsIdx ? { ...m, qty: m.qty + 1 } : m
      );
      onChangeSelected(updated);
    } else {
      const initialQty =
        multiList.length === 0
          ? Math.max(1, Math.min(defaultQty || 1, it.availableQty || 1))
          : 1;
      onChangeSelected([
        ...multiList,
        {
          itno: it.itno,
          itemName: it.itemName,
          availableQty: it.availableQty,
          qty: initialQty,
        },
      ]);
    }
    setSearch('');
  };

  const handleUpdateMultiQty = (itno: string, qty: number) => {
    if (!onChangeSelected) return;
    onChangeSelected(
      multiList.map((m) =>
        m.itno === itno ? { ...m, qty: Math.max(1, qty || 1) } : m
      )
    );
  };

  const handleRemoveMulti = (itno: string) => {
    if (!onChangeSelected) return;
    onChangeSelected(multiList.filter((m) => m.itno !== itno));
  };

  const singleInsufficient =
    singleSelectedItem && singleSelectedItem.availableQty < requiredQty;

  return (
    <div ref={containerRef} className="relative w-full space-y-2">
      <div>
        {label && (
          <div className="flex items-center justify-between mb-1">
            <label
              className={`block font-semibold uppercase tracking-wider ${
                compact ? 'text-[10px] text-amber-300' : 'text-xs text-amber-300'
              }`}
            >
              {label}
            </label>
            {isMulti && multiList.length > 0 && (
              <button
                type="button"
                onClick={() => onChangeSelected && onChangeSelected([])}
                className="text-[10px] text-rose-400 hover:underline font-semibold"
              >
                Clear ({multiList.length})
              </button>
            )}
          </div>
        )}

        <div className="relative">
          <Package
            className={`${
              compact ? 'w-3.5 h-3.5 left-2.5' : 'w-4 h-4 left-3'
            } text-amber-400 absolute top-1/2 -translate-y-1/2 pointer-events-none`}
          />
          <input
            type="text"
            value={search}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setSearch(e.target.value);
              setOpen(true);
              if (!isMulti && value && e.target.value !== singleSelectedLabel) {
                onChange?.('');
              }
            }}
            placeholder={
              isMulti && multiList.length > 0
                ? 'Search & add another stock ITNO...'
                : placeholder
            }
            className={`w-full rounded-xl bg-slate-950 border text-white placeholder-slate-500 focus:ring-2 focus:ring-amber-500 focus:outline-none ${
              compact ? 'pl-8 pr-12 py-1.5 text-[11px]' : 'pl-9 pr-14 py-2 text-xs sm:text-sm'
            } ${singleInsufficient ? 'border-rose-500/70' : 'border-amber-500/40'}`}
          />
          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
            {((!isMulti && (value || search)) || (isMulti && search)) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  if (!isMulti) onChange?.('');
                  setOpen(true);
                }}
                className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen((prev) => !prev)}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800"
              title="Toggle stock list"
            >
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
              />
            </button>
          </div>
        </div>

        {/* Single-select status */}
        {!isMulti && singleSelectedItem && (
          <div className="mt-1 flex items-center justify-between text-[10px] font-mono px-1">
            <span className="text-slate-400">
              Deducting <strong className="text-amber-300">-{requiredQty}</strong> from{' '}
              <strong className="text-cyan-300">{singleSelectedItem.itno}</strong>
            </span>
            <span
              className={
                singleInsufficient ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'
              }
            >
              {singleInsufficient
                ? `Insufficient! Only ${singleSelectedItem.availableQty} left`
                : `${singleSelectedItem.availableQty} available -> ${Math.max(
                    0,
                    singleSelectedItem.availableQty - requiredQty
                  )} left`}
            </span>
          </div>
        )}

        {/* Dropdown */}
        {open && (
          <div className="absolute z-40 left-0 right-0 mt-1 max-h-52 overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl divide-y divide-slate-800/70">
            {!isMulti && (
              <button
                type="button"
                onClick={() => {
                  onChange?.('');
                  setSearch('');
                  setOpen(false);
                }}
                className="w-full text-left px-3 py-2 text-[11px] text-slate-400 hover:bg-slate-800/80 hover:text-slate-200 flex items-center justify-between"
              >
                <span>No stock deduction (Service only)</span>
              </button>
            )}

            {filtered.length === 0 ? (
              <div className="p-3 text-center text-xs text-slate-400">
                No stock items match &ldquo;{search}&rdquo;.
              </div>
            ) : (
              filtered.map((it) => {
                const outOfStock = it.availableQty <= 0;
                const existingEntry = isMulti
                  ? multiList.find((m) => m.itno === it.itno)
                  : undefined;
                const isSelected = isMulti ? Boolean(existingEntry) : it.itno === value;

                return (
                  <button
                    key={it._id || it.itno}
                    type="button"
                    disabled={outOfStock}
                    onClick={() => {
                      if (isMulti) {
                        handleToggleOrAddMulti(it);
                      } else {
                        onChange?.(it.itno, it);
                        setSearch(`${it.itno} - ${it.itemName}`);
                        setOpen(false);
                      }
                    }}
                    className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs transition ${
                      outOfStock
                        ? 'opacity-40 cursor-not-allowed bg-slate-950/50'
                        : isSelected
                        ? 'bg-amber-500/20 text-white'
                        : 'hover:bg-slate-800 text-slate-200'
                    }`}
                  >
                    <div className="min-w-0 flex-1 flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-950 text-cyan-300 border border-sky-800/60 shrink-0">
                        {it.itno}
                      </span>
                      <span className="font-semibold truncate">{it.itemName}</span>
                      {existingEntry && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/30 text-amber-200 font-mono font-bold">
                          Added x{existingEntry.qty}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                          outOfStock
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-emerald-500/15 text-emerald-400'
                        }`}
                      >
                        {it.availableQty} left
                      </span>
                      {isMulti && !outOfStock && (
                        <span className="p-0.5 rounded bg-amber-500/20 text-amber-300">
                          <Plus className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Multi-selected Stock Items List with Individual Deduction Qty */}
      {isMulti && multiList.length > 0 && (
        <div className="space-y-1.5 pt-0.5">
          {multiList.map((entry) => {
            const liveItem = stockItems.find((s) => s.itno === entry.itno);
            const avail = liveItem ? liveItem.availableQty : entry.availableQty;
            const insufficient = entry.qty > avail;

            return (
              <div
                key={entry.itno}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] ${
                  insufficient
                    ? 'bg-rose-950/40 border-rose-500/50'
                    : 'bg-slate-950/80 border-amber-500/30'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded bg-sky-950 text-cyan-300 border border-sky-800/60 shrink-0">
                      {entry.itno}
                    </span>
                    <span className="font-semibold text-white truncate">{entry.itemName}</span>
                  </div>
                  <p
                    className={`text-[10px] font-mono mt-0.5 ${
                      insufficient ? 'text-rose-400 font-bold' : 'text-emerald-400'
                    }`}
                  >
                    {insufficient
                      ? `Insufficient! Only ${avail} left`
                      : `${avail} avail -> ${Math.max(0, avail - entry.qty)} left`}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] text-slate-400 font-semibold">Deduct:</span>
                  <input
                    type="number"
                    min="1"
                    value={entry.qty}
                    onChange={(e) => handleUpdateMultiQty(entry.itno, Number(e.target.value))}
                    className="w-14 px-1.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-center text-white font-mono font-bold text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveMulti(entry.itno)}
                    className="p-1 rounded-lg text-rose-400 hover:bg-rose-500/20 transition"
                    title="Remove deducted item"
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
  );
}
