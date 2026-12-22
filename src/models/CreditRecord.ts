import mongoose, { Schema, Document, Model } from 'mongoose';

export interface ICreditPayment {
  id: string;
  amount: number;
  dateString: string;
  paymentMethod: 'Cash' | 'Card' | 'Bank Transfer';
  note?: string;
  recordedBy: string;
  paidAt: Date;
}

export interface IDeductItem {
  itno: string;
  itemName?: string;
  qty: number;
}

export interface ICreditItem {
  itno: string;
  itemName: string;
  qty: number;
  unitPrice: number;
  isPrintout?: boolean;
  deductFromItno?: string;
  deductItems?: IDeductItem[];
}

export interface ICreditRecord extends Document {
  customerName: string;
  customerPhone?: string;
  dateString: string; // YYYY-MM-DD
  dueDate?: string;   // YYYY-MM-DD
  invoiceNo?: string;
  stockOutId?: mongoose.Types.ObjectId;
  items?: ICreditItem[];
  stockDeducted?: boolean;
  description: string;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  status: 'Pending' | 'Partial' | 'Settled';
  payments: ICreditPayment[];
  notes?: string;
  recordedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const CreditPaymentSchema = new Schema<ICreditPayment>(
  {
    id: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    dateString: { type: String, required: true },
    paymentMethod: {
      type: String,
      enum: ['Cash', 'Card', 'Bank Transfer'],
      default: 'Cash',
    },
    note: { type: String, trim: true },
    recordedBy: { type: String, default: 'Cashier' },
    paidAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const CreditRecordSchema = new Schema<ICreditRecord>(
  {
    customerName: {
      type: String,
      required: [true, 'Customer name is required'],
      trim: true,
      index: true,
    },
    customerPhone: {
      type: String,
      trim: true,
      default: '',
    },
    dateString: {
      type: String,
      required: true,
      index: true,
    },
    dueDate: {
      type: String,
      trim: true,
    },
    invoiceNo: {
      type: String,
      trim: true,
      index: true,
    },
    stockOutId: {
      type: Schema.Types.ObjectId,
      ref: 'StockOut',
    },
    items: {
      type: [
        {
          itno: { type: String, required: true },
          itemName: { type: String, required: true },
          qty: { type: Number, required: true },
          unitPrice: { type: Number, default: 0 },
          isPrintout: { type: Boolean, default: false },
          deductFromItno: { type: String, trim: true, uppercase: true },
          deductItems: {
            type: [
              {
                itno: { type: String, required: true, trim: true, uppercase: true },
                itemName: { type: String, trim: true },
                qty: { type: Number, required: true, min: 1 },
              },
            ],
            default: [],
          },
        },
      ],
      default: [],
    },
    stockDeducted: {
      type: Boolean,
      default: false,
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: [0, 'Total amount cannot be negative'],
    },
    paidAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    balanceAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ['Pending', 'Partial', 'Settled'],
      default: 'Pending',
      index: true,
    },
    payments: {
      type: [CreditPaymentSchema],
      default: [],
    },
    notes: {
      type: String,
      trim: true,
    },
    recordedBy: {
      type: String,
      default: 'Cashier',
    },
  },
  {
    timestamps: true,
  }
);

const CreditRecord: Model<ICreditRecord> =
  mongoose.models.CreditRecord || mongoose.model<ICreditRecord>('CreditRecord', CreditRecordSchema);

export default CreditRecord;
