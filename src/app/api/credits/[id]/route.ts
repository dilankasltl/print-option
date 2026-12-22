import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import CreditRecord from '@/models/CreditRecord';
import Item from '@/models/Item';
import StockOut from '@/models/StockOut';
import { syncCashBalanceForDate } from '@/lib/cashBalanceSync';
import { getAdminSession } from '@/lib/auth';

// Record a payment or update credit details
export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = getAdminSession(req);
    const recordedBy = session?.username || 'Cashier';

    const { id } = params;
    const body = await req.json();
    const {
      paymentAmount,
      paymentMethod = 'Cash',
      dateString,
      note = '',
      customerPhone,
      dueDate,
      notes,
    } = body;

    await connectToDatabase();

    const record = await CreditRecord.findById(id);
    if (!record) {
      return NextResponse.json({ error: 'Credit record not found' }, { status: 404 });
    }

    let paymentDateSynced: string | null = null;
    if (paymentAmount !== undefined && Number(paymentAmount) > 0) {
      const amountToPay = Math.min(record.balanceAmount, Number(paymentAmount));
      if (amountToPay <= 0) {
        return NextResponse.json(
          { error: 'This credit bill is already fully settled' },
          { status: 400 }
        );
      }

      const payDate = dateString || new Date().toISOString().split('T')[0];

      record.payments.push({
        id: `pay-${Date.now()}`,
        amount: amountToPay,
        dateString: payDate,
        paymentMethod,
        note: String(note || '').trim(),
        recordedBy,
        paidAt: new Date(),
      });

      record.paidAmount = Math.min(record.totalAmount, (record.paidAmount || 0) + amountToPay);
      record.balanceAmount = Math.max(0, record.totalAmount - record.paidAmount);
      record.status =
        record.balanceAmount <= 0 ? 'Settled' : record.paidAmount > 0 ? 'Partial' : 'Pending';

      paymentDateSynced = payDate;
    }

    if (customerPhone !== undefined) record.customerPhone = String(customerPhone).trim();
    if (dueDate !== undefined) record.dueDate = String(dueDate).trim();
    if (notes !== undefined) record.notes = String(notes).trim();

    await record.save();

    if (paymentDateSynced) {
      await syncCashBalanceForDate(paymentDateSynced, true);
    }

    return NextResponse.json({
      success: true,
      message:
        record.status === 'Settled'
          ? 'Credit fully settled!'
          : 'Payment recorded successfully',
      record,
    });
  } catch (error: any) {
    console.error('Update credit error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update credit record' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = getAdminSession(req);
    if (!session) {
      return NextResponse.json({ error: 'Admin authentication required' }, { status: 401 });
    }

    const { id } = params;
    await connectToDatabase();

    const record = await CreditRecord.findById(id);
    if (!record) {
      return NextResponse.json({ error: 'Credit record not found' }, { status: 404 });
    }

    // Restore stock if this loan entry deducted items (and remove linked StockOut if created by Loan Book)
    if (record.stockDeducted && Array.isArray(record.items) && record.items.length > 0) {
      for (const item of record.items) {
        if (item.isPrintout) {
          if (Array.isArray(item.deductItems) && item.deductItems.length > 0) {
            for (const d of item.deductItems) {
              if (d.itno && d.qty > 0) {
                await Item.updateOne(
                  { itno: d.itno },
                  { $inc: { availableQty: d.qty } }
                );
              }
            }
          } else if (item.deductFromItno) {
            await Item.updateOne(
              { itno: item.deductFromItno },
              { $inc: { availableQty: item.qty } }
            );
          }
        } else {
          await Item.updateOne(
            { itno: item.itno },
            { $inc: { availableQty: item.qty } }
          );
        }
      }
      if (record.stockOutId) {
        await StockOut.findByIdAndDelete(record.stockOutId);
      }
    }

    const affectedCashDates = new Set<string>();
    if (Array.isArray(record.payments)) {
      for (const p of record.payments) {
        if (p.dateString) {
          affectedCashDates.add(p.dateString);
        }
      }
    }

    await CreditRecord.findByIdAndDelete(id);

    for (const dStr of Array.from(affectedCashDates)) {
      await syncCashBalanceForDate(dStr, false);
    }

    return NextResponse.json({
      success: true,
      message: `Loan record for "${record.customerName}" deleted`,
    });
  } catch (error: any) {
    console.error('Delete credit error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete credit record' },
      { status: 500 }
    );
  }
}
