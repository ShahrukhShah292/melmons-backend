const mongoose = require('mongoose');

// Define allowed values for categories, volumes, and fragrances
const CATEGORIES = {
  HONEY: 'HONEY'
};

const VOLUMES = {
  GM_250: '250 GM',
  GM_500: '500 GM',
  KG_1: '1 KG',
  PACK_2_250GM: 'Pack of 2 (250 GM each)',
  PACK_2_500GM: 'Pack of 2 (500 GM each)',
  PACK_2_1KG: 'Pack of 2 (1 KG each)',
  PACK_3_250GM: 'Pack of 3 (250 GM each)',
  PACK_3_500GM: 'Pack of 3 (500 GM each)',
  PACK_4_250GM: 'Pack of 4 (250 GM each)'
};

const FRAGRANCES = {
  LEMON: 'Lemon',
  LAVENDER: 'Lavender',
  JASMINE: 'Jasmine',
  ROSE: 'Rose',
  NaN: 'Null'
};

// Variation Schema
const variationSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  description: {
    type: String,
    required: true
  },
  price: {
    type: Number,
    required: true,
    min: 0
  },
  stock: {
    type: Number,
    required: true,
    min: 0
  },
  volume: {
    type: String,
    required: true,
    enum: Object.values(VOLUMES)
  },
  fragrance: {
    type: String,
    enum: Object.values(FRAGRANCES),
    default: null
  },
  imageUrls: {
    type: [String],
    required: true,
    validate: [arr => arr.length > 0, 'At least one image is required']
  },
  descriptionImages: {
    type: [String],
    default: []
  },
  quantity: {
    type: Number,
    required: true,
    min: 1
  },
  discount: {
    type: Number,
    min: 0,
    max: 100,
    get: v => parseFloat(v.toFixed(2)), // Ensure two decimal places when retrieving
    set: v => parseFloat(v.toFixed(2)), // Ensure two decimal places when setting
    default: 0
  }
});

// Add method to calculate discounted price
variationSchema.methods.getDiscountedPrice = function() {
  if (!this.discount) return this.price;
  const discountAmount = (this.price * this.discount) / 100;
  return parseFloat((this.price - discountAmount).toFixed(2));
};

// Main Product Schema
const productSchema = new mongoose.Schema({
  category: {
    type: String,
    required: true,
    enum: Object.values(CATEGORIES)
  },
  baseDescription: {
    type: String,
    required: true
  },
  variations: [variationSchema]
}, {
  timestamps: true
});

module.exports = {
  Product: mongoose.model('Product', productSchema),
  CATEGORIES,
  VOLUMES,
  FRAGRANCES
};