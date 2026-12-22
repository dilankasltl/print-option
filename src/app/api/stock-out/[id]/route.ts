import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import StockOut from '@/models/StockOut';
import Item from '@/models/Item';
import CreditRecord from '@/models/CreditRecord';
import { syncCashBalanceForDate } from '@/lib/cashBalanceSync';
import { getAdminSession } from '@/lib/auth';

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

    const record = await StockOut.findById(id);
    if (!record) {
      return NextResponse.json({ error: 'Stock out record not found' }, { status: 404 });
    }

    // Restore quantities back into Item collection (using deductItems / deductFromItno for Printout items)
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

    const affectedDates = new Set<string>();
    if (record.paymentMethod === 'Cash') {
      affectedDates.add(record.dateString);
    }

    // If it was Credit sale, remove linked CreditRecord and collect any Loan payment dates
    if (record.paymentMethod === 'Credit') {
      const linkedCredits = await CreditRecord.find({ stockOutId: record._id }).lean();
      for (const cr of linkedCredits) {
        if (Array.isArray(cr.payments)) {
          for (const p of cr.payments) {
            if (p.dateString) {
              affectedDates.add(p.dateString);
            }
          }
        }
      }
      await CreditRecord.deleteMany({ stockOutId: record._id });
    }

    await StockOut.findByIdAndDelete(id);

    for (const dateStr of Array.from(affectedDates)) {
      await syncCashBalanceForDate(dateStr, false);
    }

    return NextResponse.json({
      success: true,
      message: `Stock out transaction ${record.invoiceNo} cancelled and stock quantities restored!`,
    });
  } catch (error: any) {
    console.error('Delete stock out error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete transaction' },
      { status: 500 }
    );
  }
}
