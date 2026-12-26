import CashBalance, { IExpense } from '@/models/CashBalance';
import StockOut from '@/models/StockOut';
import CreditRecord from '@/models/CreditRecord';

export function sumPendingExpenses(expenses?: IExpense[]): number {
  if (!Array.isArray(expenses)) return 0;
  return expenses
    .filter((item) => item.status !== 'Settled')
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
}

/**
 * Computes POS Cash Sales + Settled Petty Cash + Loan Collections for a given date.
 * - Pending petty cash items are counted under Petty Cash Expenses (deducted from drawer).
 * - Settled petty cash items are added into Cash Sales on their settledDate (or dateString).
 */
export async function getDateCashTotals(dateString: string) {
  const [cashSalesAgg, settledPettyAgg, loanCashAgg] = await Promise.all([
    StockOut.aggregate([
      { $match: { dateString, paymentMethod: 'Cash' } },
      { $group: { _id: null, total: { $sum: '$netAmount' } } },
    ]),
    CashBalance.aggregate([
      { $unwind: '$expenses' },
      {
        $match: {
          'expenses.status': 'Settled',
          $or: [
            { 'expenses.settledDate': dateString },
            {
              $and: [
                {
                  $or: [
                    { 'expenses.settledDate': { $exists: false } },
                    { 'expenses.settledDate': null },
                    { 'expenses.settledDate': '' },
                  ],
                },
                { dateString },
              ],
            },
          ],
        },
      },
      { $group: { _id: null, total: { $sum: '$expenses.amount' } } },
    ]),
    CreditRecord.aggregate([
      { $unwind: '$payments' },
      {
        $match: {
          'payments.dateString': dateString,
          'payments.paymentMethod': { $in: ['Cash', 'Card', 'Bank Transfer'] },
        },
      },
      { $group: { _id: null, total: { $sum: '$payments.amount' } } },
    ]),
  ]);

  const posCashSales = cashSalesAgg.length > 0 ? cashSalesAgg[0].total : 0;
  const settledPettyCash = settledPettyAgg.length > 0 ? settledPettyAgg[0].total : 0;
  const cashSales = posCashSales + settledPettyCash;
  const loanCashReceived = loanCashAgg.length > 0 ? loanCashAgg[0].total : 0;

  return { cashSales, posCashSales, settledPettyCash, loanCashReceived };
}

/**
 * Computes the running Expected Closing Drawer from all CashBalance records strictly before targetDate.
 * Returns null if there are no prior records.
 */
export async function getPreviousDayExpectedDrawer(targetDate: string): Promise<number | null> {
  const priorDocs = await CashBalance.find({ dateString: { $lt: targetDate } })
    .sort({ dateString: 1 })
    .lean();

  if (!priorDocs || priorDocs.length === 0) return null;

  let prevExpected: number | null = null;
  for (const doc of priorDocs) {
    const opening: number =
      prevExpected !== null && !doc.openingCashManual
        ? prevExpected
        : Number(doc.openingCash) || 0;
    const pendingExp = sumPendingExpenses(doc.expenses as IExpense[]);
    prevExpected =
      opening +
      (Number(doc.cashSales) || 0) +
      (Number(doc.loanCashReceived) || 0) -
      pendingExp;
  }

  return prevExpected;
}

/**
 * Recomputes Cash Sales (POS + Settled Petty Cash), Loan Collections,
 * Pending Petty Cash Expenses, and Auto Opening Cash for a given date.
 */
export async function syncCashBalanceForDate(
  dateString: string,
  createIfMissing = false
) {
  const [{ cashSales, loanCashReceived }, prevExpected] = await Promise.all([
    getDateCashTotals(dateString),
    getPreviousDayExpectedDrawer(dateString),
  ]);

  let record = await CashBalance.findOne({ dateString });

  if (!record) {
    if (!createIfMissing) return null;
    const initialOpening = prevExpected !== null ? prevExpected : 0;
    record = await CashBalance.create({
      dateString,
      openingCash: initialOpening,
      openingCashManual: false,
      cashSales,
      loanCashReceived,
      expenses: [],
      totalExpenses: 0,
      expectedClosingCash: initialOpening + cashSales + loanCashReceived,
    });
    return record;
  }

  const effectiveOpening =
    prevExpected !== null && !record.openingCashManual
      ? prevExpected
      : record.openingCash || 0;

  const pendingExpenses = sumPendingExpenses(record.expenses);

  const expectedClosingCash =
    effectiveOpening + cashSales + loanCashReceived - pendingExpenses;

  const needsSave =
    record.openingCash !== effectiveOpening ||
    record.cashSales !== cashSales ||
    (record.loanCashReceived || 0) !== loanCashReceived ||
    (record.totalExpenses || 0) !== pendingExpenses ||
    record.expectedClosingCash !== expectedClosingCash;

  if (needsSave) {
    record.openingCash = effectiveOpening;
    record.cashSales = cashSales;
    record.loanCashReceived = loanCashReceived;
    record.totalExpenses = pendingExpenses;
    record.expectedClosingCash = expectedClosingCash;
    if (record.actualClosingCash !== undefined) {
      record.difference = record.actualClosingCash - expectedClosingCash;
    }
    await record.save();
  }

  return record;
}
