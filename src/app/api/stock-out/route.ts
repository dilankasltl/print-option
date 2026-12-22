import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import StockOut, { IStockOutItem } from '@/models/StockOut';
import Item from '@/models/Item';
import CreditRecord from '@/models/CreditRecord';
import { syncCashBalanceForDate } from '@/lib/cashBalanceSync';
import { getAdminSession } from '@/lib/auth';

function getInvoicePrefix(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `PO-${y}${m}${d}`;
}

export async function GET(req: NextRequest) {
  try {
    await connectToDatabase();

    const { searchParams } = new URL(req.url);
    const dateString = searchParams.get('date'); // YYYY-MM-DD
    const startDate = searchParams.get('startDate'); // YYYY-MM-DD
    const endDate = searchParams.get('endDate'); // YYYY-MM-DD
    const month = searchParams.get('month'); // YYYY-MM
    const search = searchParams.get('q');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const filter: any = {};

    if (dateString) {
      filter.dateString = dateString;
    } else if (startDate && endDate) {
      filter.dateString = { $gte: startDate, $lte: endDate };
    } else if (month) {
      filter.dateString = { $regex: `^${month}` };
    }

    if (search) {
      filter.$or = [
        { invoiceNo: { $regex: search, $options: 'i' } },
        { customerName: { $regex: search, $options: 'i' } },
        { 'items.itemName': { $regex: search, $options: 'i' } },
        { 'items.itno': { $regex: search, $options: 'i' } },
        { reason: { $regex: search, $options: 'i' } },
      ];
    }

    const records = await StockOut.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    // Calculate totals for the filtered results
    let totalOutQty = 0;
    let totalSalesRevenue = 0;
    let totalCashSales = 0;

    for (const record of records) {
      totalOutQty += record.totalQty || 0;
      totalSalesRevenue += record.netAmount || 0;
      if (record.paymentMethod === 'Cash') {
        totalCashSales += record.netAmount || 0;
      }
    }

    return NextResponse.json({
      success: true,
      count: records.length,
      summary: {
        totalOutQty,
        totalSalesRevenue,
        totalCashSales,
      },
      records,
    });
  } catch (error: any) {
    console.error('Fetch stock-out error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch stock out records' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    const recordedBy = session?.username || 'Cashier';

    const body = await req.json();
    const {
      date, // ISO or YYYY-MM-DD
      items, // array of { itno, qty, unitPrice } OR single item fields { itno, qty }
      customerName = '',
      customerPhone = '',
      paymentMethod = 'Cash',
      discount = 0,
      paidAmount = 0,
      reason = 'Sale',
    } = body;

    // Normalizing items array
    let itemsToProcess: Array<{
      itno: string;
      qty: number;
      unitPrice?: number;
      actualPrice?: number;
      deductFromItno?: string;
      deductItems?: Array<{ itno: string; qty?: number }>;
    }> = [];

    if (Array.isArray(items) && items.length > 0) {
      itemsToProcess = items;
    } else if (body.itno && body.qty) {
      itemsToProcess = [
        {
          itno: body.itno,
          qty: Number(body.qty),
          unitPrice: body.unitPrice,
          deductFromItno: body.deductFromItno,
        },
      ];
    } else {
      return NextResponse.json(
        { error: 'At least one item with ITNO and QTY is required' },
        { status: 400 }
      );
    }

    await connectToDatabase();

    const selectedDate = date ? new Date(date) : new Date();
    const dateString = selectedDate.toISOString().split('T')[0];

    // Verify stock availability and prepare items
    const processedItems: IStockOutItem[] = [];
    const stockDeductionTotals: Record<string, number> = {};
    let calculatedTotalAmount = 0;
    let calculatedTotalQty = 0;

    for (const requestedItem of itemsToProcess) {
      const cleanItno = String(requestedItem.itno).trim().toUpperCase();
      const qty = Math.max(1, Number(requestedItem.qty) || 1);

      const dbItem = await Item.findOne({ itno: cleanItno });
      if (!dbItem) {
        return NextResponse.json(
          { error: `Item with ITNO "${cleanItno}" was not found!` },
          { status: 400 }
        );
      }

      const isPrintout = Boolean(dbItem.isPrintout);
      const rawDeductList: Array<{ itno: string; qty: number }> = [];
      if (isPrintout) {
        if (Array.isArray(requestedItem.deductItems) && requestedItem.deductItems.length > 0) {
          for (const d of requestedItem.deductItems) {
            const dItno = String(d?.itno || '').trim().toUpperCase();
            if (!dItno) continue;
            const dQty = Math.max(1, Number(d?.qty) || 1);
            const existing = rawDeductList.find((x) => x.itno === dItno);
            if (existing) existing.qty += dQty;
            else rawDeductList.push({ itno: dItno, qty: dQty });
          }
        } else if (requestedItem.deductFromItno) {
          const cleanDeductItno = String(requestedItem.deductFromItno).trim().toUpperCase();
          if (cleanDeductItno) rawDeductList.push({ itno: cleanDeductItno, qty });
        }
      }

      const resolvedDeductItems: Array<{ itno: string; itemName: string; qty: number }> = [];

      if (isPrintout) {
        // Printout items have no own stock; deduct from linked stock ITNO(s) if provided
        for (const d of rawDeductList) {
          const deductDbItem = await Item.findOne({ itno: d.itno });
          if (!deductDbItem) {
            return NextResponse.json(
              { error: `Linked stock item "${d.itno}" was not found!` },
              { status: 400 }
            );
          }
          const pendingForTarget = (stockDeductionTotals[d.itno] || 0) + d.qty;
          if (deductDbItem.availableQty < pendingForTarget) {
            return NextResponse.json(
              {
                error: `Insufficient stock for "${deductDbItem.itemName}" (${d.itno})! Available: ${deductDbItem.availableQty}, Requested: ${pendingForTarget}`,
              },
              { status: 400 }
            );
          }
          stockDeductionTotals[d.itno] = pendingForTarget;
          resolvedDeductItems.push({
            itno: deductDbItem.itno,
            itemName: deductDbItem.itemName,
            qty: d.qty,
          });
        }
      } else {
        const pendingForItem = (stockDeductionTotals[cleanItno] || 0) + qty;
        if (dbItem.availableQty < pendingForItem) {
          return NextResponse.json(
            {
              error: `Insufficient stock for "${dbItem.itemName}" (${cleanItno})! Available: ${dbItem.availableQty}, Requested: ${pendingForItem}`,
            },
            { status: 400 }
          );
        }
        stockDeductionTotals[cleanItno] = pendingForItem;
      }

      const unitPrice =
        requestedItem.unitPrice !== undefined && requestedItem.unitPrice !== null
          ? Number(requestedItem.unitPrice)
          : dbItem.unitPrice;
      const actualPrice =
        requestedItem.actualPrice !== undefined && requestedItem.actualPrice !== null
          ? Number(requestedItem.actualPrice)
          : (dbItem.actualPrice || dbItem.unitPrice);
      const total = unitPrice * qty;

      processedItems.push({
        itemId: dbItem._id,
        itno: dbItem.itno,
        itemName: dbItem.itemName,
        qty,
        actualPrice,
        unitPrice,
        total,
        isPrintout,
        deductFromItno:
          isPrintout && resolvedDeductItems.length === 1
            ? resolvedDeductItems[0].itno
            : undefined,
        deductItems: isPrintout ? resolvedDeductItems : [],
      });

      calculatedTotalAmount += total;
      calculatedTotalQty += qty;
    }

    const netAmount = Math.max(0, calculatedTotalAmount - (Number(discount) || 0));
    const isCreditSale = paymentMethod === 'Credit';
    const finalPaid = isCreditSale
      ? Math.min(netAmount, Math.max(0, Number(paidAmount) || 0))
      : Number(paidAmount) || netAmount;
    const changeAmount = isCreditSale ? 0 : Math.max(0, finalPaid - netAmount);

    // Generate unique sequential invoice number
    const prefix = getInvoicePrefix(selectedDate);
    const countToday = await StockOut.countDocuments({
      invoiceNo: { $regex: `^${prefix}` },
    });
    const invoiceNo = `${prefix}-${String(countToday + 1).padStart(4, '0')}`;

    // Atomically decrement stock quantity (using linked deductFromItno for Printout items)
    for (const [targetItno, deductQty] of Object.entries(stockDeductionTotals)) {
      if (deductQty > 0) {
        await Item.updateOne(
          { itno: targetItno },
          { $inc: { availableQty: -deductQty } }
        );
      }
    }

    // Create StockOut record
    const stockOutRecord = await StockOut.create({
      invoiceNo,
      date: selectedDate,
      dateString,
      items: processedItems,
      totalQty: calculatedTotalQty,
      totalAmount: calculatedTotalAmount,
      discount: Number(discount) || 0,
      netAmount,
      paidAmount: finalPaid,
      changeAmount,
      paymentMethod,
      customerName: String(customerName || '').trim(),
      customerPhone: String(customerPhone || '').trim(),
      reason: String(reason || 'Sale').trim(),
      recordedBy,
    });

    // Sync CashBalance for Cash sales OR Credit sales with initial Cash advance
    if (paymentMethod === 'Cash') {
      await syncCashBalanceForDate(dateString, true);
    } else if (isCreditSale) {
      // Auto-record Loan Entry in Loan Book
      const balanceAmount = Math.max(0, netAmount - finalPaid);
      const status =
        balanceAmount <= 0 ? 'Settled' : finalPaid > 0 ? 'Partial' : 'Pending';
      const itemsDescription = processedItems
        .map((it) => {
          if (it.deductItems && it.deductItems.length > 0) {
            const listStr = it.deductItems.map((d) => `${d.itno} x${d.qty}`).join(', ');
            return `${it.itemName} (x${it.qty}, from ${listStr})`;
          }
          return it.deductFromItno
            ? `${it.itemName} (x${it.qty}, from ${it.deductFromItno})`
            : `${it.itemName} (x${it.qty})`;
        })
        .join(', ');

      await CreditRecord.create({
        customerName: String(customerName || '').trim() || 'Walk-in Credit Customer',
        customerPhone: String(customerPhone || '').trim(),
        dateString,
        dueDate: body.dueDate ? String(body.dueDate).trim() : undefined,
        invoiceNo,
        stockOutId: stockOutRecord._id,
        items: processedItems.map((it) => ({
          itno: it.itno,
          itemName: it.itemName,
          qty: it.qty,
          unitPrice: it.unitPrice,
          isPrintout: it.isPrintout,
          deductFromItno: it.deductFromItno,
          deductItems: it.deductItems,
        })),
        stockDeducted: Object.keys(stockDeductionTotals).length > 0,
        description: itemsDescription,
        totalAmount: netAmount,
        paidAmount: finalPaid,
        balanceAmount,
        status,
        payments:
          finalPaid > 0
            ? [
                {
                  id: `init-${Date.now()}`,
                  amount: finalPaid,
                  dateString,
                  paymentMethod: 'Cash',
                  note: 'Initial advance at checkout',
                  recordedBy,
                  paidAt: new Date(),
                },
              ]
            : [],
        notes: String(reason || 'POS Credit Sale').trim(),
        recordedBy,
      });

      if (finalPaid > 0) {
        await syncCashBalanceForDate(dateString, true);
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Stock out recorded and available stock deducted successfully',
      record: stockOutRecord,
    }, { status: 201 });
  } catch (error: any) {
    console.error('Create stock-out error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to record stock out' },
      { status: 500 }
    );
  }
}
