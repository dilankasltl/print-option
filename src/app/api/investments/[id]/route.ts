import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import Investment from '@/models/Investment';

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;
    const body = await req.json();
    const { description, qtyOrDate, amount, dateString, note } = body;

    await connectToDatabase();
    const record = await Investment.findById(id);
    if (!record) {
      return NextResponse.json(
        { error: 'Investment entry not found' },
        { status: 404 }
      );
    }

    if (description !== undefined && String(description).trim()) {
      record.description = String(description).trim();
    }
    if (qtyOrDate !== undefined) {
      record.qtyOrDate = String(qtyOrDate).trim();
    }
    if (amount !== undefined) {
      const amt = Number(amount);
      if (isNaN(amt) || amt < 0) {
        return NextResponse.json({ error: 'Invalid amount' }, { status: 400 });
      }
      record.amount = amt;
    }
    if (dateString !== undefined) {
      record.dateString = String(dateString).trim();
    }
    if (note !== undefined) {
      record.note = String(note).trim();
    }

    await record.save();

    return NextResponse.json({
      success: true,
      message: 'Investment entry updated',
      record,
    });
  } catch (error: any) {
    console.error('Update investment error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update investment' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;
    await connectToDatabase();

    const deleted = await Investment.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json(
        { error: 'Investment entry not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Investment entry deleted',
    });
  } catch (error: any) {
    console.error('Delete investment error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete investment' },
      { status: 500 }
    );
  }
}
