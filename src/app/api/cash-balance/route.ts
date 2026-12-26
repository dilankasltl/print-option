import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import CashBalance, { IExpense } from '@/models/CashBalance';
import StockOut from '@/models/StockOut';
import CreditRecord from '@/models/CreditRecord';
import {
  getDateCashTotals,
  getPreviousDayExpectedDrawer,
  sumPendingExpenses,
  syncCashBalanceForDate,
} from '@/lib/cashBalanceSync';

export async function GET(req: NextRequest) {
  try {
    await connectToDatabase();

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type'); // 'summary' | undefined
    const today = new Date().toISOString().split('T')[0];

    // 1. WEEK-WISE or MONTH-WISE SUMMARY
    if (type === 'summary') {
      const period = searchParams.get('period') || 'month'; // 'week' | 'month'
      const queryDate = searchParams.get('date') || today;
      const queryMonth = searchParams.get('month') || queryDate.substring(0, 7);

      let startDateStr = '';
      let endDateStr = '';
      const allDaysInRange: string[] = [];

      if (period === 'week') {
        const [y, m, dNum] = queryDate.split('-').map(Number);
        const curr = new Date(Date.UTC(y, m - 1, dNum));
        const day = curr.getUTCDay(); // 0 is Sun, 1 is Mon...
        const diffToMonday = curr.getUTCDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(Date.UTC(y, m - 1, diffToMonday));

        for (let i = 0; i < 7; i++) {
          const d = new Date(
            Date.UTC(
              monday.getUTCFullYear(),
              monday.getUTCMonth(),
              monday.getUTCDate() + i
            )
          );
          const dStr = d.toISOString().split('T')[0];
          allDaysInRange.push(dStr);
        }

        startDateStr = allDaysInRange[0];
        endDateStr = allDaysInRange[6];
      } else {
        const [y, m] = queryMonth.split('-').map(Number);
        const lastDay = new Date(y, m, 0).getDate();
        startDateStr = `${queryMonth}-01`;
        endDateStr = `${queryMonth}-${String(lastDay).padStart(2, '0')}`;
      }

      const [
        balances,
        cashSalesByDay,
        settledPettyByDay,
        loanCashByDay,
        loansIssuedByDay,
        priorExpected,
      ] = await Promise.all([
        CashBalance.find({
          dateString: { $gte: startDateStr, $lte: endDateStr },
        }).lean(),
        StockOut.aggregate([
          {
            $match: {
              dateString: { $gte: startDateStr, $lte: endDateStr },
              paymentMethod: 'Cash',
            },
          },
          {
            $group: {
              _id: '$dateString',
              totalCashSales: { $sum: '$netAmount' },
            },
          },
        ]),
        CashBalance.aggregate([
          { $unwind: '$expenses' },
          { $match: { 'expenses.status': 'Settled' } },
          {
            $addFields: {
              effectiveDate: {
                $cond: [
                  {
                    $and: [
                      { $ne: ['$expenses.settledDate', null] },
                      { $ne: ['$expenses.settledDate', ''] },
                    ],
                  },
                  '$expenses.settledDate',
                  '$dateString',
                ],
              },
            },
          },
          {
            $match: {
              effectiveDate: { $gte: startDateStr, $lte: endDateStr },
            },
          },
          {
            $group: {
              _id: '$effectiveDate',
              totalSettledPetty: { $sum: '$expenses.amount' },
            },
          },
        ]),
        CreditRecord.aggregate([
          { $unwind: '$payments' },
          {
            $match: {
              'payments.dateString': { $gte: startDateStr, $lte: endDateStr },
              'payments.paymentMethod': { $in: ['Cash', 'Card', 'Bank Transfer'] },
            },
          },
          {
            $group: {
              _id: '$payments.dateString',
              totalLoanCash: { $sum: '$payments.amount' },
            },
          },
        ]),
        CreditRecord.aggregate([
          {
            $match: {
              dateString: { $gte: startDateStr, $lte: endDateStr },
            },
          },
          {
            $group: {
              _id: '$dateString',
              totalLoansIssued: { $sum: '$totalAmount' },
            },
          },
        ]),
        getPreviousDayExpectedDrawer(startDateStr),
      ]);

      const balanceMap: Record<string, any> = {};
      balances.forEach((b) => {
        balanceMap[b.dateString] = b;
      });

      const salesMap: Record<string, number> = {};
      cashSalesByDay.forEach((s) => {
        salesMap[s._id] = s.totalCashSales;
      });

      const settledPettyMap: Record<string, number> = {};
      settledPettyByDay.forEach((p) => {
        settledPettyMap[p._id] = p.totalSettledPetty;
      });

      const loanCashMap: Record<string, number> = {};
      loanCashByDay.forEach((l) => {
        loanCashMap[l._id] = l.totalLoanCash;
      });

      const loansIssuedMap: Record<string, number> = {};
      loansIssuedByDay.forEach((l) => {
        loansIssuedMap[l._id] = l.totalLoansIssued;
      });

      let targetDates: string[] = [];
      if (period === 'week') {
        targetDates = allDaysInRange;
      } else {
        const dateSet = new Set<string>();
        balances.forEach((b) => dateSet.add(b.dateString));
        cashSalesByDay.forEach((s) => dateSet.add(s._id));
        settledPettyByDay.forEach((p) => dateSet.add(p._id));
        loanCashByDay.forEach((l) => dateSet.add(l._id));
        targetDates = Array.from(dateSet).sort();
      }

      let totalSales = 0;
      let totalLoanCash = 0;
      let totalExpenses = 0;
      let totalLoansIssued = 0;
      let runningExpected: number | null = priorExpected;

      const dailyBreakdown = targetDates.map((dateStr) => {
        const b = balanceMap[dateStr];
        const posSales = salesMap[dateStr] || 0;
        const settledPetty = settledPettyMap[dateStr] || 0;
        const daySales = posSales + settledPetty;

        const dayLoanCash =
          loanCashMap[dateStr] !== undefined
            ? loanCashMap[dateStr]
            : b
            ? b.loanCashReceived || 0
            : 0;
        const dayExpenses = b
          ? sumPendingExpenses(b.expenses as IExpense[])
          : 0;

        const dayOpening =
          runningExpected !== null && !b?.openingCashManual
            ? runningExpected
            : b
            ? b.openingCash || 0
            : 0;

        const dayLoansIssued = loansIssuedMap[dateStr] || 0;
        const expected = dayOpening + daySales + dayLoanCash - dayExpenses;
        runningExpected = expected;

        totalSales += daySales;
        totalLoanCash += dayLoanCash;
        totalExpenses += dayExpenses;
        totalLoansIssued += dayLoansIssued;

        const dayName = new Date(dateStr + 'T00:00:00').toLocaleDateString(
          'en-US',
          {
            weekday: 'short',
          }
        );

        return {
          dateString: dateStr,
          dayName,
          openingCash: dayOpening,
          cashSales: daySales,
          loanCashReceived: dayLoanCash,
          loansIssued: dayLoansIssued,
          totalExpenses: dayExpenses,
          expectedClosingCash: expected,
          actualClosingCash: b?.actualClosingCash,
          difference:
            b?.actualClosingCash !== undefined
              ? b.actualClosingCash - expected
              : b?.difference,
          expenseCount: b?.expenses?.length || 0,
          hasRecord:
            !!b || daySales > 0 || dayLoanCash > 0 || settledPetty > 0,
        };
      });

      return NextResponse.json({
        success: true,
        summary: {
          period,
          startDate: startDateStr,
          endDate: endDateStr,
          month: queryMonth,
          totalSales,
          totalLoanCash,
          totalCashIn: totalSales + totalLoanCash,
          totalExpenses,
          totalLoansIssued,
          netCashFlow: totalSales + totalLoanCash - totalExpenses,
          recordCount: dailyBreakdown.filter((d) => d.hasRecord).length,
        },
        dailyBreakdown,
      });
    }

    // 2. SINGLE DATE-WISE CASH BALANCE + LOAN BOOK ACTIVITY
    const dateString = searchParams.get('date') || today;

    const [totals, prevExpected, loanRecordsForDate] = await Promise.all([
      getDateCashTotals(dateString),
      getPreviousDayExpectedDrawer(dateString),
      CreditRecord.find({
        $or: [{ dateString }, { 'payments.dateString': dateString }],
      })
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const { cashSales: computedCashSales, posCashSales, settledPettyCash, loanCashReceived: computedLoanCash } = totals;

    const loanCollections: Array<{
      creditId: string;
      customerName: string;
      customerPhone?: string;
      invoiceNo?: string;
      description: string;
      amount: number;
      paymentMethod: string;
      note?: string;
      status: string;
      balanceAmount: number;
    }> = [];

    const loansIssuedToday: Array<{
      creditId: string;
      customerName: string;
      customerPhone?: string;
      invoiceNo?: string;
      description: string;
      totalAmount: number;
      paidAmount: number;
      balanceAmount: number;
      status: string;
    }> = [];

    let totalLoansIssuedAmount = 0;

    for (const cr of loanRecordsForDate) {
      if (cr.dateString === dateString) {
        totalLoansIssuedAmount += cr.totalAmount || 0;
        loansIssuedToday.push({
          creditId: String(cr._id),
          customerName: cr.customerName,
          customerPhone: cr.customerPhone,
          invoiceNo: cr.invoiceNo,
          description: cr.description,
          totalAmount: cr.totalAmount,
          paidAmount: cr.paidAmount,
          balanceAmount: cr.balanceAmount,
          status: cr.status,
        });
      }

      if (Array.isArray(cr.payments)) {
        for (const p of cr.payments) {
          if (p.dateString === dateString && p.amount > 0) {
            loanCollections.push({
              creditId: String(cr._id),
              customerName: cr.customerName,
              customerPhone: cr.customerPhone,
              invoiceNo: cr.invoiceNo,
              description: cr.description,
              amount: p.amount,
              paymentMethod: p.paymentMethod || 'Cash',
              note: p.note,
              status: cr.status,
              balanceAmount: cr.balanceAmount,
            });
          }
        }
      }
    }

    let record = await CashBalance.findOne({ dateString });

    if (!record) {
      const initialOpening = prevExpected !== null ? prevExpected : 0;
      record = await CashBalance.create({
        dateString,
        openingCash: initialOpening,
        openingCashManual: false,
        cashSales: computedCashSales,
        loanCashReceived: computedLoanCash,
        expenses: [],
        totalExpenses: 0,
        expectedClosingCash: initialOpening + computedCashSales + computedLoanCash,
      });
    } else {
      const effectiveOpening =
        prevExpected !== null && !record.openingCashManual
          ? prevExpected
          : record.openingCash || 0;
      const pendingExpenses = sumPendingExpenses(record.expenses);
      const expected =
        effectiveOpening +
        computedCashSales +
        computedLoanCash -
        pendingExpenses;

      if (
        record.openingCash !== effectiveOpening ||
        record.cashSales !== computedCashSales ||
        (record.loanCashReceived || 0) !== computedLoanCash ||
        (record.totalExpenses || 0) !== pendingExpenses ||
        record.expectedClosingCash !== expected
      ) {
        record.openingCash = effectiveOpening;
        record.cashSales = computedCashSales;
        record.loanCashReceived = computedLoanCash;
        record.totalExpenses = pendingExpenses;
        record.expectedClosingCash = expected;
        if (record.actualClosingCash !== undefined) {
          record.difference = record.actualClosingCash - record.expectedClosingCash;
        }
        await record.save();
      }
    }

    return NextResponse.json({
      success: true,
      data: record,
      meta: {
        posCashSales,
        settledPettyCash,
        prevExpectedDrawer: prevExpected,
      },
      loanActivity: {
        collections: loanCollections,
        loansIssued: loansIssuedToday,
        totalLoanCashReceived: computedLoanCash,
        totalLoansIssuedAmount,
      },
    });
  } catch (error: any) {
    console.error('Fetch cash balance error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch cash balance' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      dateString,
      openingCash,
      openingCashManual,
      expenses,
      actualClosingCash,
      notes,
    } = body;

    if (!dateString) {
      return NextResponse.json(
        { error: 'Date string (YYYY-MM-DD) is required' },
        { status: 400 }
      );
    }

    await connectToDatabase();

    const prevRecord = await CashBalance.findOne({ dateString });
    const oldSettledDates = new Set<string>();
    if (prevRecord && Array.isArray(prevRecord.expenses)) {
      for (const e of prevRecord.expenses) {
        if (e.status === 'Settled' && e.settledDate) {
          oldSettledDates.add(e.settledDate);
        }
      }
    }

    const normalizedExpenses = Array.isArray(expenses)
      ? expenses.map((item: any) => ({
          id: String(item.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
          description: String(item.description || '').trim(),
          amount: Number(item.amount) || 0,
          category: String(item.category || 'General'),
          time: String(item.time || ''),
          status: item.status === 'Settled' ? ('Settled' as const) : ('Pending' as const),
          settledDate:
            item.status === 'Settled'
              ? String(item.settledDate || dateString)
              : undefined,
        }))
      : [];

    const prevExpected = await getPreviousDayExpectedDrawer(dateString);

    let isManualOpening =
      openingCashManual !== undefined
        ? Boolean(openingCashManual)
        : Boolean(prevRecord?.openingCashManual);

    if (openingCashManual === false) {
      isManualOpening = false;
    }

    const currentOpening =
      prevExpected !== null && !isManualOpening
        ? prevExpected
        : openingCash !== undefined
        ? Math.max(0, Number(openingCash))
        : 0;

    // Pending expenses count in Petty Cash Expenses
    const totalExpenses = normalizedExpenses
      .filter((item) => item.status !== 'Settled')
      .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

    // Save record first so settled expenses inside normalizedExpenses are included in getDateCashTotals
    const saved = await CashBalance.findOneAndUpdate(
      { dateString },
      {
        dateString,
        openingCash: currentOpening,
        openingCashManual: isManualOpening,
        expenses: normalizedExpenses,
        totalExpenses,
        actualClosingCash:
          actualClosingCash !== undefined &&
          actualClosingCash !== null &&
          actualClosingCash !== ''
            ? Number(actualClosingCash)
            : undefined,
        notes: notes !== undefined ? String(notes).trim() : undefined,
      },
      { upsert: true, new: true, runValidators: true }
    );

    // Recompute totals (including settled petty cash on this date and any affected dates)
    const synced = await syncCashBalanceForDate(dateString, true);

    for (const e of normalizedExpenses) {
      if (e.status === 'Settled' && e.settledDate && e.settledDate !== dateString) {
        await syncCashBalanceForDate(e.settledDate, true);
      }
    }
    for (const oldDate of Array.from(oldSettledDates)) {
      if (oldDate !== dateString) {
        await syncCashBalanceForDate(oldDate, false);
      }
    }

    const totals = await getDateCashTotals(dateString);

    return NextResponse.json({
      success: true,
      message: 'Cash balance saved successfully',
      data: synced || saved,
      meta: {
        posCashSales: totals.posCashSales,
        settledPettyCash: totals.settledPettyCash,
        prevExpectedDrawer: prevExpected,
      },
    });
  } catch (error: any) {
    console.error('Update cash balance error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update cash balance' },
      { status: 500 }
    );
  }
}
