import mongoose from 'mongoose';

export const MENU_CATEGORIES = [
  'breakfast',
  'lunch',
  'snacks',
  'beverages',
  'meals',
  'desserts',
];

const menuItemSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Menu item name is required'],
      trim: true,
      maxlength: 120,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    price: {
      type: Number,
      required: [true, 'Price is required'],
      min: 0,
    },
    category: {
      type: String,
      enum: MENU_CATEGORIES,
      required: [true, 'Category is required'],
      default: 'snacks',
    },
    availability: {
      type: Boolean,
      default: true,
    },
    stock: {
      type: Number,
      required: [true, 'Stock count is required'],
      min: 0,
      default: 0,
    },
    prepMinutes: {
      type: Number,
      min: 1,
      default: 10,
    },
    image: {
      type: String,
      default: '',
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

menuItemSchema.pre('save', function (next) {
  if (this.stock <= 0) {
    this.stock = 0;
    this.availability = false;
  }
  next();
});

menuItemSchema.index({ category: 1, availability: 1, stock: 1 });

const MenuItem = mongoose.model('MenuItem', menuItemSchema);
export default MenuItem;
