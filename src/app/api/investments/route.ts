import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import Investment from '@/models/Investment';

const INITIAL_INVESTMENTS = [
  { description: 'HP 3 in 1 Printer', qtyOrDate: '1', amount: 26500.0 },
  { description: 'Brother MFC2700D B&W Printer', qtyOrDate: '1', amount: 59000.0 },
  { description: 'ASTA Ink Bottel 100ml', qtyOrDate: '4', amount: 3000.0 },
  { description: 'Canon IR2420 Photocopy Machine', qtyOrDate: '1', amount: 30000.0 },
  { description: 'Photocopy Machine Repair', qtyOrDate: '', amount: 14000.0 },
  { description: 'CPU', qtyOrDate: '1', amount: 8000.0 },
  { description: 'Samsung Monitor', qtyOrDate: '1', amount: 10500.0 },
  { description: 'A4 Pack', qtyOrDate: '1', amount: 5375.0 },
  { description: 'A3 Paper', qtyOrDate: '20', amount: 3200.0 },
  { description: 'A5 Bundle', qtyOrDate: '1', amount: 870.0 },
  { description: 'Portable Router', qtyOrDate: '1', amount: 6000.0 },
  { description: '4R Ink Jet Photo Paper (Glossy)', qtyOrDate: '100', amount: 900.0 },
  { description: 'A4 ink Jet Photopaper (Glossy)', qtyOrDate: '100', amount: 1475.0 },
  { description: 'Sticker Paper A4 Matte', qtyOrDate: '20', amount: 1050.0 },
  { description: '682 Ink Cartridge', qtyOrDate: '4', amount: 13400.0 },
  { description: 'Stepler Machine', qtyOrDate: '1', amount: 800.0 },
  { description: 'Tape Holder', qtyOrDate: '1', amount: 330.0 },
  { description: 'Tape', qtyOrDate: '2', amount: 100.0 },
  { description: 'Small carboard', qtyOrDate: '1', amount: 1400.0 },
  { description: 'Brother MFC2700D toner', qtyOrDate: '1', amount: 4000.0 },
  { description: 'Canon G2010 Printer', qtyOrDate: '1', amount: 44520.0 },
  { description: '120 pg CR Book (single)', qtyOrDate: '10', amount: 1950.0 },
  { description: '160 pg CR Book (single)', qtyOrDate: '5', amount: 1350.0 },
  { description: '120 pg EX Book (single)', qtyOrDate: '10', amount: 980.0 },
  { description: '80 pg EX Book (single)', qtyOrDate: '10', amount: 650.0 },
  { description: '160 pg CR Book (square)', qtyOrDate: '3', amount: 840.0 },
  { description: '80 pg CR Book (square)', qtyOrDate: '3', amount: 420.0 },
  { description: '120 pg CR Book (square)', qtyOrDate: '3', amount: 600.0 },
  { description: '120 pg EX Book (square)', qtyOrDate: '5', amount: 500.0 },
  { description: '80 pg EX Book (square)', qtyOrDate: '5', amount: 350.0 },
  { description: '160 pg EX Book (square)', qtyOrDate: '5', amount: 700.0 },
  { description: 'Blue pen Box', qtyOrDate: '1', amount: 750.0 },
  { description: 'Black pen Box', qtyOrDate: '1', amount: 750.0 },
  { description: 'Color A4', qtyOrDate: '250', amount: 900.0 },
  { description: 'Shapener', qtyOrDate: '50', amount: 1130.0 },
  { description: 'Eraser', qtyOrDate: '93', amount: 1125.0 },
  { description: 'Pencil nataraj', qtyOrDate: '36', amount: 810.0 },
  { description: 'Pencil challenge', qtyOrDate: '12', amount: 180.0 },
  { description: 'Photocopy Machine Repair', qtyOrDate: '05-Nov', amount: 18000.0 },
  { description: 'carboard', qtyOrDate: '01-Jan', amount: 3500.0 },
];

export async function GET(req: NextRequest) {
  try {
    await connectToDatabase();

    const count = await Investment.countDocuments();
    if (count === 0) {
      await Investment.insertMany(
        INITIAL_INVESTMENTS.map((item, idx) => ({
          ...item,
          sortOrder: idx + 1,
        }))
      );
    }

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim();

    const allRecords = await Investment.find({})
      .sort({ sortOrder: 1, createdAt: 1 })
      .lean();

    const grandTotal = allRecords.reduce(
      (sum, r) => sum + (Number(r.amount) || 0),
      0
    );

    const records = q
      ? allRecords.filter((r) => {
          const term = q.toLowerCase();
          return (
            r.description.toLowerCase().includes(term) ||
            (r.qtyOrDate && r.qtyOrDate.toLowerCase().includes(term)) ||
            (r.note && r.note.toLowerCase().includes(term))
          );
        })
      : allRecords;

    const filteredTotal = records.reduce(
      (sum, r) => sum + (Number(r.amount) || 0),
      0
    );

    return NextResponse.json({
      success: true,
      records,
      totalCount: allRecords.length,
      grandTotal,
      filteredTotal,
    });
  } catch (error: any) {
    console.error('Fetch investments error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to load investments' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { description, qtyOrDate = '', amount, dateString, note } = body;

    if (!description || !String(description).trim()) {
      return NextResponse.json(
        { error: 'Item / Description is required' },
        { status: 400 }
      );
    }
    const amt = Number(amount);
    if (isNaN(amt) || amt <= 0) {
      return NextResponse.json(
        { error: 'Amount must be greater than 0' },
        { status: 400 }
      );
    }

    await connectToDatabase();

    const last = await Investment.findOne({})
      .sort({ sortOrder: -1 })
      .select('sortOrder')
      .lean();
    const nextOrder = (last?.sortOrder || 0) + 1;

    const created = await Investment.create({
      description: String(description).trim(),
      qtyOrDate: String(qtyOrDate || '').trim(),
      amount: amt,
      dateString: dateString ? String(dateString).trim() : undefined,
      note: note ? String(note).trim() : undefined,
      sortOrder: nextOrder,
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Investment entry added',
        record: created,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error('Create investment error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to add investment' },
      { status: 500 }
    );
  }
}
