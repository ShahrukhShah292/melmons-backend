const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
const Order = require('../models/order');

const GOKWIK_BASE_URL = process.env.NODE_ENV === 'production' 
  ? 'https://api.gokwik.co' 
  : 'https://sandbox.gokwik.co';
const GOKWIK_MERCHANT_ID = process.env.GOKWIK_MERCHANT_ID;
const GOKWIK_APP_ID = process.env.GOKWIK_APP_ID;
const GOKWIK_APP_SECRET = process.env.GOKWIK_APP_SECRET;

const gokwikApiCall = async (endpoint, data) => {
  try {
    const response = await axios.post(`${GOKWIK_BASE_URL}${endpoint}`, data, {
      headers: {
        'Content-Type': 'application/json',
        'appid': GOKWIK_APP_ID,
        'appsecret': GOKWIK_APP_SECRET,
      },
    });
    return response.data;
  } catch (error) {
    console.error('Gokwik API call failed:', error.response ? error.response.data : error.message);
    throw error;
  }
};



exports.createGokwikOrder = async (req, res) => {
  try {
    const { cart, total } = req.body;
    const user = req.user; // Assuming you're attaching the user to the request in your auth middleware

    // Create order in your database
    const order = new Order({
      user: user._id,
      products: cart.map(item => ({
        product: item.product._id,
        quantity: item.quantity
      })),
      total: total,
      status: 'pending'
    });
    const savedOrder = await order.save();

    // Prepare data for Gokwik API
    const gokwikOrderData = {
      request_id: savedOrder._id.toString(),
      order: {
        id: savedOrder._id.toString(),
        cart_id: `CART_${savedOrder._id}`,
        status: 'pending',
        subtotal: total,
        total_line_items: cart.length,
        total_line_items_quantity: cart.reduce((acc, item) => acc + item.quantity, 0),
        total_tax: 0, // Assuming no tax for simplicity
        total_shipping: 0, // Assuming free shipping for simplicity
        total_discount: 0, // Assuming no discount for simplicity
        total: total,
        promo_code: '', // Assuming no promo code for simplicity
        source: 'webshop',
        payment_details: {
          method_id: 'cod' // Assuming Cash on Delivery for simplicity
        },
        billing_address: {
          first_name: user.username,
          last_name: '',
          address_1: user.address || 'Default Address',
          city: user.city || 'Default City',
          state: user.state || 'Default State',
          postcode: user.postcode || '000000',
          country: 'IN',
          email: user.email || 'default@example.com',
          phone: user.mobileNumber
        },
        shipping_address: {
          // Assuming shipping address is same as billing address for simplicity
          first_name: user.username,
          last_name: '',
          address_1: user.address || 'Default Address',
          city: user.city || 'Default City',
          state: user.state || 'Default State',
          postcode: user.postcode || '000000',
          country: 'IN',
          email: user.email || 'default@example.com',
          phone: user.mobileNumber
        },
        customer_ip: req.ip,
        customer_user_agent: req.headers['user-agent'],
        line_items: cart.map(item => ({
          product_id: item.product._id.toString(),
          variant_id: item.product._id.toString(),
          name: item.product.name,
          sku: item.product.sku || 'SKU_' + item.product._id,
          price: item.product.price,
          quantity: item.quantity,
          subtotal: item.product.price * item.quantity,
          total: item.product.price * item.quantity,
          tax: 0,
          product_url: `${req.protocol}://${req.get('host')}/products/${item.product._id}`,
          product_thumbnail_url: item.product.imageUrl || ''
        }))
      }
    };

    // Call Gokwik API
    const gokwikResponse = await axios.post('https://sandbox.gokwik.co/v1/order/create', gokwikOrderData, {
      headers: {
        'appid': process.env.GOKWIK_APP_ID,
        'appsecret': process.env.GOKWIK_APP_SECRET,
        'Content-Type': 'application/json'
      }
    });

    // Update order with Gokwik information
    savedOrder.gokwikOrderId = gokwikResponse.data.gokwik_oid;
    await savedOrder.save();

    res.status(201).json({
      message: 'Order created successfully',
      order: savedOrder,
      gokwikOrder: gokwikResponse.data
    });
  } catch (error) {
    console.error('Error creating Gokwik order:', error);
    res.status(400).json({ message: error.message });
  }
};

exports.handlePaymentNotification = async (req, res) => {
  const { request_id, gokwik_oid, moid, transaction_id } = req.body;
  
  try {
    // Verify the payment status
    const verifyResponse = await gokwikApiCall('/v1/payment/verify', {
      gokwik_oid,
      total: req.body.total // You might need to adjust this based on how Gokwik sends the data
    });

    if (verifyResponse.status === 'success') {
      // Update your order status in your database
      await Order.findOneAndUpdate(
        { gokwikOrderId: gokwik_oid },
        { status: 'paid', transactionId: transaction_id }
      );

      console.log('Payment verified and order updated:', { request_id, gokwik_oid, moid, transaction_id });
      res.status(200).json({ status: 'success' });
    } else {
      console.log('Payment verification failed:', verifyResponse);
      res.status(400).json({ status: 'failure', message: 'Payment verification failed' });
    }
  } catch (error) {
    console.error('Error handling payment notification:', error);
    res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
};

exports.updateOrderStatus = async (req, res) => {
  try {
    const { orderId, status } = req.body;
    
    const order = await Order.findOne({ orderId });
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const updateData = {
      moid: orderId,
      gokwik_oid: order.gokwikOrderId,
      order_status: status,
      type: "merchant",
    };
    
    await gokwikApiCall('/v1/order/update', updateData);
    
    // Update order status in your database
    order.status = status;
    await order.save();

    res.json({ status: 'success', message: 'Order status updated' });
  } catch (error) {
    console.error('Error updating order status:', error);
    res.status(500).json({ error: 'Failed to update order status' });
  }
};