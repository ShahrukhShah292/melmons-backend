// models/user.js
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: false,
    index: false, // Disable automatic index creation
    trim: true
  },
  mobileNumber: {
    type: String,
    required: true,
    unique: true, // We want mobile numbers to be unique
    trim: true
  },
  password: {
    type: String,
    required: false, // Optional for backward compatibility with OTP users
    minlength: 6
  },
  email: {
    type: String,
    required: false,
    index: false, // Disable automatic index creation
    trim: true,
    lowercase: true
  },
  role: {
    type: String,
    required: true,
    enum: ['user', 'admin'],
    default: 'user'
  },
  address: String,
  city: String,
  state: String,
  postcode: String,
  otpSessionId: {
    type: String,
    default: null
  },
  otpCreatedAt: {
    type: Date,
    default: null
  },
  isPhoneVerified: {
    type: Boolean,
    default: false
  },
  lastLoginAt: {
    type: Date,
    default: null
  }
}, { timestamps: true });

// Hash password before saving
userSchema.pre('save', async function(next) {
  try {
    // Only hash password if it's modified and exists
    if (this.isModified('password') && this.password) {
      const salt = await bcrypt.genSalt(10);
      this.password = await bcrypt.hash(this.password, salt);
    }
    next();
  } catch (error) {
    next(error);
  }
});

// Method to compare password
userSchema.methods.comparePassword = async function(enteredPassword) {
  try {
    if (!this.password) {
      return false; // No password set, can't compare
    }
    return await bcrypt.compare(enteredPassword, this.password);
  } catch (error) {
    throw error;
  }
};

// Create indexes after schema definition
userSchema.post('save', async function(doc, next) {
  try {
    const model = doc.constructor;
    // Create sparse indexes only if they don't exist
    await model.collection.createIndex(
      { username: 1 },
      {
        unique: true,
        sparse: true,
        background: true
      }
    );
    await model.collection.createIndex(
      { email: 1 },
      {
        unique: true,
        sparse: true,
        background: true
      }
    );
    next();
  } catch (error) {
    next(error);
  }
});

const User = mongoose.model('User', userSchema);

module.exports = User;