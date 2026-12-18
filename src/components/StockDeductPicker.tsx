'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Search, ChevronDown, X, Package } from 'lucide-react';

interface StockItemOption {
  _id?: string;
  itno: string;
  itemName: string;
  availableQty: number;
  unitPrice?: number;
  isPrintout?: boolean;
}

interface StockDeductPickerProps {
  items: StockItemOption[];
  value: string;
  onChange: (itno: string, item?: StockItemOption) => void;
  requiredQty?: number;
  label?: string;
  placeholder?: string;
  compact?: boolean;
}

export default function StockDeductPicker({
  items,
  value,
  onChange,
  requiredQty = 1,
  label = 'Deduct Stock From Item (ITNO)',
  placeholder = 'Search & select stock ITNO (e.g. 032 - A4 Paper Rim)...',
  compact = false,
}: StockDeductPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  // Only physical stock items (non-printout), sorted in ITNO order
  const stockItems = [...items]
    .filter((it) => !it.isPrintout)
    .sort((a, b) =>
      (a.itno || '').localeCompare(b.itno || '', undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );

  const selectedItem = stockItems.find((it) => it.itno === value);
  const selectedLabel = selectedItem
    ? `${selectedItem.itno} - ${selectedItem.itemName}`
    : '';

  useEffect(() => {
    if (selectedItem) {
      setSearch(`${selectedItem.itno} - ${selectedItem.itemName}`);
    } else if (!value) {
      setSearch('');
    }
  }, [value, selectedItem?.itno, selectedItem?.itemName]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        if (selectedItem) {
          setSearch(`${selectedItem.itno} - ${selectedItem.itemName}`);
        } else {
          setSearch('');
        }
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [selectedItem]);

  const effectiveTerm = search === selectedLabel ? '' : search.trim().toLowerCase();
  const filtered = stockItems.filter((it) => {
    if (!effectiveTerm) return true;
    return (
      it.itno.toLowerCase().includes(effectiveTerm) ||
      it.itemName.toLowerCase().includes(effectiveTerm)
    );
  });

  const insufficient = selectedItem && selectedItem.availableQty < requiredQty;

  return (
    <div ref={containerRef} className="relative w-full">
      {label && (
        <label
          className={`block font-semibold uppercase tracking-wider mb-1 ${
            compact ? 'text-[10px] text-amber-300' : 'text-xs text-amber-300'
          }`}
        >
          {label}
        </label>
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
            if (value && e.target.value !== selectedLabel) {
              onChange('');
            }
          }}
          placeholder={placeholder}
          className={`w-full rounded-xl bg-slate-950 border text-white placeholder-slate-500 focus:ring-2 focus:ring-amber-500 focus:outline-none ${
            compact ? 'pl-8 pr-12 py-1.5 text-[11px]' : 'pl-9 pr-14 py-2 text-xs sm:text-sm'
          } ${insufficient ? 'border-rose-500/70' : 'border-amber-500/40'}`}
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {(value || search) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                onChange('');
                setOpen(true);
              }}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800"
              title="Clear stock deduction item"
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

      {selectedItem && (
        <div className="mt-1 flex items-center justify-between text-[10px] font-mono px-1">
          <span className="text-slate-400">
            Deducting <strong className="text-amber-300">-{requiredQty}</strong> from{' '}
            <strong className="text-cyan-300">{selectedItem.itno}</strong>
          </span>
          <span className={insufficient ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'}>
            {insufficient
              ? `Insufficient! Only ${selectedItem.availableQty} left`
              : `${selectedItem.availableQty} available -> ${Math.max(
                  0,
                  selectedItem.availableQty - requiredQty
                )} left`}
          </span>
        </div>
      )}

      {open && (
        <div className="absolute z-40 left-0 right-0 mt-1 max-h-52 overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl divide-y divide-slate-800/70">
          <button
            type="button"
            onClick={() => {
              onChange('');
              setSearch('');
              setOpen(false);
            }}
            className="w-full text-left px-3 py-2 text-[11px] text-slate-400 hover:bg-slate-800/80 hover:text-slate-200 flex items-center justify-between"
          >
            <span>No stock deduction (Printout Service only)</span>
          </button>

          {filtered.length === 0 ? (
            <div className="p-3 text-center text-xs text-slate-400">
              No stock items match &ldquo;{search}&rdquo;.
            </div>
          ) : (
            filtered.map((it) => {
              const outOfStock = it.availableQty <= 0;
              const isSelected = it.itno === value;
              return (
                <button
                  key={it._id || it.itno}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => {
                    onChange(it.itno, it);
                    setSearch(`${it.itno} - ${it.itemName}`);
                    setOpen(false);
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
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 ${
                      outOfStock
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-emerald-500/15 text-emerald-400'
                    }`}
                  >
                    {it.availableQty} left
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
