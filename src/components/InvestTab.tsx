'use client';

import React from 'react';
import { TrendingUp, Sparkles, Clock } from 'lucide-react';

export default function InvestTab() {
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
            Dedicated workspace for tracking shop investments, capital additions, and returns.
          </p>
        </div>

        <span className="self-start sm:self-auto px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" />
          <span>New Module Added</span>
        </span>
      </div>

      {/* Ready State Card */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-8 sm:p-12 text-center shadow-xl space-y-4">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 border border-emerald-500/30 flex items-center justify-center">
          <Clock className="w-8 h-8 text-emerald-400" />
        </div>
        <h3 className="text-lg sm:text-xl font-extrabold text-white">
          Invest Tab Ready for Configuration
        </h3>
        <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
          This section has been set up for your investment workflow. Tell us what fields, calculations, or reports you would like here (e.g. investor capital, profit shares, repayments, or equipment investments), and we will build it right in.
        </p>
      </div>
    </div>
  );
}
