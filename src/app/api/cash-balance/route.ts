import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import CashBalance from '@/models/CashBalance';
import StockOut from '@/models/StockOut';
import CreditRecord from '@/models/CreditRecord';
import { getDateCashTotals } from '@/lib/cashBalanceSync';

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
        // Month: YYYY-MM-01 to YYYY-MM-(lastDay)
        const [y, m] = queryMonth.split('-').map(Number);
        const lastDay = new Date(y, m, 0).getDate();
        startDateStr = `${queryMonth}-01`;
        endDateStr = `${queryMonth}-${String(lastDay).padStart(2, '0')}`;
      }

      // Fetch CashBalance records, POS Cash Sales, and Loan Cash Collections in parallel
      const [balances, cashSalesByDay, loanCashByDay, loansIssuedByDay] =
        await Promise.all([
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
        ]);

      const balanceMap: Record<string, any> = {};
      balances.forEach((b) => {
        balanceMap[b.dateString] = b;
      });

      const salesMap: Record<string, number> = {};
      cashSalesByDay.forEach((s) => {
        salesMap[s._id] = s.totalCashSales;
      });

      const loanCashMap: Record<string, number> = {};
      loanCashByDay.forEach((l) => {
        loanCashMap[l._id] = l.totalLoanCash;
      });

      const loansIssuedMap: Record<string, number> = {};
      loansIssuedByDay.forEach((l) => {
        loansIssuedMap[l._id] = l.totalLoansIssued;
      });

      // Determine date list to return
      let targetDates: string[] = [];
      if (period === 'week') {
        targetDates = allDaysInRange;
      } else {
        const dateSet = new Set<string>();
        balances.forEach((b) => dateSet.add(b.dateString));
        cashSalesByDay.forEach((s) => dateSet.add(s._id));
        loanCashByDay.forEach((l) => dateSet.add(l._id));
        targetDates = Array.from(dateSet).sort();
      }

      let totalSales = 0;
      let totalLoanCash = 0;
      let totalExpenses = 0;
      let totalLoansIssued = 0;

      const dailyBreakdown = targetDates.map((dateStr) => {
        const b = balanceMap[dateStr];
        const daySales =
          salesMap[dateStr] !== undefined
            ? salesMap[dateStr]
            : b
            ? b.cashSales || 0
            : 0;
        const dayLoanCash =
          loanCashMap[dateStr] !== undefined
            ? loanCashMap[dateStr]
            : b
            ? b.loanCashReceived || 0
            : 0;
        const dayExpenses = b ? b.totalExpenses || 0 : 0;
        const dayOpening = b ? b.openingCash || 0 : 0;
        const dayLoansIssued = loansIssuedMap[dateStr] || 0;
        const expected = dayOpening + daySales + dayLoanCash - dayExpenses;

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
          difference: b?.actualClosingCash !== undefined ? b.actualClosingCash - expected : b?.difference,
          expenseCount: b?.expenses?.length || 0,
          hasRecord: !!b || daySales > 0 || dayLoanCash > 0,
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

    const [{ cashSales: computedCashSales, loanCashReceived: computedLoanCash }, loanRecordsForDate] =
      await Promise.all([
        getDateCashTotals(dateString),
        CreditRecord.find({
          $or: [{ dateString }, { 'payments.dateString': dateString }],
        })
          .sort({ createdAt: -1 })
          .lean(),
      ]);

    // Extract Loan Book payments collected on this specific date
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
      record = await CashBalance.create({
        dateString,
        openingCash: 0,
        cashSales: computedCashSales,
        loanCashReceived: computedLoanCash,
        expenses: [],
        totalExpenses: 0,
        expectedClosingCash: computedCashSales + computedLoanCash,
      });
    } else {
      const settledExpenses = (record.expenses || [])
        .filter((item) => item.status !== 'Pending')
        .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
      const expected =
        (record.openingCash || 0) +
        computedCashSales +
        computedLoanCash -
        settledExpenses;

      if (
        record.cashSales !== computedCashSales ||
        (record.loanCashReceived || 0) !== computedLoanCash ||
        (record.totalExpenses || 0) !== settledExpenses ||
        record.expectedClosingCash !== expected
      ) {
        record.cashSales = computedCashSales;
        record.loanCashReceived = computedLoanCash;
        record.totalExpenses = settledExpenses;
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

    // Recompute cash sales & loan book cash collections for this date
    const { cashSales, loanCashReceived } = await getDateCashTotals(dateString);

    const normalizedExpenses = Array.isArray(expenses)
      ? expenses.map((item: any) => ({
          id: String(item.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
          description: String(item.description || '').trim(),
          amount: Number(item.amount) || 0,
          category: String(item.category || 'General'),
          time: String(item.time || ''),
          status: item.status === 'Pending' ? 'Pending' : 'Settled',
          settledDate: item.settledDate ? String(item.settledDate) : undefined,
        }))
      : [];

    const totalExpenses = normalizedExpenses
      .filter((item) => item.status !== 'Pending')
      .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

    const currentOpening =
      openingCash !== undefined ? Math.max(0, Number(openingCash)) : 0;
    const expectedClosingCash =
      currentOpening + cashSales + loanCashReceived - totalExpenses;
    const diff =
      actualClosingCash !== undefined &&
      actualClosingCash !== null &&
      actualClosingCash !== ''
        ? Number(actualClosingCash) - expectedClosingCash
        : undefined;

    const record = await CashBalance.findOneAndUpdate(
      { dateString },
      {
        dateString,
        openingCash: currentOpening,
        cashSales,
        loanCashReceived,
        expenses: normalizedExpenses,
        totalExpenses,
        expectedClosingCash,
        actualClosingCash:
          actualClosingCash !== undefined &&
          actualClosingCash !== null &&
          actualClosingCash !== ''
            ? Number(actualClosingCash)
            : undefined,
        difference: diff,
        notes: notes !== undefined ? String(notes).trim() : undefined,
      },
      { upsert: true, new: true, runValidators: true }
    );

    return NextResponse.json({
      success: true,
      message: 'Cash balance saved successfully',
      data: record,
    });
  } catch (error: any) {
    console.error('Update cash balance error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update cash balance' },
      { status: 500 }
    );
  }
}
