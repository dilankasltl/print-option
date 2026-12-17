import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import CreditRecord from '@/models/CreditRecord';
import Item from '@/models/Item';
import { getAdminSession } from '@/lib/auth';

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
      deductStock = false,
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

    // Optional stock deduction when selecting stock items inside Loan Book
    if (deductStock && Array.isArray(selectedItems) && selectedItems.length > 0) {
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
        if (dbItem.availableQty < qty) {
          return NextResponse.json(
            {
              error: `Insufficient stock for "${dbItem.itemName}" (${cleanItno}). Available: ${dbItem.availableQty}, Requested: ${qty}`,
            },
            { status: 400 }
          );
        }
      }

      for (const reqItem of selectedItems) {
        const cleanItno = String(reqItem.itno || '').trim().toUpperCase();
        const qty = Math.max(1, Number(reqItem.qty) || 1);
        await Item.updateOne({ itno: cleanItno }, { $inc: { availableQty: -qty } });
      }
    }

    const newRecord = await CreditRecord.create({
      customerName: String(customerName).trim(),
      customerPhone: String(customerPhone || '').trim(),
      dateString: finalDateString,
      dueDate: dueDate ? String(dueDate).trim() : undefined,
      invoiceNo: invoiceNo ? String(invoiceNo).trim() : undefined,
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
