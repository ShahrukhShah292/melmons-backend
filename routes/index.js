// routes/index.js

var express = require('express');
var router = express.Router();
const multer = require("multer");
const { verifyToken, verifyAdmin } = require('../middleware/authMiddleware');
const upload = multer();
const {
  getAllProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  createOrder,
  getOrderById,
  getAllOrders,
  signUp,
  signIn,
  signInOrSignUp,
  imageupload,
  getShippingEstimate,
  createShipment,
  trackShipment,
  cancelShipment,
  checkPincode,
  addPickupAddress,
  createRazorpayOrder,
  verifyPayment,
  getUserOrders,
  sendLoginOTP,
  verifyLoginOTP,
  updateProfile,
  createMagicCheckoutOrder,
  getShippingInfo,
  getPromotions,
  createOrderCOD,
  getUserAddresses,
  addAddress,
  updateAddress,
  deleteAddress,
  addReview,
  getProductReviews,
  deleteReview,
  getAllOrdersAdmin,
  submitContact,
  getAllContacts,
  updateContactStatus,
  createCoupon,
  getAllCoupons,
  getActiveCoupons,
  getCouponByCode,
  updateCoupon,
  deleteCoupon,
  validateCoupon,
  confirmPayment
} = require('../controllers/indexController');


// Magic Checkout Routes
router.post('/magic-checkout/create', verifyToken, createMagicCheckoutOrder);
router.post('/magic-checkout/shipping-info', getShippingInfo);
router.post('/magic-checkout/promotions', getPromotions);

// Razorpay Routes
router.post('/order/create', verifyToken, createRazorpayOrder);
router.post('/order/verify', verifyPayment);
router.get('/user/orders', verifyToken, getUserOrders);

// iCarry Shipping Routes
router.post('/shipping/estimate', getShippingEstimate);
router.post('/shipping/create', createShipment);
router.get('/shipping/track/:shipment_id', verifyToken, trackShipment);
router.delete('/shipping/:shipment_id', verifyToken, cancelShipment);
router.get('/shipping/check-pincode/:pincode', checkPincode);
router.post('/shipping/pickup-address', verifyToken, addPickupAddress);

// Product Routes
router.get('/products', getAllProducts);
router.get('/products/:id', getProductById);
router.post('/products', createProduct);
router.put('/products/:id', updateProduct);
router.delete('/products/:id', deleteProduct);

// Order Routes
router.post('/orders', verifyToken, createOrder);
router.post('/order/create-cod', verifyToken, createOrderCOD);
router.get('/orders/:id', verifyToken, getOrderById);
router.get('/orders', verifyToken, getAllOrders);
router.get('/admin/orders', getAllOrdersAdmin);
router.put('/admin/orders/:orderId/confirm-payment', confirmPayment); 

// Auth Routes
router.post('/signup', signUp);
router.post('/signin', signIn);
router.post('/signin-or-signup', signInOrSignUp);  // Unified sign in/sign up endpoint

// Image Upload Route
router.post("/update-image", upload.array("images"), imageupload);

// OTP Routes
router.post('/auth/send-otp', sendLoginOTP);
router.post('/auth/verify-otp', verifyLoginOTP);
router.put('/auth/profile', verifyToken, updateProfile);

//Address Routes:
router.get('/user/addresses', verifyToken, getUserAddresses);
router.post('/user/addresses', verifyToken, addAddress);
router.put('/user/addresses/:id', verifyToken, updateAddress);
router.delete('/user/addresses/:id', verifyToken, deleteAddress);

// Review Routes
router.post('/reviews', verifyToken, addReview);
router.get('/products/:productId/reviews', getProductReviews);
router.delete('/reviews/:id', verifyToken, deleteReview);

// Contact Routes
router.post('/contact', submitContact);
router.get('/admin/contacts',  getAllContacts);
router.put('/admin/contacts/:id/status',  updateContactStatus);

// Coupon Routes
router.post('/coupons',  createCoupon);
router.get('/coupons', getAllCoupons);
router.get('/coupons/active', getActiveCoupons);
router.get('/coupons/:code', getCouponByCode);
router.put('/coupons/:id',  updateCoupon);
router.delete('/coupons/:id',  deleteCoupon);
router.post('/coupons/validate', validateCoupon);


module.exports = router;