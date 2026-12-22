import CashBalance from '@/models/CashBalance';
import StockOut from '@/models/StockOut';
import CreditRecord from '@/models/CreditRecord';

export async function getDateCashTotals(dateString: string) {
  const [cashSalesAgg, loanCashAgg] = await Promise.all([
    StockOut.aggregate([
      { $match: { dateString, paymentMethod: 'Cash' } },
      { $group: { _id: null, total: { $sum: '$netAmount' } } },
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

  const cashSales = cashSalesAgg.length > 0 ? cashSalesAgg[0].total : 0;
  const loanCashReceived = loanCashAgg.length > 0 ? loanCashAgg[0].total : 0;

  return { cashSales, loanCashReceived };
}

/**
 * Recomputes Cash Sales & Loan Book Cash Collections for a given date
 * and saves the CashBalance record (creating one if createIfMissing is true).
 */
export async function syncCashBalanceForDate(
  dateString: string,
  createIfMissing = false
) {
  const { cashSales, loanCashReceived } = await getDateCashTotals(dateString);
  let record = await CashBalance.findOne({ dateString });

  if (!record) {
    if (!createIfMissing) return null;
    record = await CashBalance.create({
      dateString,
      openingCash: 0,
      cashSales,
      loanCashReceived,
      expenses: [],
      totalExpenses: 0,
      expectedClosingCash: cashSales + loanCashReceived,
    });
    return record;
  }

  const settledExpenses = (record.expenses || [])
    .filter((item) => item.status !== 'Pending')
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const expectedClosingCash =
    (record.openingCash || 0) +
    cashSales +
    loanCashReceived -
    settledExpenses;

  const needsSave =
    record.cashSales !== cashSales ||
    (record.loanCashReceived || 0) !== loanCashReceived ||
    (record.totalExpenses || 0) !== settledExpenses ||
    record.expectedClosingCash !== expectedClosingCash;

  if (needsSave) {
    record.cashSales = cashSales;
    record.loanCashReceived = loanCashReceived;
    record.totalExpenses = settledExpenses;
    record.expectedClosingCash = expectedClosingCash;
    if (record.actualClosingCash !== undefined) {
      record.difference = record.actualClosingCash - expectedClosingCash;
    }
    await record.save();
  }

  return record;
}
