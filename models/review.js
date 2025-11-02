const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  productId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },
  productCategory: {
    type: String,
    required: true,
    enum: ['BATHROOM CARE', 'KITCHEN CARE', 'SURFACE CARE', 'LAUNDRY CARE']
  },
  rating: {
    type: Number,
    required: true,
    min: 1,
    max: 5
  },
  comment: {
    type: String,
    required: true,
    maxlength: 500
  },
  image: {
    type: String,
    default: null
  }
}, {
  timestamps: true
});

// Index for faster queries
reviewSchema.index({ productId: 1, productCategory: 1 });

module.exports = mongoose.model('Review', reviewSchema);