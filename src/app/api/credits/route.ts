import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import CreditRecord from '@/models/CreditRecord';
import Item from '@/models/Item';
import StockOut, { IStockOutItem } from '@/models/StockOut';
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
    const status = searchParams.get('status') || '';
    const q = searchParams.get('q') || '';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const filter: any = {};

    if (status && status !== 'All') {
      if (status === 'Unsettled') {
        filter.status = { $in: ['Pending', 'Partial'] };
      } else {
        filter.status = status;
      }
    }

    if (q.trim()) {
      filter.$or = [
        { customerName: { $regex: q.trim(), $options: 'i' } },
        { customerPhone: { $regex: q.trim(), $options: 'i' } },
        { invoiceNo: { $regex: q.trim(), $options: 'i' } },
        { description: { $regex: q.trim(), $options: 'i' } },
      ];
    }

    const records = await CreditRecord.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    // Calculate global summary across all credit records (unfiltered)
    const allRecords = await CreditRecord.find({}).lean();
    let totalCreditAmount = 0;
    let totalPaidAmount = 0;
    let totalOutstandingBalance = 0;
    let pendingCount = 0;
    let settledCount = 0;
    const customerMap = new Map<string, { name: string; phone: string }>();

    for (const r of allRecords) {
      totalCreditAmount += r.totalAmount || 0;
      totalPaidAmount += r.paidAmount || 0;
      totalOutstandingBalance += r.balanceAmount || 0;
      if (r.status === 'Settled') {
        settledCount++;
      } else {
        pendingCount++;
      }
      const key = `${(r.customerName || '').trim().toLowerCase()}|${(r.customerPhone || '').trim()}`;
      if (r.customerName && !customerMap.has(key)) {
        customerMap.set(key, {
          name: r.customerName.trim(),
          phone: (r.customerPhone || '').trim(),
        });
      }
    }

    return NextResponse.json({
      success: true,
      count: records.length,
      summary: {
        totalCreditAmount,
        totalPaidAmount,
        totalOutstandingBalance,
        pendingCount,
        settledCount,
        totalRecords: allRecords.length,
      },
      customers: Array.from(customerMap.values()).sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      ),
      records,
    });
  } catch (error: any) {
    console.error('Fetch credits error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch credit records' },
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
      customerName,
      customerPhone = '',
      description,
      totalAmount,
      paidAmount = 0,
      dateString,
      dueDate,
      invoiceNo,
      notes = '',
      selectedItems = [],
      deductStock = true,
    } = body;

    if (!customerName || !String(customerName).trim()) {
      return NextResponse.json({ error: 'Customer name is required' }, { status: 400 });
    }

    if (!description || !String(description).trim()) {
      return NextResponse.json({ error: 'Description / Items note is required' }, { status: 400 });
    }

    const total = Number(totalAmount);
    if (!total || total <= 0) {
      return NextResponse.json({ error: 'Valid loan amount (> 0) is required' }, { status: 400 });
    }

    const paid = Math.min(total, Math.max(0, Number(paidAmount) || 0));
    const balance = Math.max(0, total - paid);
    const status = balance <= 0 ? 'Settled' : paid > 0 ? 'Partial' : 'Pending';
    const finalDateString = dateString || new Date().toISOString().split('T')[0];

    await connectToDatabase();

    let finalInvoiceNo = invoiceNo ? String(invoiceNo).trim() : undefined;
    let createdStockOutId: any = undefined;
    let stockWasDeducted = false;
    const creditItems: Array<{
      itno: string;
      itemName: string;
      qty: number;
      unitPrice: number;
      isPrintout?: boolean;
      deductFromItno?: string;
      deductItems?: Array<{ itno: string; itemName?: string; qty: number }>;
    }> = [];
    const stockDeductionTotals: Record<string, number> = {};

    // Automatically deduct stock when stock items are selected on Loan entry
    if (deductStock !== false && Array.isArray(selectedItems) && selectedItems.length > 0) {
      const processedStockOutItems: IStockOutItem[] = [];
      let calcTotalQty = 0;
      let calcSubtotal = 0;

      for (const reqItem of selectedItems) {
        const cleanItno = String(reqItem.itno || '').trim().toUpperCase();
        const qty = Math.max(1, Number(reqItem.qty) || 1);
        const dbItem = await Item.findOne({ itno: cleanItno });
        if (!dbItem) {
          return NextResponse.json(
            { error: `Item "${cleanItno}" not found in stock` },
            { status: 400 }
          );
        }

        const isPrintout = Boolean(dbItem.isPrintout);
        const rawDeductList: Array<{ itno: string; qty: number }> = [];
        if (isPrintout) {
          if (Array.isArray(reqItem.deductItems) && reqItem.deductItems.length > 0) {
            for (const d of reqItem.deductItems) {
              const dItno = String(d?.itno || '').trim().toUpperCase();
              if (!dItno) continue;
              const dQty = Math.max(1, Number(d?.qty) || 1);
              const existing = rawDeductList.find((x) => x.itno === dItno);
              if (existing) existing.qty += dQty;
              else rawDeductList.push({ itno: dItno, qty: dQty });
            }
          } else if (reqItem.deductFromItno) {
            const cleanDeductItno = String(reqItem.deductFromItno).trim().toUpperCase();
            if (cleanDeductItno) rawDeductList.push({ itno: cleanDeductItno, qty });
          }
        }

        const resolvedDeductItems: Array<{ itno: string; itemName: string; qty: number }> = [];

        if (isPrintout) {
          for (const d of rawDeductList) {
            const deductDbItem = await Item.findOne({ itno: d.itno });
            if (!deductDbItem) {
              return NextResponse.json(
                { error: `Linked stock item "${d.itno}" not found` },
                { status: 400 }
              );
            }
            const pendingTarget = (stockDeductionTotals[d.itno] || 0) + d.qty;
            if (deductDbItem.availableQty < pendingTarget) {
              return NextResponse.json(
                {
                  error: `Insufficient stock for "${deductDbItem.itemName}" (${d.itno}). Available: ${deductDbItem.availableQty}, Requested: ${pendingTarget}`,
                },
                { status: 400 }
              );
            }
            stockDeductionTotals[d.itno] = pendingTarget;
            resolvedDeductItems.push({
              itno: deductDbItem.itno,
              itemName: deductDbItem.itemName,
              qty: d.qty,
            });
          }
        } else {
          const pendingItem = (stockDeductionTotals[cleanItno] || 0) + qty;
          if (dbItem.availableQty < pendingItem) {
            return NextResponse.json(
              {
                error: `Insufficient stock for "${dbItem.itemName}" (${cleanItno}). Available: ${dbItem.availableQty}, Requested: ${pendingItem}`,
              },
              { status: 400 }
            );
          }
          stockDeductionTotals[cleanItno] = pendingItem;
        }

        const unitPrice =
          reqItem.unitPrice !== undefined && reqItem.unitPrice !== null
            ? Number(reqItem.unitPrice)
            : dbItem.unitPrice;
        const lineTotal = unitPrice * qty;

        creditItems.push({
          itno: dbItem.itno,
          itemName: dbItem.itemName,
          qty,
          unitPrice,
          isPrintout,
          deductFromItno:
            isPrintout && resolvedDeductItems.length === 1
              ? resolvedDeductItems[0].itno
              : undefined,
          deductItems: isPrintout ? resolvedDeductItems : [],
        });

        processedStockOutItems.push({
          itemId: dbItem._id,
          itno: dbItem.itno,
          itemName: dbItem.itemName,
          qty,
          actualPrice: dbItem.actualPrice || dbItem.unitPrice,
          unitPrice,
          total: lineTotal,
          isPrintout,
          deductFromItno:
            isPrintout && resolvedDeductItems.length === 1
              ? resolvedDeductItems[0].itno
              : undefined,
          deductItems: isPrintout ? resolvedDeductItems : [],
        });

        calcTotalQty += qty;
        calcSubtotal += lineTotal;
      }

      // Atomically decrement stock quantities
      for (const [targetItno, deductQty] of Object.entries(stockDeductionTotals)) {
        if (deductQty > 0) {
          await Item.updateOne(
            { itno: targetItno },
            { $inc: { availableQty: -deductQty } }
          );
          stockWasDeducted = true;
        }
      }

      // Record matching StockOut transaction for sales/out logs
      const [y, m, d] = finalDateString.split('-').map(Number);
      const selectedDate = new Date(Date.UTC(y, m - 1, d));
      if (!finalInvoiceNo) {
        const prefix = getInvoicePrefix(selectedDate);
        const countToday = await StockOut.countDocuments({
          invoiceNo: { $regex: `^${prefix}` },
        });
        finalInvoiceNo = `${prefix}-${String(countToday + 1).padStart(4, '0')}`;
      }

      const discountVal = Math.max(0, calcSubtotal - total);
      const stockOutDoc = await StockOut.create({
        invoiceNo: finalInvoiceNo,
        date: selectedDate,
        dateString: finalDateString,
        items: processedStockOutItems,
        totalQty: calcTotalQty,
        totalAmount: calcSubtotal,
        discount: discountVal,
        netAmount: total,
        paidAmount: paid,
        changeAmount: 0,
        paymentMethod: 'Credit',
        customerName: String(customerName).trim(),
        customerPhone: String(customerPhone || '').trim(),
        reason: String(notes || 'Loan Book Sale').trim(),
        recordedBy,
      });

      createdStockOutId = stockOutDoc._id;
    }

    const newRecord = await CreditRecord.create({
      customerName: String(customerName).trim(),
      customerPhone: String(customerPhone || '').trim(),
      dateString: finalDateString,
      dueDate: dueDate ? String(dueDate).trim() : undefined,
      invoiceNo: finalInvoiceNo,
      stockOutId: createdStockOutId,
      items: creditItems,
      stockDeducted: stockWasDeducted,
      description: String(description).trim(),
      totalAmount: total,
      paidAmount: paid,
      balanceAmount: balance,
      status,
      payments:
        paid > 0
          ? [
              {
                id: `init-${Date.now()}`,
                amount: paid,
                dateString: finalDateString,
                paymentMethod: 'Cash',
                note: 'Initial advance',
                recordedBy,
                paidAt: new Date(),
              },
            ]
          : [],
      notes: String(notes || '').trim(),
      recordedBy,
    });

    if (paid > 0) {
      await syncCashBalanceForDate(finalDateString, true);
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Credit entry added successfully',
        record: newRecord,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Create credit error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to create credit entry' },
      { status: 500 }
    );
  }
}
