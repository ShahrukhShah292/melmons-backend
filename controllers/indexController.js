const mongoose = require('mongoose');
const Order = require('../models/order');
const User = require('../models/user');
const Address = require('../models/address');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const multer = require('multer');
const upload = multer();
const ImageKit = require('imagekit');
const { v4: uuidv4 } = require('uuid'); // Ensure you have uuid installed
const Razorpay = require('razorpay');
const crypto = require('crypto');
const Review = require('../models/review');
const Contact = require('../models/contact');
const Coupon = require('../models/coupon');
const { sendPaymentConfirmedEmail } = require('../utils/emailService');




const { createGokwikOrder, handlePaymentNotification, updateOrderStatus } = require('./gokwikController');
const { Product, CATEGORIES, VOLUMES, FRAGRANCES } = require('../models/product');


const TWO_FACTOR_API_KEY = process.env.TWO_FACTOR_API_KEY;
const TWO_FACTOR_BASE_URL = 'https://2factor.in/API/V1';


//------------------------------------------ICARRY------------------------------------------

const ICARRY_BASE_URL = 'https://www.icarry.in';
let API_TOKEN = null;

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET
});

// Helper function to validate shipping address
const validateShippingAddress = (address) => {
  const requiredFields = ['name', 'phone', 'email', 'street', 'city', 'state', 'pincode'];
  return requiredFields.every(field => address && address[field]);
};

// Helper function to validate items array
const validateItems = (items) => {
  if (!Array.isArray(items) || items.length === 0) return false;
  return items.every(item => 
    item.productId && 
    item.quantity && 
    !isNaN(item.quantity) && 
    item.quantity > 0 &&
    !isNaN(item.price) && 
    item.price > 0
  );
};

//-------------------------------------------------Razorpay Controllers-----------------------------------------------

// controllers/indexController.js

// Create Razorpay Magic Checkout Order
// Create Razorpay Magic Checkout Order
exports.createMagicCheckoutOrder = async (req, res) => {
  try {
    console.log('\n=== Starting Magic Checkout Order Creation ===');
    console.log('Request Body:', {
      items: req.body.items,
      shippingAddress: req.body.shippingAddress,
      totalAmount: req.body.totalAmount
    });

    const { items, shippingAddress, totalAmount } = req.body;
    const userId = req.user?.userId;

    console.log('User ID:', userId);
    console.log('Environment Variables:', {
      RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID ? 'Present' : 'Missing',
      RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET ? 'Present' : 'Missing',
      COMPANY_NAME: process.env.COMPANY_NAME || 'Default Company Name'
    });

    if (!userId) {
      console.log('Error: Authentication failed - Missing user ID');
      return res.status(401).json({
        success: false,
        message: 'Authentication required'
      });
    }

    // Validation logging
    console.log('\n=== Validation Checks ===');
    console.log('Items validation:', {
      hasItems: !!items,
      isArray: Array.isArray(items),
      itemCount: items?.length,
      validationResult: validateItems(items)
    });
    console.log('Shipping address validation:', {
      hasAddress: !!shippingAddress,
      validationResult: validateShippingAddress(shippingAddress)
    });
    console.log('Total amount validation:', {
      amount: totalAmount,
      isValid: !isNaN(totalAmount) && totalAmount > 0
    });

    if (!validateItems(items) || !validateShippingAddress(shippingAddress) || !totalAmount) {
      console.log('Error: Validation failed');
      return res.status(400).json({
        success: false,
        message: 'Invalid request data'
      });
    }

    console.log('\n=== Creating Database Order ===');
    const order = new Order({
      userId,
      orderId: `ORD${Date.now()}`,
      items: items.map(item => ({
        productId: item.productId,
        variationId: item.variationId,
        quantity: item.quantity,
        price: item.price
      })),
      totalAmount,
      shippingAddress,
      status: 'pending',
      paymentStatus: 'pending',
      paymentMethod: 'razorpay'  // Changed from 'pending' to 'razorpay'
    });

    console.log('Order object created:', {
      orderId: order.orderId,
      totalAmount: order.totalAmount,
      itemCount: order.items.length
    });

    await order.save();
    console.log('Order saved to database with ID:', order._id);

    // Create Razorpay order
    console.log('\n=== Creating Razorpay Order ===');
    const razorpayOrder = await razorpay.orders.create({
      amount: Math.round(totalAmount * 100),
      currency: 'INR',
      receipt: order._id.toString(),
      payment_capture: 1
    });

    console.log('Razorpay order created:', {
      razorpayOrderId: razorpayOrder.id,
      amount: razorpayOrder.amount
    });

    order.razorpayOrderId = razorpayOrder.id;
    await order.save();
    console.log('Order updated with Razorpay ID');

    const response = {
      success: true,
      orderId: order._id,
      razorpayOrderId: razorpayOrder.id,
      razorpayConfig: {
        key: process.env.RAZORPAY_KEY_ID,
        amount: razorpayOrder.amount,
        currency: 'INR',
        name: process.env.COMPANY_NAME || 'Melmons Industries',
        description: `Order #${order.orderId}`,
        order_id: razorpayOrder.id,
        prefill: {
          name: shippingAddress.name,
          email: shippingAddress.email,
          contact: shippingAddress.phone
        },
        notes: {
          orderId: order._id.toString(),
          shipping_address: shippingAddress.street
        },
        theme: {
          color: '#E6A817'
        }
      }
    };

    res.status(201).json(response);

  } catch (error) {
    console.error('\n=== Magic Checkout Order Creation Error ===');
    console.error('Error details:', {
      message: error.message,
      stack: error.stack,
      name: error.name
    });

    res.status(500).json({
      success: false,
      message: 'Failed to create order',
      error: error.message
    });
  }
};

// Handle shipping info for Magic Checkout
exports.getShippingInfo = async (req, res) => {
  try {
    const { order_id, addresses } = req.body;

    // Validate request
    if (!order_id || !addresses || !Array.isArray(addresses)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request data'
      });
    }

    // Process each address
    const shippingInfo = await Promise.all(addresses.map(async (address) => {
      const { zipcode, state_code, country } = address;
      
      // Check serviceability using your existing pincode check
      const serviceability = await checkPincodeServiceability(zipcode);

      return {
        id: address.id,
        shipping_available: serviceability.available,
        cod_available: serviceability.codAvailable,
        shipping_fee: calculateShippingFee(zipcode, state_code),
        cod_fee: calculateCodFee(zipcode),
        expected_delivery_date: calculateExpectedDelivery(zipcode),
        courier_name: "Your Preferred Courier"
      };
    }));

    res.json({
      success: true,
      shipping_info: shippingInfo
    });

  } catch (error) {
    console.error('Shipping Info Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get shipping information',
      error: error.message
    });
  }
};

// Handle promotions for Magic Checkout
exports.getPromotions = async (req, res) => {
  try {
    const { order_id, contact, email } = req.body;

    // Get order details
    const order = await Order.findById(order_id);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    // Get applicable promotions
    const promotions = await calculateApplicablePromotions(order, contact, email);

    res.json({
      success: true,
      promotions: promotions.map(promo => ({
        code: promo.code,
        description: promo.description,
        discount_type: promo.type, // percentage or amount
        discount_value: promo.value,
        minimum_cart_value: promo.minCartValue
      }))
    });

  } catch (error) {
    console.error('Get Promotions Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get promotions',
      error: error.message
    });
  }
};

// Helper function to check pincode serviceability
const checkPincodeServiceability = async (pincode) => {
  // Implement your pincode check logic here
  return {
    available: true,
    codAvailable: true
  };
};

// Helper function to calculate shipping fee
const calculateShippingFee = (pincode, state) => {
  // Implement your shipping fee calculation logic
  return 100; // Example: ₹100
};

// Helper function to calculate COD fee
const calculateCodFee = (pincode) => {
  // Implement your COD fee calculation logic
  return 50; // Example: ₹50
};

// Helper function to calculate expected delivery date
const calculateExpectedDelivery = (pincode) => {
  const deliveryDate = new Date();
  deliveryDate.setDate(deliveryDate.getDate() + 5); // Example: 5 days delivery
  return deliveryDate.toISOString().split('T')[0];
};

// Helper function to calculate applicable promotions
const calculateApplicablePromotions = async (order, contact, email) => {
  // Implement your promotions logic here
  return [
    {
      code: "WELCOME",
      description: "Welcome discount for new users",
      type: "percentage",
      value: 10,
      minCartValue: 1000
    }
  ];
};

// Create Razorpay Order
// controllers/indexController.js

exports.createRazorpayOrder = async (req, res) => {
  try {
    // Log incoming request
    console.log('\n=== New Order Request ===');
    console.log('Headers:', {
      authorization: req.headers.authorization ? 'Present' : 'Missing',
      contentType: req.headers['content-type']
    });
    console.log('User from token:', req.user);
    console.log('Request body:', JSON.stringify(req.body, null, 2));

    // Extract request data
    const { items, shippingAddress, totalAmount } = req.body;
    const userId = req.user?.userId;

    // Environment variables check
    console.log('\n=== Environment Check ===');
    const envCheck = {
      RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID ? 'Present' : 'Missing',
      RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET ? 'Present' : 'Missing',
      FRONTEND_URL: process.env.FRONTEND_URL || 'Missing',
      COMPANY_NAME: process.env.COMPANY_NAME || 'Missing'
    };
    console.log('Environment variables:', envCheck);

    // Validation checks
    if (!userId) {
      console.log('Error: Authentication failed - Missing user ID');
      return res.status(401).json({
        success: false,
        message: 'Authentication required'
      });
    }

    if (!validateItems(items)) {
      console.log('Error: Invalid items array:', items);
      return res.status(400).json({
        success: false,
        message: 'Invalid items data. Each item must have productId, valid quantity, and price.'
      });
    }

    if (!validateShippingAddress(shippingAddress)) {
      console.log('Error: Invalid shipping address:', shippingAddress);
      return res.status(400).json({
        success: false,
        message: 'Invalid or incomplete shipping address'
      });
    }

    if (!totalAmount || isNaN(totalAmount) || totalAmount <= 0) {
      console.log('Error: Invalid total amount:', totalAmount);
      return res.status(400).json({
        success: false,
        message: 'Invalid total amount'
      });
    }

    // Create MongoDB order
    console.log('\n=== Creating Order Document ===');
    const order = new Order({
      userId,
      items: items.map(item => ({
        productId: item.productId,
        variationId: item.variationId,
        quantity: item.quantity,
        price: item.price
      })),
      totalAmount,
      shippingAddress,
      status: 'pending',
      paymentStatus: 'pending',
      paymentMethod: 'razorpay'
    });

    await order.save();
    console.log('Order saved to database:', order._id);

    // Create Razorpay order
    console.log('\n=== Creating Razorpay Order ===');
    // Create Razorpay order
const razorpayOrder = await razorpay.orders.create({
  amount: Math.round(totalAmount * 100),
  currency: 'INR',
  receipt: order._id.toString(),
  notes: {
    userId: userId,
    orderId: order._id.toString(),
    cod_enabled: true  // This is fine to keep as a note
  },
  payment_capture: 1
});
    

    console.log('Razorpay order created:', razorpayOrder.id);

    // Update order with Razorpay ID
    order.razorpayOrderId = razorpayOrder.id;
    await order.save();
    console.log('Order updated with Razorpay ID');

    // Prepare and send response
    const response = {
      success: true,
      message: 'Order created successfully',
      orderId: order._id,
      razorpayOrderId: razorpayOrder.id,
      razorpayConfig: {
        key: process.env.RAZORPAY_KEY_ID,
        amount: razorpayOrder.amount,
        currency: 'INR',
        name: process.env.COMPANY_NAME || 'Malak Industries',
        description: `Order ${order._id}`,
        order_id: razorpayOrder.id,
        prefill: {
          name: shippingAddress.name.substring(0, 128), // Ensure name doesn't exceed 128 characters
          email: shippingAddress.email,
          contact: shippingAddress.phone,
        },        
        notes: {
          shipping_address: shippingAddress.address,
          order_id: order._id.toString()
        },
        theme: {
          color: '#E6A817'
        }
      }
    };

    console.log('\n=== Sending Response ===');
    res.status(201).json(response);

  } catch (error) {
    console.error('\n=== Error in Order Creation ===');
    console.error('Error details:', {
      message: error.message,
      stack: error.stack,
      type: error.constructor.name
    });

    // Cleanup if needed
    if (order && order._id) {
      try {
        await Order.findByIdAndDelete(order._id);
        console.log('Cleaned up failed order:', order._id);
      } catch (cleanupError) {
        console.error('Cleanup error:', cleanupError);
      }
    }

    res.status(500).json({
      success: false,
      message: 'Failed to create order',
      error: error.message
    });
  }
};

// Payment verification controller
exports.verifyPayment = async (req, res) => {
  try {
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature, paymentMethod } = req.body;

    // Find the order
    const order = await Order.findOne({ razorpayOrderId });
    if (!order) {
      throw new Error('Order not found');
    }

    if (paymentMethod === 'cod') {
      // Handle COD order verification
      order.status = 'processing';
      order.paymentStatus = 'pending';
      order.paymentMethod = 'cod';
      await order.save();

      return res.json({
        success: true,
        message: 'COD order verified successfully',
        order: {
          id: order._id,
          status: order.status,
          amount: order.totalAmount,
          paymentMethod: 'cod'
        }
      });
    } else {
      // Verify signature for prepaid payments
      const sign = razorpayOrderId + '|' + razorpayPaymentId;
      const generatedSignature = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update(sign)
        .digest('hex');

      if (generatedSignature !== razorpaySignature) {
        throw new Error('Invalid payment signature');
      }

      // Update order status
      order.status = 'processing';
      order.paymentStatus = 'completed';
      order.razorpayPaymentId = razorpayPaymentId;
      await order.save();

      return res.json({
        success: true,
        message: 'Payment verified successfully',
        order: {
          id: order._id,
          status: order.status,
          amount: order.totalAmount,
          paymentId: razorpayPaymentId
        }
      });
    }
  } catch (error) {
    console.error('Payment verification error:', error);
    res.status(500).json({
      success: false,
      message: 'Payment verification failed',
      error: error.message
    });
  }
};

// Update verifyPayment to match the simpler schema
exports.verifyPayment = async (req, res) => {
  try {
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({
        success: false,
        message: 'Missing payment verification parameters'
      });
    }

    // Verify signature
    const generatedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    if (generatedSignature !== razorpaySignature) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment signature'
      });
    }

    // Find and update order
    const order = await Order.findOne({ razorpayOrderId });
    
    if (!order) {
      throw new Error('Order not found');
    }

    // Create iCarry shipment
    const shipmentPayload = {
      pickup_address_id: "38149",
      return_address_id: "",
      rto_address_id: "",
      client_order_id: order.orderId,
      courier_id: 79,
      consignee: {
        name: order.shippingAddress?.name || 'Customer',
        mobile: order.shippingAddress?.phone || '',
        alt_mobile: "",
        address: order.shippingAddress?.address || '',
        city: order.shippingAddress?.city || '',
        pincode: order.shippingAddress?.pincode || '',
        state: order.shippingAddress?.state || '',
        country_code: order.shippingAddress?.country || "IN"
      },
      parcel: {
        type: "Prepaid",
        value: Math.round(order.totalAmount).toString(),
        currency: "INR",
        contents: "Melmons Products",
        weight: {
          weight: 999,
          unit: "gm"
        },
        dimensions: {
          length: 10,
          breadth: 10,
          height: 25,
          unit: "cm"
        },
        items: [
          {
            name: "Melmons Products",
            pid: order.orderId,
            price: Math.round(order.totalAmount),
            quantity: order.items.reduce((total, item) => total + item.quantity, 0)
          }
        ]
      }
    };

    console.log('Shipping Payload:', JSON.stringify(shipmentPayload, null, 2));

    // Create shipment
    try {
      const shipmentResponse = await makeIcarryRequest('api_add_shipment_surface', shipmentPayload);
      console.log('Shipment Response:', shipmentResponse);
      
      if (shipmentResponse.success) {
        // Update order with payment and shipping details
        order.status = 'processing';
        order.paymentStatus = 'completed';
        order.razorpayPaymentId = razorpayPaymentId;
        order.shipping = {
          shipmentId: shipmentResponse.shipment_id,
          trackingNumber: shipmentResponse.tracking_number,
          courier: shipmentResponse.courier_name,
          status: 'created'
        };
        await order.save();
      }
    } catch (shipError) {
      console.error('Shipping creation error:', shipError);
    }

    // Return success response
    res.json({
      success: true,
      message: 'Payment verified successfully',
      order: {
        id: order._id,
        orderId: order.orderId,
        status: order.status,
        amount: order.totalAmount,
        paymentId: razorpayPaymentId,
        shipping: order.shipping || null
      }
    });

  } catch (error) {
    console.error('Payment Verification Error:', error);
    res.status(500).json({
      success: false,
      message: 'Payment verification failed',
      error: error.message
    });
  }
};


exports.getUserOrders = async (req, res) => {
  try {
    const userId = req.user.userId;
    console.log('getUserOrders called with userId:', userId);
    console.log('User role:', req.user.role);
    
    // Find all orders for the user and populate product details
    const orders = await Order.find({ userId })
      .populate('items.productId')
      .sort({ createdAt: -1 });

    // Transform orders to match frontend structure
    const formattedOrders = orders.map(order => {
      const orderObj = order.toObject();
      
      return {
        orderId: orderObj.orderId,
        orderDate: orderObj.createdAt,
        totalAmount: orderObj.totalAmount,
        status: orderObj.status,
        paymentStatus: orderObj.paymentStatus,
        paymentMethod: orderObj.paymentMethod,
        paymentDetails: {
          razorpayOrderId: orderObj.razorpayOrderId,
          razorpayPaymentId: orderObj.razorpayPaymentId
        },
        shippingAddress: orderObj.shippingAddress,
        items: orderObj.items.map(item => {
          const product = item.productId;
          const variation = product?.variations?.find(
            v => v._id.toString() === item.variationId.toString()
          );
          
          return {
            quantity: item.quantity,
            price: item.price,
            product: variation ? {
              id: product._id,
              variationId: item.variationId,
              name: variation.name,
              volume: variation.volume,
              fragrance: variation.fragrance,
              imageUrl: variation.imageUrls?.[0] || null
            } : {
              id: product._id,
              variationId: item.variationId,
              name: product.name || 'Product Unavailable',
              imageUrl: null
            }
          };
        }),
        lastUpdated: orderObj.updatedAt
      };
    });

    res.json({
      success: true,
      count: formattedOrders.length,
      orders: formattedOrders
    });

  } catch (error) {
    console.error('Error fetching user orders:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch orders',
      error: error.message
    });
  }
};


//-------------------------------------------------Icarry Controllers End-----------------------------------------------

const getIcarryToken = async () => {
  try {
    const response = await axios.post(`${ICARRY_BASE_URL}/api_login`, {
      username: process.env.ICARRY_USERNAME,
      key: process.env.ICARRY_API_KEY
    });

    if (response.data.success) {
      API_TOKEN = response.data.api_token;
      return API_TOKEN;
    }
    throw new Error('Failed to get iCarry API token');
  } catch (error) {
    console.error('iCarry login error:', error);
    throw error;
  }
};

// Utility function to make API calls with automatic token refresh
const makeIcarryRequest = async (endpoint, data, retryCount = 0) => {
  try {
    if (!API_TOKEN) {
      API_TOKEN = await getIcarryToken();
    }

    const response = await axios.post(
      `${ICARRY_BASE_URL}/${endpoint}&api_token=${API_TOKEN}`,
      data
    );

    return response.data;
  } catch (error) {
    // Check if error is due to invalid token
    if (
      retryCount === 0 &&
      error.response?.data?.success === 0 &&
      error.response?.data?.error?.includes('api_token is expired / invalid')
    ) {
      // Get new token and retry the request once
      API_TOKEN = await getIcarryToken();
      return makeIcarryRequest(endpoint, data, retryCount + 1);
    }
    throw error;
  }
};

// Modified API endpoints using the utility function
exports.getShippingEstimate = async (req, res) => {
  try {
    const response = await makeIcarryRequest('api_get_estimate', {
      length: req.body.length,
      breadth: req.body.breadth,
      height: req.body.height,
      weight: req.body.weight,
      destination_pincode: req.body.destination_pincode,
      origin_pincode: req.body.origin_pincode,
      destination_country_code: req.body.destination_country_code || 'IN',
      origin_country_code: req.body.origin_country_code || 'IN',
      shipment_mode: req.body.shipment_mode,
      shipment_type: req.body.shipment_type,
      shipment_value: req.body.shipment_value
    });
    res.json(response);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.createShipment = async (req, res) => {
  try {
    const shipmentType = req.body.shipment_mode === 'S' ? 'surface' : 'air';
    const response = await makeIcarryRequest(`api_add_shipment_${shipmentType}`, {
      pickup_address_id: req.body.pickup_address_id,
      return_address_id: req.body.return_address_id,
      client_order_id: req.body.client_order_id,
      save_only: 1,
      courier_id: req.body.courier_id,
      consignee: {
        name: req.body.consignee.name,
        mobile: req.body.consignee.mobile,
        address: req.body.consignee.address,
        city: req.body.consignee.city,
        pincode: req.body.consignee.pincode,
        state: req.body.consignee.state,
        country_code: req.body.consignee.country_code || 'IN'
      },
      parcel: {
        type: req.body.parcel.type,
        value: req.body.parcel.value,
        currency: req.body.parcel.currency || 'INR',
        contents: req.body.parcel.contents,
        dimensions: req.body.parcel.dimensions,
        weight: req.body.parcel.weight
      }
    });
    res.json(response);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.trackShipment = async (req, res) => {
  try {
    const response = await makeIcarryRequest('api_track_shipment', {
      shipment_id: req.params.shipment_id
    });
    res.json(response);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.cancelShipment = async (req, res) => {
  try {
    const response = await makeIcarryRequest('api_cancel_shipment', {
      shipment_id: req.params.shipment_id
    });
    res.json(response);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.checkPincode = async (req, res) => {
  try {
    const response = await makeIcarryRequest('api_check_pincode', {
      pincode: req.params.pincode
    });
    res.json(response);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.addPickupAddress = async (req, res) => {
  try {
    const response = await makeIcarryRequest('api_add_pickup_address', {
      nickname: req.body.nickname,
      name: req.body.name,
      email: req.body.email,
      phone: req.body.phone,
      alt_phone: req.body.alt_phone,
      street1: req.body.street1,
      street2: req.body.street2,
      locality: req.body.locality,
      city: req.body.city,
      pincode: req.body.pincode,
      zone_id: req.body.zone_id,
      country_id: req.body.country_id || '99'
    });
    res.json(response);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
//----------------------------------------------- User Controllers------------------------------------------------
exports.signUp = async (req, res) => {
  const { username, mobileNumber, password, role } = req.body;

  try {
    // Validate inputs
    if (!mobileNumber || !password) {
      return res.status(400).json({
        success: false,
        message: 'Mobile number and password are required'
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long'
      });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ mobileNumber });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'User with this mobile number already exists'
      });
    }

    // Create new user
    const newUser = new User({
      username: username || mobileNumber,
      mobileNumber,
      password,
      role: role || 'user'
    });

    await newUser.save();

    // Generate JWT token
    const token = jwt.sign(
      { userId: newUser._id, role: newUser.role },
      process.env.JWT_SECRET_KEY,
      { expiresIn: '7d' }
    );

    // Update last login
    newUser.lastLoginAt = new Date();
    await newUser.save();

    res.status(201).json({
      success: true,
      token,
      user: {
        _id: newUser._id,
        mobileNumber: newUser.mobileNumber,
        username: newUser.username,
        role: newUser.role
      }
    });
  } catch (error) {
    console.error('Sign up error:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

exports.signIn = async (req, res) => {
  const { mobileNumber, password } = req.body;

  try {
    console.log('Sign in attempt:', { mobileNumber, passwordLength: password?.length });

    // Validate inputs
    if (!mobileNumber || !password) {
      return res.status(400).json({
        success: false,
        message: 'Mobile number and password are required'
      });
    }

    // Find user by mobile number
    const user = await User.findOne({ mobileNumber });
    console.log('User found:', !!user, 'Has password:', !!user?.password);

    // Check if user exists
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid mobile number or password'
      });
    }

    // Check if user has password set
    if (!user.password) {
      return res.status(401).json({
        success: false,
        message: 'This account was created with OTP. Please sign up with a password or contact support.'
      });
    }

    // Compare password
    const isMatch = await user.comparePassword(password);
    console.log('Password match:', isMatch);

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid mobile number or password'
      });
    }

    // Generate JWT token (valid for 7 days)
    const token = jwt.sign(
      { userId: user._id, role: user.role },
      process.env.JWT_SECRET_KEY,
      { expiresIn: '7d' }
    );

    // Update last login
    user.lastLoginAt = new Date();
    await user.save();

    res.json({
      success: true,
      token,
      user: {
        _id: user._id,
        mobileNumber: user.mobileNumber,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Sign in error:', error.message, error.stack);
    res.status(500).json({
      success: false,
      message: 'Server error: ' + error.message
    });
  }
};

// Unified Sign In / Sign Up endpoint
// If user exists and password matches, login
// If user doesn't exist, create account then login
exports.signInOrSignUp = async (req, res) => {
  const { mobileNumber, password, username } = req.body;

  try {
    console.log('Sign In/Up attempt:', { mobileNumber, passwordLength: password?.length, username });

    // Validate inputs
    if (!mobileNumber || !password) {
      return res.status(400).json({
        success: false,
        message: 'Mobile number and password are required'
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long'
      });
    }

    // Find user by mobile number
    let user = await User.findOne({ mobileNumber });
    let isNewUser = false;

    if (user) {
      // User exists - verify password and login
      console.log('User exists, attempting login');

      // Check if user has password set
      if (!user.password) {
        return res.status(401).json({
          success: false,
          message: 'This account was created with OTP. Please use OTP login or contact support.'
        });
      }

      // Compare password
      const isMatch = await user.comparePassword(password);
      console.log('Password match:', isMatch);

      if (!isMatch) {
        return res.status(401).json({
          success: false,
          message: 'Invalid mobile number or password'
        });
      }

      // Login successful - this is an existing user
      console.log('Login successful for existing user');
      isNewUser = false;
    } else {
      // User doesn't exist - create new account
      console.log('User does not exist, creating new account');

      user = new User({
        username: username || mobileNumber,
        mobileNumber,
        password,
        role: 'user'
      });

      await user.save();
      console.log('New user created successfully');
      isNewUser = true; // Mark as new user
    }

    // Generate JWT token (valid for 7 days)
    const token = jwt.sign(
      { userId: user._id, role: user.role },
      process.env.JWT_SECRET_KEY,
      { expiresIn: '7d' }
    );

    // Update last login
    user.lastLoginAt = new Date();
    await user.save();

    res.json({
      success: true,
      message: isNewUser ? 'Account created and logged in successfully' : 'Logged in successfully',
      token,
      isNewUser,
      user: {
        _id: user._id,
        mobileNumber: user.mobileNumber,
        username: user.username,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Sign In/Up error:', error.message, error.stack);
    res.status(500).json({
      success: false,
      message: 'Server error: ' + error.message
    });
  }
};

// Product Controllers
exports.getAllProducts = async (req, res) => {
  try {
    const products = await Product.find();
    res.json(products);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getProductById = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found' });
    res.json(product);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.createProduct = async (req, res) => {
  try {
    const { category, baseDescription, variations } = req.body;

    // Basic validation
    if (!category || !baseDescription || !variations || !Array.isArray(variations) || variations.length === 0) {
      return res.status(400).json({ 
        message: 'Missing required fields or invalid variations array' 
      });
    }

    // Validate category
    if (!Object.values(CATEGORIES).includes(category)) {
      return res.status(400).json({ 
        message: 'Invalid category' 
      });
    }

    // Validate variations
    for (const variation of variations) {
      // Check required fields
      if (!variation.name || !variation.description || !variation.price || 
          !variation.stock || !variation.volume || !variation.imageUrls || 
          !variation.quantity) {
        return res.status(400).json({ 
          message: 'Missing required fields in variation' 
        });
      }

      // Validate volume
      if (!Object.values(VOLUMES).includes(variation.volume)) {
        return res.status(400).json({ 
          message: `Invalid volume: ${variation.volume}` 
        });
      }

      // Validate fragrance if provided
      if (variation.fragrance && !Object.values(FRAGRANCES).includes(variation.fragrance)) {
        return res.status(400).json({ 
          message: `Invalid fragrance: ${variation.fragrance}` 
        });
      }

      // Validate numeric fields
      if (variation.price < 0 || variation.stock < 0 || variation.quantity < 1) {
        return res.status(400).json({ 
          message: 'Invalid numeric values in variation' 
        });
      }

      // Validate discount if provided
      if (variation.discount && variation.discount < 0) {
        return res.status(400).json({ 
          message: 'Discount cannot be negative' 
        });
      }
    }

    // Create product with variations
    const product = new Product({
      category,
      baseDescription,
      variations
    });

    // Save the product
    const savedProduct = await product.save();

    res.status(201).json({
      message: 'Product created successfully',
      product: savedProduct
    });

  } catch (error) {
    if (error.name === 'ValidationError') {
      const validationErrors = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({ 
        message: 'Validation failed', 
        errors: validationErrors 
      });
    }
    console.error('Error creating product:', error);
    res.status(500).json({ 
      message: 'An error occurred while creating the product' 
    });
  }
};


exports.updateProduct = async (req, res) => {
  try {
    const updatedProduct = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true });
    res.json(updatedProduct);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    await Product.findByIdAndDelete(req.params.id);
    res.json({ message: 'Product deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Order Controllers
exports.createOrder = async (req, res) => {
  const order = new Order(req.body);
  try {
    const newOrder = await order.save();
    res.status(201).json(newOrder);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.createOrderCOD = async (req, res) => {
  try {
    const { items, shippingAddress, totalAmount, couponCode } = req.body;
    const userId = req.user?.userId;

    // Log incoming request
    console.log('Creating new COD order:', {
      userId,
      items,
      shippingAddress,
      totalAmount,
      couponCode
    });

    // Validate user authentication
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required'
      });
    }

    // Validate items
    if (!validateItems(items)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid items data. Each item must have productId, valid quantity, and price.'
      });
    }

    // Validate shipping address
    if (!validateShippingAddress(shippingAddress)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or incomplete shipping address'
      });
    }

    // Validate total amount and COD limit
    if (!totalAmount || isNaN(totalAmount) || totalAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid total amount'
      });
    }

    // Check COD limit (₹10,000 as per your frontend)
    if (totalAmount > 10000) {
      return res.status(400).json({
        success: false,
        message: 'Amount exceeds COD limit of ₹10,000'
      });
    }

    // Create order
    const order = new Order({
      userId,
      orderId: `ORD${Date.now()}`,
      items: items.map(item => ({
        productId: item.productId,
        variationId: item.variationId,
        quantity: item.quantity,
        price: item.price
      })),
      totalAmount,
      shippingAddress,
      status: 'pending',
      paymentStatus: 'pending',
      paymentMethod: 'cod',
      couponCode
    });

    // Save order
    await order.save();

    // Create shipment if using a shipping service
    try {
      const shipmentPayload = {
        pickup_address_id: "38149",
        client_order_id: order.orderId,
        courier_id: 79,
        consignee: {
          name: shippingAddress.name,
          mobile: shippingAddress.phone,
          address: shippingAddress.street,
          city: shippingAddress.city,
          pincode: shippingAddress.pincode,
          state: shippingAddress.state,
          country_code: "IN"
        },
        parcel: {
          type: "COD",
          value: Math.round(totalAmount).toString(),
          currency: "INR",
          contents: "Order Contents",
          weight: {
            weight: 999,
            unit: "gm"
          },
          dimensions: {
            length: 10,
            breadth: 10,
            height: 25,
            unit: "cm"
          },
          items: [
            {
              name: "Product",
              pid: order.orderId,
              price: Math.round(totalAmount),
              quantity: items.reduce((total, item) => total + item.quantity, 0)
            }
          ]
        }
      };

      const shipmentResponse = await makeIcarryRequest('api_add_shipment_surface', shipmentPayload);
      if (shipmentResponse.success) {
        order.shipping = {
          shipmentId: shipmentResponse.shipment_id,
          trackingNumber: shipmentResponse.tracking_number,
          courier: shipmentResponse.courier_name,
          status: 'created'
        };
        await order.save();
      }
    } catch (shipError) {
      console.error('Shipping creation error:', shipError);
      // Don't fail the order if shipping creation fails
    }

    // Send order confirmation (you can implement email/SMS notifications here)

    res.status(201).json({
      success: true,
      message: 'Order created successfully',
      orderId: order._id,
      order: {
        orderId: order.orderId,
        status: order.status,
        totalAmount: order.totalAmount,
        shippingAddress: order.shippingAddress,
        items: order.items,
        shipping: order.shipping || null
      }
    });

  } catch (error) {
    console.error('Order Creation Error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create order',
      error: error.message
    });
  }
};

exports.getOrderById = async (req, res) => {
  try {
    let order = await Order.findOne({ orderId: req.params.id })
      .populate({
        path: 'items.productId',
        select: 'name variations'
      });
    
    if (!order && mongoose.Types.ObjectId.isValid(req.params.id)) {
      order = await Order.findById(req.params.id)
        .populate({
          path: 'items.productId',
          select: 'name variations'
        });
    }

    if (!order) {
      return res.status(404).json({ 
        success: false, 
        message: 'Order not found' 
      });
    }

    res.json({
      success: true,
      order
    });
  } catch (error) {
    console.error('Get order error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error fetching order details',
      error: error.message 
    });
  }
};

exports.getAllOrders = async (req, res) => {
  try {
    const userId = req.user?.userId;
    
    // Verify user exists in request
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required'
      });
    }
    
    // If admin role, get all orders
    if (req.user?.role === 'admin') {
      const orders = await Order.find()
        .populate('items.productId')
        .sort({ createdAt: -1 });
        
      return res.json({
        success: true,
        count: orders.length,
        orders
      });
    }
    
    // For regular users, only get their orders
    const orders = await Order.find({ userId })
      .populate('items.productId')
      .sort({ createdAt: -1 });
      
    res.json({
      success: true,
      count: orders.length,
      orders
    });
    
  } catch (error) {
    console.error('Error fetching orders:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch orders',
      error: error.message
    });
  }
};

exports.getAllOrdersAdmin = async (req, res) => {
  try {
    // Get all orders
    const orders = await Order.find()
      .populate('items.productId')
      .sort({ createdAt: -1 });
      
    return res.json({
      success: true,
      count: orders.length,
      orders
    });
  } catch (error) {
    console.error('Error fetching orders:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch orders',
      error: error.message
    });
  }
};

exports.updateOrderStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const orderId = req.params.id;

    // Update status in your database
    const updatedOrder = await Order.findByIdAndUpdate(
      orderId,
      { status },
      { new: true }
    );

    // Update status in Gokwik
    await updateOrderStatus({
      body: { orderId: updatedOrder.orderId, status }
    });

    res.json(updatedOrder);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

exports.confirmOrderPayment = async (req, res) => {
  try {
    const orderId = req.params.orderId;

    // Find the order
    const order = await Order.findById(orderId);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    // Check if order is COD
    if (order.paymentMethod !== 'cod') {
      return res.status(400).json({
        success: false,
        message: 'Only COD orders can be manually confirmed'
      });
    }

    // Check if already confirmed
    if (order.paymentStatus === 'completed') {
      return res.status(400).json({
        success: false,
        message: 'Payment already confirmed'
      });
    }

    // Update payment status to completed
    order.paymentStatus = 'completed';
    order.updatedAt = new Date();
    await order.save();

    res.json({
      success: true,
      message: 'Payment confirmed successfully',
      order
    });
  } catch (error) {
    console.error('Error confirming payment:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to confirm payment',
      error: error.message
    });
  }
};

// Gokwik Controllers
exports.createGokwikOrder = async (req, res) => {
  try {
    // Dummy data for Gokwik API
    const gokwikOrderData = {
      request_id: "24a397e5-4186-4bb7-58a1-e6516cc62a58",
      order: {
        id: "425714030",
        cart_id: "CC_425714030",
        status: "pending",
        subtotal: 800.50,
        total_line_items: 1,
        total_line_items_quantity: 1,
        total_tax: 160.50,
        total_shipping: 50.0,
        total_discount: 100,
        total: 910.50,
        promo_code: "TEST",
        source: "organic",
        payment_details: {
          method_id: "cod"
        },
        billing_address: {
          first_name: "Tester",
          last_name: "One",
          company: "Test",
          address_1: "Test Two House, Test Two Street,",
          address_2: "Test Colony",
          city: "AHMEDABAD",
          state: "GA",
          postcode: "380026",
          country: "IN",
          email: "tester@testing.com",
          phone: "9885474854"
        },
        shipping_address: {
          first_name: "Tester",
          last_name: "One",
          company: "Test",
          address_1: "Test Two House, Test Two Street,",
          address_2: "Test Colony",
          city: "AHMEDABAD",
          state: "GA",
          postcode: "380026",
          country: "IN",
          email: "tester@testing.com",
          phone: "9885474854"
        },
        customer_ip: "103.62.80.57",
        customer_user_agent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.16; rv:86.0) Gecko/20100101 Firefox/86.0",
        line_items: [
          {
            product_id: "15",
            line_item_id: "G36543F",
            variant_id: "G36543F",
            product: {
              weight: "300g"
            },
            name: "Beanie",
            sku: "W-BEANIE-BLACK",
            price: 1000,
            quantity: 1,
            subtotal: 800.00,
            total: 800.00,
            tax: 0.00,
            product_url: "",
            product_thumbnail_url: ""
          }
        ]
      }
    };

    // Log the request body
    console.log('Gokwik Order Request Body:', JSON.stringify(gokwikOrderData, null, 2));

    // Log the app ID and secret (be cautious with logging sensitive information)
    console.log('Gokwik App ID:', process.env.GOKWIK_APP_ID);
    console.log('Gokwik App Secret:', process.env.GOKWIK_APP_SECRET);

    // Call Gokwik API
    const gokwikResponse = await axios.post('https://sandbox.gokwik.co/v1/order/create', gokwikOrderData, {
      headers: {
        'appid': process.env.GOKWIK_APP_ID,
        'appsecret': process.env.GOKWIK_APP_SECRET,
        'Content-Type': 'application/json'
      }
    });

    // For testing purposes, we're not saving to our database
    // But we'll still return a response similar to what we'd do in production
    res.status(201).json({
      message: 'Order created successfully',
      gokwikOrder: gokwikResponse.data
    });
  } catch (error) {
    console.error('Error creating Gokwik order:', error);
    res.status(400).json({ message: error.response?.data?.message || error.message || 'Failed to create order' });
  }
};

// Image Upload Controller
exports.imageupload = async (req, res, next) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: "No files uploaded" });
    }

    const imagekit = new ImageKit({
      publicKey: `${process.env.publicKey}`,
      privateKey: `${process.env.privateKey}`,
      urlEndpoint: `${process.env.urlEndpoint}`,
    });

    // Use `Promise.all` to upload multiple images concurrently
    const uploadPromises = req.files.map((file) => {
      const imageData = file.buffer.toString("base64");
      return imagekit.upload({
        file: imageData,
        fileName: file.originalname,
      });
    });

    // Wait for all uploads to complete
    const uploadResults = await Promise.all(uploadPromises);

    // Collect ImageKit URLs from the results
    const filenames = uploadResults.map((result) => result.url);

    // Respond with uploaded filenames or other relevant data
    return res.status(200).json({ filenames });
  } catch (error) {
    console.error(error);
    return res
      .status(500)
      .json({ error: "An error occurred while uploading the images" });
  }
};


    //----------------------------------------------- OTP Controllers------------------------------------------------

 // Helper function to generate JWT token
const generateToken = (userId, role) => {
  return jwt.sign(
    { userId, role },
    process.env.JWT_SECRET_KEY,
    { expiresIn: '7d' } // Token expires in 7 days
  );
};

// Send OTP for login/signup
exports.sendLoginOTP = async (req, res) => {
  try {
    const { mobileNumber } = req.body;

    // Validate mobile number
    if (!mobileNumber || !/^[1-9]\d{9}$/.test(mobileNumber)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid mobile number format. Must be 10 digits without country code'
      });
    }

    // Format number for 2Factor API
    const formattedNumber = `+91${mobileNumber}`;

    // Send OTP via 2Factor API
    const response = await axios.get(
      `${TWO_FACTOR_BASE_URL}/${TWO_FACTOR_API_KEY}/SMS/${formattedNumber}/AUTOGEN3/OTP1`
    );

    if (response.data.Status === 'Success') {
      // Find or create user
      let user = await User.findOne({ mobileNumber });
      
      if (!user) {
        // Create new user if doesn't exist
        user = new User({
          mobileNumber,
          role: 'user'
        });
      }

      // Update OTP session details
      user.otpSessionId = response.data.Details;
      user.otpCreatedAt = new Date();
      await user.save();

      res.json({
        success: true,
        message: 'OTP sent successfully',
        isNewUser: !user.isPhoneVerified
      });
    } else {
      throw new Error('Failed to send OTP');
    }
  } catch (error) {
    console.error('Error sending login OTP:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to send OTP',
      error: error.message
    });
  }
};

// Verify OTP and complete login/signup
exports.verifyLoginOTP = async (req, res) => {
  try {
    const { mobileNumber, otp } = req.body;

    // Validate inputs
    if (!mobileNumber || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Mobile number and OTP are required'
      });
    }

    // Find user
    const user = await User.findOne({ mobileNumber });
    if (!user || !user.otpSessionId) {
      return res.status(400).json({
        success: false,
        message: 'No active OTP session found'
      });
    }

    // Check OTP expiration (5 minutes)
    const otpAge = (new Date() - user.otpCreatedAt) / 1000 / 60;
    if (otpAge > 5) {
      return res.status(400).json({
        success: false,
        message: 'OTP has expired'
      });
    }

    // Verify OTP with 2Factor
    const response = await axios.get(
      `${TWO_FACTOR_BASE_URL}/${TWO_FACTOR_API_KEY}/SMS/VERIFY/${user.otpSessionId}/${otp}`
    );

    if (response.data.Status === 'Success') {
      // Update user details
      user.isPhoneVerified = true;
      user.lastLoginAt = new Date();
      user.otpSessionId = null;
      user.otpCreatedAt = null;
      await user.save();

      // Generate JWT token
      const token = generateToken(user._id, user.role);

      res.json({
        success: true,
        message: 'Login successful',
        token,
        user: {
          _id: user._id,
          mobileNumber: user.mobileNumber,
          username: user.username,
          email: user.email,
          role: user.role
        }
      });
    } else {
      res.status(400).json({
        success: false,
        message: 'Invalid OTP'
      });
    }
  } catch (error) {
    console.error('Error verifying login OTP:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to verify OTP',
      error: error.message
    });
  }
};

// Update user profile
exports.updateProfile = async (req, res) => {
  try {
    const { username, email, address, city, state, postcode } = req.body;
    const userId = req.user.userId; // From auth middleware

    // Validate email format if provided
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid email format'
      });
    }

    // Check for unique username and email
    if (username) {
      const existingUsername = await User.findOne({ 
        username, 
        _id: { $ne: userId } 
      });
      if (existingUsername) {
        return res.status(400).json({
          success: false,
          message: 'Username already taken'
        });
      }
    }

    if (email) {
      const existingEmail = await User.findOne({ 
        email, 
        _id: { $ne: userId } 
      });
      if (existingEmail) {
        return res.status(400).json({
          success: false,
          message: 'Email already registered'
        });
      }
    }

    // Update user profile
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      {
        $set: {
          ...(username && { username }),
          ...(email && { email }),
          ...(address && { address }),
          ...(city && { city }),
          ...(state && { state }),
          ...(postcode && { postcode })
        }
      },
      { new: true, runValidators: true }
    );

    res.json({
      success: true,
      message: 'Profile updated successfully',
      user: {
        _id: updatedUser._id,
        mobileNumber: updatedUser.mobileNumber,
        username: updatedUser.username,
        email: updatedUser.email,
        role: updatedUser.role,
        address: updatedUser.address,
        city: updatedUser.city,
        state: updatedUser.state,
        postcode: updatedUser.postcode
      }
    });
  } catch (error) {
    console.error('Error updating profile:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update profile',
      error: error.message
    });
  }
};


//Address Controller

exports.getUserAddresses = async (req, res) => {
  try {
    const userId = req.user.userId;
    const addresses = await Address.find({ userId })
      .sort({ isDefault: -1, createdAt: -1 });
    
    res.json({
      success: true,
      addresses
    });
  } catch (error) {
    console.error('Error fetching addresses:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch addresses',
      error: error.message
    });
  }
};

// Add new address
exports.addAddress = async (req, res) => {
  try {
    const userId = req.user.userId;
    const {
      type,
      fullName,
      phone,
      email,
      address1,
      address2,
      city,
      state,
      pincode,
      isDefault
    } = req.body;

    // If this is the first address or isDefault is true
    const addressCount = await Address.countDocuments({ userId });
    const shouldBeDefault = addressCount === 0 || isDefault;

    // If this address is being set as default, remove default from other addresses
    if (shouldBeDefault) {
      await Address.updateMany(
        { userId },
        { $set: { isDefault: false } }
      );
    }

    const address = new Address({
      userId,
      type,
      fullName,
      phone,
      email,
      address1,
      address2,
      city,
      state,
      pincode,
      isDefault: shouldBeDefault
    });

    await address.save();

    res.status(201).json({
      success: true,
      message: 'Address added successfully',
      address
    });
  } catch (error) {
    console.error('Error adding address:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to add address',
      error: error.message
    });
  }
};

// Update address
exports.updateAddress = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;
    const updateData = req.body;

    // If setting as default, remove default from other addresses
    if (updateData.isDefault) {
      await Address.updateMany(
        { userId, _id: { $ne: id } },
        { $set: { isDefault: false } }
      );
    }

    const address = await Address.findOneAndUpdate(
      { _id: id, userId },
      updateData,
      { new: true, runValidators: true }
    );

    if (!address) {
      return res.status(404).json({
        success: false,
        message: 'Address not found'
      });
    }

    res.json({
      success: true,
      message: 'Address updated successfully',
      address
    });
  } catch (error) {
    console.error('Error updating address:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update address',
      error: error.message
    });
  }
};

// Delete address
exports.deleteAddress = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;

    const address = await Address.findOneAndDelete({ _id: id, userId });

    if (!address) {
      return res.status(404).json({
        success: false,
        message: 'Address not found'
      });
    }

    // If deleted address was default and other addresses exist,
    // make the most recent one default
    if (address.isDefault) {
      const nextAddress = await Address.findOne({ userId })
        .sort({ createdAt: -1 });
      
      if (nextAddress) {
        nextAddress.isDefault = true;
        await nextAddress.save();
      }
    }

    res.json({
      success: true,
      message: 'Address deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting address:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete address',
      error: error.message
    });
  }
};


// Add a review
exports.addReview = async (req, res) => {
  try {
    const { productId, rating, comment, image } = req.body;
    const userId = req.user.userId;

    // Validate required fields
    if (!productId || !rating || !comment) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields'
      });
    }

    // Get product category
    const product = await Product.findById(productId);
    if (!product) {
      return res.status(400).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Validate ObjectId
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product ID'
      });
    }

    // Validate rating
    if (rating < 1 || rating > 5) {
      return res.status(400).json({
        success: false,
        message: 'Rating must be between 1 and 5'
      });
    }

    // Validate comment length
    if (comment.length > 500) {
      return res.status(400).json({
        success: false,
        message: 'Comment must not exceed 500 characters'
      });
    }

    // Check if user has already reviewed this product
    const existingReview = await Review.findOne({ userId, productId });
    if (existingReview) {
      return res.status(400).json({
        success: false,
        message: 'You have already reviewed this product'
      });
    }

    // Create new review with product category
    const review = new Review({
      userId,
      productId,
      productCategory: product.category,
      rating,
      comment,
      image: image || null
    });

    // Save review
    const savedReview = await review.save();

    // Return success response
    res.status(201).json({
      success: true,
      message: 'Review added successfully',
      review: savedReview
    });

  } catch (error) {
    console.error('Review creation error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to add review',
      error: error.message
    });
  }
};

// Get reviews for a product
exports.getProductReviews = async (req, res) => {
  try {
    const { productId } = req.params;

    // First, get the product to know its category
    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Find reviews specific to this product
    const productSpecificReviews = await Review.find({ productId })
      .populate('userId', '_id')
      .sort('-createdAt');

    // Find category-specific reviews (excluding this product's reviews)
    const categoryReviews = await Review.find({
      productId: { $ne: productId },
      'productCategory': product.category
    })
      .populate('userId', '_id')
      .sort('-createdAt')
      .limit(10); // Limit to 10 additional category reviews

    // Combine both sets of reviews
    const allReviews = [...productSpecificReviews, ...categoryReviews];

    // Get unique user IDs from all reviews
    const userIds = allReviews.map(review => review.userId._id);

    // Find default addresses for these users
    const userAddresses = await Address.find({
      userId: { $in: userIds },
      isDefault: true
    });

    // Create a map of userId to user's name
    const userNameMap = new Map(
      userAddresses.map(addr => [addr.userId.toString(), addr.fullName])
    );

    // Enhance reviews with user names and product category
    const enhancedReviews = allReviews.map(review => {
      const reviewObj = review.toObject();
      const userName = userNameMap.get(reviewObj.userId._id.toString()) || 'Anonymous';
      
      return {
        ...reviewObj,
        userName,
        isProductSpecific: reviewObj.productId.toString() === productId
      };
    });

    // Calculate statistics
    const totalReviews = enhancedReviews.length;
    const averageRating = totalReviews > 0
      ? enhancedReviews.reduce((acc, review) => acc + review.rating, 0) / totalReviews
      : 0;

    res.json({
      success: true,
      reviews: enhancedReviews,
      stats: {
        totalReviews,
        averageRating: Number(averageRating.toFixed(1)),
        productReviews: productSpecificReviews.length,
        categoryReviews: categoryReviews.length
      }
    });
  } catch (error) {
    console.error('Error fetching reviews:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch reviews',
      error: error.message
    });
  }
};

// Delete a review
exports.deleteReview = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;

    const review = await Review.findOneAndDelete({ _id: id, userId });

    if (!review) {
      return res.status(404).json({
        success: false,
        message: 'Review not found or unauthorized'
      });
    }

    res.json({
      success: true,
      message: 'Review deleted successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to delete review',
      error: error.message
    });
  }
};


// Submit contact form
exports.submitContact = async (req, res) => {
  try {
    const { fullName, email, subject, message } = req.body;

    // Create new contact entry
    const contact = new Contact({
      fullName,
      email,
      subject,
      message
    });

    // Save to database
    await contact.save();

    // Send success response
    res.status(201).json({
      success: true,
      message: 'Thank you for contacting us. We will get back to you soon.',
      contact: {
        id: contact._id,
        fullName: contact.fullName,
        email: contact.email,
        subject: contact.subject,
        status: contact.status,
        createdAt: contact.createdAt
      }
    });

  } catch (error) {
    console.error('Contact submission error:', error);
    
    // Handle validation errors
    if (error.name === 'ValidationError') {
      const validationErrors = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: validationErrors
      });
    }

    // Handle other errors
    res.status(500).json({
      success: false,
      message: 'Failed to submit contact form',
      error: error.message
    });
  }
};

// Get all contact submissions (admin only)
// Get all contact submissions
exports.getAllContacts = async (req, res) => {
  try {
    // Get all contacts, sorted by creation date
    const contacts = await Contact.find()
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      count: contacts.length,
      contacts
    });

  } catch (error) {
    console.error('Error fetching contacts:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch contacts',
      error: error.message
    });
  }
};

// Update contact status
exports.updateContactStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    // Validate status
    if (!['pending', 'responded', 'closed'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status value'
      });
    }

    // Update contact status
    const contact = await Contact.findByIdAndUpdate(
      id,
      { status },
      { new: true, runValidators: true }
    );

    if (!contact) {
      return res.status(404).json({
        success: false,
        message: 'Contact not found'
      });
    }

    res.json({
      success: true,
      message: 'Contact status updated successfully',
      contact
    });

  } catch (error) {
    console.error('Error updating contact status:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update contact status',
      error: error.message
    });
  }
};


// Create new coupon
exports.createCoupon = async (req, res) => {
  try {
    const {
      code,
      type,
      discount,
      minAmount,
      maxDiscount,
      description,
      startDate,
      endDate,
      usageLimit
    } = req.body;

    // Validate discount based on type
    if (type === 'percentage' && (discount <= 0 || discount > 100)) {
      return res.status(400).json({
        success: false,
        message: 'Percentage discount must be between 1 and 100'
      });
    }

    // Create new coupon
    const coupon = new Coupon({
      code: code.toUpperCase(),
      type,
      discount,
      minAmount,
      maxDiscount,
      description,
      startDate: startDate || Date.now(),
      endDate,
      usageLimit
    });

    await coupon.save();

    res.status(201).json({
      success: true,
      message: 'Coupon created successfully',
      coupon
    });
  } catch (error) {
    console.error('Error creating coupon:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create coupon',
      error: error.message
    });
  }
};

// Get all coupons
exports.getAllCoupons = async (req, res) => {
  try {
    const coupons = await Coupon.find()
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      count: coupons.length,
      coupons
    });
  } catch (error) {
    console.error('Error fetching coupons:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch coupons',
      error: error.message
    });
  }
};

// Get active coupons
exports.getActiveCoupons = async (req, res) => {
  try {
    const currentDate = new Date();
    const coupons = await Coupon.find({
      isActive: true,
      startDate: { $lte: currentDate },
      $or: [
        { endDate: { $gt: currentDate } },
        { endDate: null }
      ]
    }).sort({ createdAt: -1 });

    res.json({
      success: true,
      count: coupons.length,
      coupons
    });
  } catch (error) {
    console.error('Error fetching active coupons:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch active coupons',
      error: error.message
    });
  }
};

// Get coupon by code
exports.getCouponByCode = async (req, res) => {
  try {
    const { code } = req.params;
    const coupon = await Coupon.findOne({ code: code.toUpperCase() });

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: 'Coupon not found'
      });
    }

    res.json({
      success: true,
      coupon
    });
  } catch (error) {
    console.error('Error fetching coupon:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch coupon',
      error: error.message
    });
  }
};

// Update coupon
exports.updateCoupon = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    // Validate discount if type is being updated
    if (updateData.type === 'percentage' && updateData.discount > 100) {
      return res.status(400).json({
        success: false,
        message: 'Percentage discount cannot exceed 100%'
      });
    }

    const coupon = await Coupon.findByIdAndUpdate(
      id,
      { ...updateData, updatedAt: new Date() },
      { new: true, runValidators: true }
    );

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: 'Coupon not found'
      });
    }

    res.json({
      success: true,
      message: 'Coupon updated successfully',
      coupon
    });
  } catch (error) {
    console.error('Error updating coupon:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update coupon',
      error: error.message
    });
  }
};

// Delete coupon
exports.deleteCoupon = async (req, res) => {
  try {
    const { id } = req.params;
    const coupon = await Coupon.findByIdAndDelete(id);

    if (!coupon) {
      return res.status(404).json({
        success: false,
        message: 'Coupon not found'
      });
    }

    res.json({
      success: true,
      message: 'Coupon deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting coupon:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete coupon',
      error: error.message
    });
  }
};

// Validate coupon
exports.validateCoupon = async (req, res) => {
  try {
    const { code, cartTotal } = req.body;

    if (!code || !cartTotal) {
      return res.status(400).json({
        success: false,
        message: 'Coupon code and cart total are required'
      });
    }

    const coupon = await Coupon.findOne({
      code: code.toUpperCase(),
      isActive: true
    });

    if (!coupon) {
      return res.status(400).json({
        success: false,
        message: 'Invalid coupon code'
      });
    }

    // Check if coupon is expired
    const currentDate = new Date();
    if (coupon.endDate && currentDate > coupon.endDate) {
      return res.status(400).json({
        success: false,
        message: 'Coupon has expired'
      });
    }

    // Check if coupon has reached usage limit
    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
      return res.status(400).json({
        success: false,
        message: 'Coupon usage limit reached'
      });
    }

    // Check minimum amount requirement
    if (cartTotal < coupon.minAmount) {
      return res.status(400).json({
        success: false,
        message: `Minimum order amount of ₹${coupon.minAmount} required`
      });
    }

    // Calculate discount
    let discountAmount;
    if (coupon.type === 'percentage') {
      discountAmount = (cartTotal * coupon.discount) / 100;
      if (coupon.maxDiscount) {
        discountAmount = Math.min(discountAmount, coupon.maxDiscount);
      }
    } else {
      discountAmount = coupon.discount;
    }

    res.json({
      success: true,
      coupon: {
        ...coupon.toObject(),
        discountAmount: Math.round(discountAmount)
      }
    });
  } catch (error) {
    console.error('Error validating coupon:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to validate coupon',
      error: error.message
    });
  }
};

// Confirm payment by admin (for any payment method)
exports.confirmPayment = async (req, res) => {
  try {
    const { orderId } = req.params;

    console.log('\n=== Payment Confirmation Request ===');
    console.log('Order ID from URL:', orderId);

    // Find order by MongoDB _id (which is what the frontend sends)
    // orderId parameter actually contains the MongoDB _id from the frontend
    let order = await Order.findById(orderId).populate('userId', 'email username');

    // If not found by _id, try finding by custom orderId field for backward compatibility
    if (!order && !mongoose.Types.ObjectId.isValid(orderId)) {
      order = await Order.findOne({ orderId }).populate('userId', 'email username');
    }

    if (!order) {
      console.log('Error: Order not found with ID:', orderId);
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    console.log('Order found:', {
      orderId: order.orderId,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      totalAmount: order.totalAmount
    });

    // Validate payment status is pending
    if (order.paymentStatus !== 'pending') {
      console.log('Error: Invalid payment status:', order.paymentStatus);
      return res.status(400).json({
        success: false,
        message: `Cannot confirm payment. Current payment status: ${order.paymentStatus}. Only pending payments can be confirmed.`
      });
    }

    // Update order payment status
    order.paymentStatus = 'completed';
    order.paymentConfirmedAt = new Date();
    // Don't set paymentConfirmedBy since we don't have an authenticated admin user here
    // paymentConfirmedBy will remain null, indicating system confirmation

    // Also update order status to processing if still pending
    if (order.status === 'pending') {
      order.status = 'processing';
    }

    // Save updated order
    await order.save();

    console.log('Payment status updated successfully');

    // Get customer email and name
    const customerEmail = order.shippingAddress?.email || order.userId?.email;
    const customerName = order.shippingAddress?.name || order.userId?.username;

    // Send payment confirmation email
    if (customerEmail) {
      console.log('Sending payment confirmation email to:', customerEmail);
      await sendPaymentConfirmedEmail({
        customerEmail,
        customerName,
        orderId: order.orderId,
        totalAmount: order.totalAmount
      });
    } else {
      console.warn('Warning: No customer email found. Email notification skipped.');
    }

    // Prepare response
    const response = {
      success: true,
      message: 'Payment confirmed successfully',
      order: {
        orderId: order.orderId,
        _id: order._id,
        paymentStatus: order.paymentStatus,
        paymentConfirmedAt: order.paymentConfirmedAt,
        status: order.status,
        totalAmount: order.totalAmount,
        paymentMethod: order.paymentMethod,
        shippingAddress: order.shippingAddress,
        items: order.items,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt
      }
    };

    console.log('Payment confirmation completed successfully');
    console.log('==========================================\n');

    res.json(response);

  } catch (error) {
    console.error('\n=== Error Confirming Payment ===');
    console.error('Error details:', {
      message: error.message,
      stack: error.stack
    });
    console.error('================================\n');

    res.status(500).json({
      success: false,
      message: 'Failed to confirm payment',
      error: error.message
    });
  }
};

