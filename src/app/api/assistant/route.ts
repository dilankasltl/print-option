import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';
import Item from '@/models/Item';

export async function POST(req: NextRequest) {
  try {
    const { message } = await req.json();

    if (!message || typeof message !== 'string') {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 });
    }

    const cleanMsg = message.trim().toLowerCase();
    await connectToDatabase();

    // 1. Fetch live stock items to provide real-time intelligence
    const allItems = await Item.find({}).sort({ itemName: 1 }).lean();

    // 2. Check if user is asking about specific stock or item price
    const matchedItems = allItems.filter(
      (it) =>
        cleanMsg.includes(it.itno.toLowerCase()) ||
        cleanMsg.includes(it.itemName.toLowerCase()) ||
        it.itemName
          .toLowerCase()
          .split(' ')
          .some((word: string) => word.length > 2 && cleanMsg.includes(word))
    );

    let reply = '';

    // Condition A: User asking about stock, availability, or prices of items
    if (matchedItems.length > 0) {
      const itemsListText = matchedItems
        .slice(0, 4)
        .map(
          (it) =>
            `• **${it.itemName}** (${it.itno}):\n  - Available Qty: **${it.availableQty} units**\n  - Discount Price: **Rs. ${it.unitPrice.toFixed(2)}** ${
              it.actualPrice && it.actualPrice > it.unitPrice
                ? `(Actual Price: ~~Rs. ${it.actualPrice.toFixed(2)}~~)`
                : ''
            }`
        )
        .join('\n\n');

      reply = `Here is the live stock information for the items you asked about:\n\n${itemsListText}\n\nLet me know if you need anything else!`;
    }
    // Condition B: Asking about contact / phone / whatsapp
    else if (
      cleanMsg.includes('contact') ||
      cleanMsg.includes('phone') ||
      cleanMsg.includes('call') ||
      cleanMsg.includes('whatsapp') ||
      cleanMsg.includes('number') ||
      cleanMsg.includes('hotline')
    ) {
      reply = `📞 **PRINT OPTION Contact Details:**\n\n• **Hotline / Phone:** +94 71 723 7290\n• **WhatsApp Chat:** [Click here to chat](https://wa.me/94717237290)\n• **Services:** Printing, Photocopy, Sublimation, T-Shirts, Stationery Solutions\n\nReach out to us anytime! 😊`;
    }
    // Condition C: Asking about Loans / Credit Book
    else if (
      cleanMsg.includes('loan') ||
      cleanMsg.includes('credit') ||
      cleanMsg.includes('naya') ||
      cleanMsg.includes('settle')
    ) {
      reply = `📒 **How to Manage Customer Loans (Loan Book):**\n\n1. **Auto-Record from POS:** During Mark OUT / POS or Dashboard Direct Check Out, select **Loan** as Payment Method and enter the customer name.\n2. **Manual Loan Entry:** Open the **Loan Book** tab and click **+ Add Loan Entry** to add custom printing/job loans.\n3. **Settlements & Reminders:** View balances grouped **By Customer**, record partial or full payments via **Pay / Settle**, and send 1-click WhatsApp reminders!`;
    }
    // Condition D: How to mark OUT / POS / Bill
    else if (
      cleanMsg.includes('out') ||
      cleanMsg.includes('mark out') ||
      cleanMsg.includes('bill') ||
      cleanMsg.includes('pos') ||
      cleanMsg.includes('sell') ||
      cleanMsg.includes('checkout')
    ) {
      reply = `🛍️ **How to Process Stock OUT / Billing:**\n\n1. **Direct from Dashboard:** Click the **OUT** button next to any item in Live Stock.\n2. **Mark OUT / POS Tab:** Search items by name or code, add multiple items to the cart if needed, select Payment Method (Cash, Card, Transfer, or Loan), and click **Confirm OUT & Generate Bill**.\n3. Available stock deducts automatically and a 1-page printable receipt is generated.`;
    }
    // Condition E: How does Cash Balance work
    else if (
      cleanMsg.includes('cash') ||
      cleanMsg.includes('balance') ||
      cleanMsg.includes('drawer')
    ) {
      reply = `💰 **How Daily Cash Balance Works:**\n\n1. **Opening Cash:** Enter your starting drawer cash for the day (auto-saves per date).\n2. **Cash Sales:** Cash POS sales sync automatically.\n3. **Petty Expenses:** Record daily expenses (tea, supplies, transport).\n4. **Verification:** Enter the actual counted cash at closing to check surplus or shortage. Switch to **Week Wise** or **Month Wise** tabs for reports!`;
    }
    // Condition F: How to add or upload items / Excel
    else if (
      cleanMsg.includes('add') ||
      cleanMsg.includes('excel') ||
      cleanMsg.includes('upload') ||
      cleanMsg.includes('edit') ||
      cleanMsg.includes('delete')
    ) {
      reply = `📦 **Adding Items & Excel Bulk Upload:**\n\n• **Admin Login Required:** Sign in via the **Admin Login** button in the top-right corner.\n• **Single Item:** Click **Add Single Item** (Available Qty is optional).\n• **Excel Upload:** Click **Upload Excel**, download the sample template, and bulk import or update items.`;
    }
    // Condition G: Greetings
    else if (
      cleanMsg.includes('hi') ||
      cleanMsg.includes('hello') ||
      cleanMsg.includes('help') ||
      cleanMsg.includes('start')
    ) {
      reply = `👋 **Hello! I am the PRINT OPTION AI Assistant.**\n\nYou can ask me about:\n• Live stock quantities & prices\n• Stock OUT & billing steps\n• Loan Book & customer settlements\n• Daily Cash Balance reports\n• Hotline & WhatsApp (+94 71 723 7290)\n\nHow can I help you today?`;
    }
    // Default helpful fallback
    else {
      const topFew = allItems.slice(0, 3).map((it) => it.itemName).join(', ');
      reply = `Thanks for your message! I can help with anything in the PRINT OPTION system.\n\n• Currently tracking **${allItems.length}** items in stock (${topFew}${allItems.length > 3 ? ', ...' : ''}).\n• Need direct assistance? Call our Hotline **+94 71 723 7290** or connect via WhatsApp.\n\nType an item name, code, or question below! 😊`;
    }

    return NextResponse.json({
      success: true,
      reply,
    });
  } catch (error: any) {
    console.error('AI Assistant Error:', error);
    return NextResponse.json(
      { error: error.message || 'Assistant failed to respond' },
      { status: 500 }
    );
  }
}
