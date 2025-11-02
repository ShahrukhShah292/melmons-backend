# Quick Setup Guide - Payment Confirmation Feature

## 🚀 Quick Start (5 Minutes)

### Step 1: Verify Installation

The implementation is already complete. Verify nodemailer is installed:

```bash
cd backend
npm list nodemailer
```

Expected output: `nodemailer@6.9.7` (or similar)

If not installed, run:
```bash
npm install nodemailer
```

---

### Step 2: Configure Email (Gmail)

#### Option A: Using Gmail (Recommended)

1. **Enable 2-Step Verification** on your Gmail account
   - Go to https://myaccount.google.com/security
   - Enable 2-Step Verification

2. **Generate App Password**
   - Go to https://myaccount.google.com/apppasswords
   - Select "Mail" as the app
   - Select "Windows Computer" as the device
   - Click "Generate"
   - Copy the 16-character password (e.g., `abcd efgh ijkl mnop`)

3. **Update .env file**

Edit `backend/.env` and replace placeholders:

```env
# Email Configuration (Gmail SMTP)
EMAIL_USER=your-actual-email@gmail.com
EMAIL_PASSWORD=abcdefghijklmnop
SUPPORT_EMAIL=support@malak.com
FRONTEND_URL=http://localhost:3000
```

**Important:**
- Use the 16-character app password, NOT your Gmail password
- Remove spaces from the app password
- EMAIL_USER should be your full Gmail address

#### Option B: Using Other Email Services

For non-Gmail services, update the transporter in `backend/utils/emailService.js`:

```javascript
// For Outlook/Hotmail
{
  service: 'hotmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD
  }
}

// For Custom SMTP
{
  host: 'smtp.yourdomain.com',
  port: 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD
  }
}
```

---

### Step 3: Test Email Configuration

Create a test file `backend/test-email.js`:

```javascript
require('dotenv').config();
const { sendPaymentConfirmedEmail } = require('./utils/emailService');

// Test email sending
const testEmail = async () => {
  try {
    console.log('Testing email configuration...\n');

    await sendPaymentConfirmedEmail({
      customerEmail: 'your-test-email@gmail.com', // Use your own email
      customerName: 'Test Customer',
      orderId: 'TEST-ORDER-123',
      totalAmount: 999.99
    });

    console.log('\nTest completed! Check your inbox.');
  } catch (error) {
    console.error('Test failed:', error.message);
  }
};

testEmail();
```

Run the test:

```bash
cd backend
node test-email.js
```

**Expected Output:**
```
Testing email configuration...

=== Payment Confirmation Email Sent Successfully ===
Message ID: <...@gmail.com>
To: your-test-email@gmail.com
Order ID: TEST-ORDER-123
Amount: ₹999.99
================================================

Test completed! Check your inbox.
```

---

### Step 4: Restart Server

```bash
cd backend
npm start
```

Or if using nodemon:
```bash
npm run dev
```

---

### Step 5: Test API Endpoint

#### Get Admin Token First

Login as admin to get JWT token:

```bash
curl -X POST http://localhost:3000/signin \
  -H 'Content-Type: application/json' \
  -d '{
    "mobileNumber": "YOUR_ADMIN_MOBILE",
    "password": "YOUR_ADMIN_PASSWORD"
  }'
```

Copy the `token` from the response.

#### Create a Test COD Order

```bash
curl -X POST http://localhost:3000/order/create-cod \
  -H 'Authorization: Bearer YOUR_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{
    "items": [{
      "productId": "PRODUCT_ID",
      "variationId": "VARIATION_ID",
      "quantity": 1,
      "price": 500
    }],
    "shippingAddress": {
      "name": "Test Customer",
      "email": "customer@example.com",
      "phone": "9876543210",
      "street": "123 Test St",
      "city": "Mumbai",
      "state": "Maharashtra",
      "pincode": "400001"
    },
    "totalAmount": 500
  }'
```

Copy the `orderId` from the response.

#### Confirm Payment

```bash
curl -X PUT http://localhost:3000/admin/orders/ORD-XXX/confirm-payment \
  -H 'Authorization: Bearer YOUR_ADMIN_TOKEN' \
  -H 'Content-Type: application/json'
```

Replace:
- `ORD-XXX` with the actual order ID
- `YOUR_ADMIN_TOKEN` with the admin JWT token

**Expected Response:**
```json
{
  "success": true,
  "message": "Payment confirmed successfully",
  "order": {
    "orderId": "ORD-1234567890-123",
    "paymentStatus": "completed",
    "paymentConfirmedAt": "2025-01-25T10:30:00.000Z",
    "status": "processing",
    "totalAmount": 500
  }
}
```

Check the customer's email inbox for the confirmation email.

---

## ✅ Verification Checklist

After setup, verify these items:

### Backend
- [ ] nodemailer installed (`npm list nodemailer`)
- [ ] .env file has EMAIL_USER configured
- [ ] .env file has EMAIL_PASSWORD configured
- [ ] Server starts without errors
- [ ] Email test script works
- [ ] Console shows email logs

### API
- [ ] Admin can login and get token
- [ ] COD order can be created
- [ ] Payment confirmation endpoint responds
- [ ] Success response includes updated order
- [ ] Error responses work (try confirming twice)

### Email
- [ ] Test email arrives in inbox
- [ ] Email has correct branding
- [ ] Order details are accurate
- [ ] Links work (if applicable)
- [ ] Email is not in spam folder

### Database
- [ ] paymentStatus updated to "completed"
- [ ] paymentConfirmedAt has timestamp
- [ ] paymentConfirmedBy has admin ID
- [ ] Order status updated to "processing"

---

## 🐛 Troubleshooting

### Email Not Sending

**Problem:** Email test fails or no email arrives

**Solutions:**
1. Check EMAIL_USER and EMAIL_PASSWORD in .env
2. Verify app password (not regular password)
3. Check Gmail 2-Step Verification is enabled
4. Look for error in server console
5. Try sending to a different email address
6. Check spam/junk folder

**Debug:**
```bash
# Check environment variables
node -e "require('dotenv').config(); console.log(process.env.EMAIL_USER)"
```

### 401 Unauthorized

**Problem:** API returns "Unauthorized"

**Solutions:**
1. Verify token is included in Authorization header
2. Check token format: `Bearer YOUR_TOKEN`
3. Ensure token hasn't expired (7-day expiry)
4. Verify user has admin role

**Debug:**
```bash
# Decode JWT to check role
node -e "console.log(require('jsonwebtoken').decode('YOUR_TOKEN'))"
```

### 404 Order Not Found

**Problem:** API returns "Order not found"

**Solutions:**
1. Verify you're using the correct orderId (e.g., ORD-XXX)
2. Check order exists: `GET /orders/:orderId`
3. Ensure orderId is not MongoDB _id

**Debug:**
```bash
# List all orders
curl http://localhost:3000/admin/orders \
  -H 'Authorization: Bearer YOUR_ADMIN_TOKEN'
```

### 400 Bad Request

**Problem:** "Only COD orders can be confirmed"

**Solutions:**
1. Verify order payment method is "cod"
2. Don't try to confirm Razorpay orders
3. Create a COD order first

**Problem:** "Payment already confirmed"

**Solutions:**
1. This is expected behavior
2. You can only confirm once
3. Check paymentStatus in database

---

## 📝 Common Use Cases

### Use Case 1: Confirm Single Order

```javascript
// Frontend code
const confirmPayment = async (orderId) => {
  const response = await fetch(
    `${API_URL}/admin/orders/${orderId}/confirm-payment`,
    {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    }
  );

  const data = await response.json();

  if (data.success) {
    alert('Payment confirmed! Customer notified via email.');
  }
};
```

### Use Case 2: Bulk Confirmation (Future)

```javascript
// Note: Not yet implemented, but planned
const confirmMultiplePayments = async (orderIds) => {
  for (const orderId of orderIds) {
    await confirmPayment(orderId);
    // Add delay to avoid rate limiting
    await new Promise(r => setTimeout(r, 1000));
  }
};
```

### Use Case 3: Check Before Confirming

```javascript
const canConfirmPayment = (order) => {
  return (
    order.paymentMethod === 'cod' &&
    order.paymentStatus === 'pending'
  );
};

// Usage
if (canConfirmPayment(order)) {
  await confirmPayment(order.orderId);
} else {
  alert('This order cannot be confirmed');
}
```

---

## 🔒 Security Best Practices

1. **Never commit .env file** - Add to .gitignore
2. **Use app passwords** - Not regular passwords
3. **Rotate credentials** - Change passwords periodically
4. **Admin access only** - Keep admin accounts secure
5. **Monitor logs** - Check for unusual activity
6. **Rate limiting** - Consider adding to prevent abuse

---

## 📊 Monitoring

### Logs to Monitor

Watch for these in server console:

**Success:**
```
=== Admin Payment Confirmation Request ===
Payment status updated successfully
Payment confirmation email sent successfully
```

**Errors:**
```
Error confirming payment: ...
Error sending payment confirmation email: ...
```

### Metrics to Track

- Number of confirmations per day
- Email delivery success rate
- Average confirmation time
- Failed confirmation attempts
- Email bounce rate

---

## 🎯 Production Deployment

Before deploying to production:

1. **Environment Variables**
   - Set EMAIL_USER in production .env
   - Set EMAIL_PASSWORD in production .env
   - Set FRONTEND_URL to production URL

2. **Email Service**
   - Consider using dedicated email service (SendGrid, AWS SES)
   - Set up email monitoring
   - Configure email templates

3. **Security**
   - Enable rate limiting
   - Add request logging
   - Monitor failed attempts
   - Set up alerts

4. **Testing**
   - Test with production email
   - Verify delivery to all email providers
   - Check spam scores
   - Test error scenarios

---

## 📚 Additional Resources

- [Nodemailer Documentation](https://nodemailer.com/about/)
- [Gmail App Passwords](https://support.google.com/accounts/answer/185833)
- [API Documentation](./PAYMENT_CONFIRMATION_API.md)
- [Implementation Summary](./IMPLEMENTATION_SUMMARY.md)

---

## ✨ You're All Set!

The payment confirmation feature is now ready to use. If you encounter any issues:

1. Check the troubleshooting section above
2. Review server console logs
3. Verify email configuration
4. Test with the provided scripts

**Need help?** Check the detailed documentation in `PAYMENT_CONFIRMATION_API.md`

---

**Last Updated:** January 25, 2025
**Version:** 1.0
