import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import CashBalance from '@/models/CashBalance';
import { getDateCashTotals } from '@/lib/cashBalanceSync';

export async function GET(req: NextRequest) {
  try {
    await connectToDatabase();
    const { searchParams } = new URL(req.url);
    const statusFilter = searchParams.get('status') || 'all';
    const month = searchParams.get('month');

    const docs = await CashBalance.find({ 'expenses.0': { $exists: true } })
      .sort({ dateString: -1 })
      .lean();

    const allExpenses: Array<{
      id: string;
      dateString: string;
      description: string;
      amount: number;
      category: string;
      time: string;
      status: 'Pending' | 'Settled';
      settledDate?: string;
    }> = [];

    for (const doc of docs) {
      if (!Array.isArray(doc.expenses)) continue;
      for (const exp of doc.expenses) {
        const expStatus: 'Pending' | 'Settled' =
          exp.status === 'Pending' ? 'Pending' : 'Settled';
        allExpenses.push({
          id: exp.id,
          dateString: doc.dateString,
          description: exp.description,
          amount: Number(exp.amount) || 0,
          category: exp.category || 'General',
          time: exp.time || '',
          status: expStatus,
          settledDate: exp.settledDate,
        });
      }
    }

    const pendingExpenses = allExpenses.filter((e) => e.status === 'Pending');
    const settledExpenses = allExpenses.filter((e) => e.status === 'Settled');

    const pendingTotal = pendingExpenses.reduce((s, e) => s + e.amount, 0);
    const settledTotal = settledExpenses.reduce((s, e) => s + e.amount, 0);

    let filtered = allExpenses;
    if (statusFilter === 'Pending') {
      filtered = pendingExpenses;
    } else if (statusFilter === 'Settled') {
      filtered = settledExpenses;
    }
    if (month) {
      filtered = filtered.filter((e) => e.dateString.startsWith(month));
    }

    return NextResponse.json({
      success: true,
      expenses: filtered,
      pendingExpenses,
      summary: {
        pendingCount: pendingExpenses.length,
        pendingTotal,
        settledCount: settledExpenses.length,
        settledTotal,
      },
    });
  } catch (error: any) {
    console.error('Fetch petty expenses error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to load petty expenses' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      dateString,
      description,
      amount,
      category = 'Shop Supplies',
      status = 'Pending',
    } = body;

    if (!dateString) {
      return NextResponse.json({ error: 'Date is required' }, { status: 400 });
    }
    if (!description || !String(description).trim()) {
      return NextResponse.json({ error: 'Description is required' }, { status: 400 });
    }
    const amt = Number(amount);
    if (!amt || amt <= 0) {
      return NextResponse.json({ error: 'Amount must be greater than 0' }, { status: 400 });
    }

    const cleanStatus: 'Pending' | 'Settled' =
      status === 'Pending' ? 'Pending' : 'Settled';

    await connectToDatabase();

    const { cashSales, loanCashReceived } = await getDateCashTotals(dateString);
    let record = await CashBalance.findOne({ dateString });

    const newItem = {
      id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      description: String(description).trim(),
      amount: amt,
      category: String(category || 'General'),
      time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      status: cleanStatus,
      settledDate: cleanStatus === 'Settled' ? dateString : undefined,
    };

    if (!record) {
      const settledTotal = cleanStatus === 'Settled' ? amt : 0;
      record = await CashBalance.create({
        dateString,
        openingCash: 0,
        cashSales,
        loanCashReceived,
        expenses: [newItem],
        totalExpenses: settledTotal,
        expectedClosingCash: cashSales + loanCashReceived - settledTotal,
      });
    } else {
      record.expenses.push(newItem);
      const settledTotal = record.expenses
        .filter((e) => e.status !== 'Pending')
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      record.cashSales = cashSales;
      record.loanCashReceived = loanCashReceived;
      record.totalExpenses = settledTotal;
      record.expectedClosingCash =
        (record.openingCash || 0) + cashSales + loanCashReceived - settledTotal;
      if (record.actualClosingCash !== undefined) {
        record.difference = record.actualClosingCash - record.expectedClosingCash;
      }
      await record.save();
    }

    return NextResponse.json(
      {
        success: true,
        message: `Petty expense added (${cleanStatus})`,
        expense: { ...newItem, dateString },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Create petty expense error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to add petty expense' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { dateString, expenseId, status = 'Settled', settledDate } = body;

    if (!dateString || !expenseId) {
      return NextResponse.json(
        { error: 'dateString and expenseId are required' },
        { status: 400 }
      );
    }

    await connectToDatabase();
    const record = await CashBalance.findOne({ dateString });
    if (!record) {
      return NextResponse.json({ error: 'Date record not found' }, { status: 404 });
    }

    const idx = record.expenses.findIndex((e) => e.id === expenseId);
    if (idx === -1) {
      return NextResponse.json({ error: 'Expense item not found' }, { status: 404 });
    }

    const nextStatus: 'Pending' | 'Settled' =
      status === 'Pending' ? 'Pending' : 'Settled';
    record.expenses[idx].status = nextStatus;
    record.expenses[idx].settledDate =
      nextStatus === 'Settled'
        ? settledDate || new Date().toISOString().split('T')[0]
        : undefined;

    const { cashSales, loanCashReceived } = await getDateCashTotals(dateString);
    const settledTotal = record.expenses
      .filter((e) => e.status !== 'Pending')
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    record.cashSales = cashSales;
    record.loanCashReceived = loanCashReceived;
    record.totalExpenses = settledTotal;
    record.expectedClosingCash =
      (record.openingCash || 0) + cashSales + loanCashReceived - settledTotal;
    if (record.actualClosingCash !== undefined) {
      record.difference = record.actualClosingCash - record.expectedClosingCash;
    }
    record.markModified('expenses');
    await record.save();

    return NextResponse.json({
      success: true,
      message:
        nextStatus === 'Settled'
          ? 'Expense marked as Settled and Cash Balance updated'
          : 'Expense marked as Pending',
    });
  } catch (error: any) {
    console.error('Update petty expense error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update expense status' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const dateString = searchParams.get('dateString');
    const expenseId = searchParams.get('expenseId');

    if (!dateString || !expenseId) {
      return NextResponse.json(
        { error: 'dateString and expenseId are required' },
        { status: 400 }
      );
    }

    await connectToDatabase();
    const record = await CashBalance.findOne({ dateString });
    if (!record) {
      return NextResponse.json({ error: 'Date record not found' }, { status: 404 });
    }

    record.expenses = record.expenses.filter((e) => e.id !== expenseId);
    const { cashSales, loanCashReceived } = await getDateCashTotals(dateString);
    const settledTotal = record.expenses
      .filter((e) => e.status !== 'Pending')
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

    record.cashSales = cashSales;
    record.loanCashReceived = loanCashReceived;
    record.totalExpenses = settledTotal;
    record.expectedClosingCash =
      (record.openingCash || 0) + cashSales + loanCashReceived - settledTotal;
    if (record.actualClosingCash !== undefined) {
      record.difference = record.actualClosingCash - record.expectedClosingCash;
    }
    record.markModified('expenses');
    await record.save();

    return NextResponse.json({
      success: true,
      message: 'Petty expense removed',
    });
  } catch (error: any) {
    console.error('Delete petty expense error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete expense' },
      { status: 500 }
    );
  }
}
