import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IInvestment extends Document {
  description: string;
  qtyOrDate?: string;
  amount: number;
  dateString?: string;
  note?: string;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const InvestmentSchema = new Schema<IInvestment>(
  {
    description: {
      type: String,
      required: [true, 'Item / Description is required'],
      trim: true,
    },
    qtyOrDate: {
      type: String,
      trim: true,
      default: '',
    },
    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [0, 'Amount cannot be negative'],
    },
    dateString: {
      type: String,
      trim: true,
    },
    note: {
      type: String,
      trim: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

const Investment: Model<IInvestment> =
  mongoose.models.Investment ||
  mongoose.model<IInvestment>('Investment', InvestmentSchema);

export default Investment;
