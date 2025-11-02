# Admin Payment Confirmation API Documentation

## Overview

The Payment Confirmation API allows administrators to manually confirm Cash on Delivery (COD) payments after receiving physical payment from customers. Once confirmed, the customer receives an automated email notification.

---

## API Endpoint

### Confirm Payment

**Endpoint:** `PUT /admin/orders/:orderId/confirm-payment`

**Authentication:** Required (Admin only)

**Description:** Confirms that payment has been received for a COD order and sends a confirmation email to the customer.

---

## Request Details

### Headers

```
Authorization: Bearer <admin-jwt-token>
Content-Type: application/json
```

### URL Parameters

| Parameter | Type   | Required | Description                    |
|-----------|--------|----------|--------------------------------|
| orderId   | String | Yes      | The custom order ID (ORD-xxx)  |

### Request Body

No request body required.

---

## Response

### Success Response (200 OK)

```json
{
  "success": true,
  "message": "Payment confirmed successfully",
  "order": {
    "orderId": "ORD-1234567890-123",
    "_id": "507f1f77bcf86cd799439011",
    "paymentStatus": "completed",
    "paymentConfirmedAt": "2025-01-25T10:30:00.000Z",
    "status": "processing",
    "totalAmount": 1250.50,
    "paymentMethod": "cod",
    "shippingAddress": {
      "name": "John Doe",
      "email": "john@example.com",
      "phone": "+919876543210",
      "address": "123 Main St",
      "city": "Mumbai",
      "state": "Maharashtra",
      "pincode": "400001"
    },
    "items": [...],
    "createdAt": "2025-01-25T09:00:00.000Z",
    "updatedAt": "2025-01-25T10:30:00.000Z"
  }
}
```

### Error Responses

#### 401 Unauthorized
```json
{
  "success": false,
  "message": "Unauthorized. Admin access required."
}
```

#### 404 Not Found
```json
{
  "success": false,
  "message": "Order not found"
}
```

#### 400 Bad Request - Not a COD Order
```json
{
  "success": false,
  "message": "Payment confirmation is only available for Cash on Delivery (COD) orders. Razorpay orders are auto-verified."
}
```

#### 400 Bad Request - Already Confirmed
```json
{
  "success": false,
  "message": "Cannot confirm payment. Current payment status: completed. Only pending payments can be confirmed."
}
```

#### 500 Internal Server Error
```json
{
  "success": false,
  "message": "Failed to confirm payment",
  "error": "Error details"
}
```

---

## Implementation Details

### Database Updates

When payment is confirmed, the following fields are updated in the Order model:

1. **paymentStatus**: Changed from `pending` to `completed`
2. **paymentConfirmedAt**: Set to current timestamp
3. **paymentConfirmedBy**: Set to admin's user ID
4. **status**: Changed from `pending` to `processing` (if currently pending)

### Email Notification

An automated email is sent to the customer containing:
- Order confirmation message
- Order ID
- Payment amount
- Payment status (PAID)
- Next steps information
- Track order link

**Email Template:** Uses HTML email with Malak branding
**Email Service:** Gmail SMTP via nodemailer

---

## Usage Example

### Using JavaScript Fetch

```javascript
const confirmPayment = async (orderId, adminToken) => {
  try {
    const response = await fetch(
      `http://localhost:3000/admin/orders/${orderId}/confirm-payment`,
      {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${adminToken}`,
          'Content-Type': 'application/json'
        }
      }
    );

    const data = await response.json();

    if (data.success) {
      console.log('Payment confirmed:', data.order.orderId);
      console.log('Customer notified:', data.order.shippingAddress.email);
    } else {
      console.error('Error:', data.message);
    }

    return data;
  } catch (error) {
    console.error('Request failed:', error);
    throw error;
  }
};

// Usage
confirmPayment('ORD-1234567890-123', 'admin-jwt-token-here');
```

### Using Axios

```javascript
import axios from 'axios';

const confirmPayment = async (orderId) => {
  try {
    const response = await axios.put(
      `/admin/orders/${orderId}/confirm-payment`,
      {},
      {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      }
    );

    console.log('Payment confirmed:', response.data);
    return response.data;
  } catch (error) {
    if (error.response) {
      console.error('Error:', error.response.data.message);
    } else {
      console.error('Request failed:', error.message);
    }
    throw error;
  }
};
```

---

## Business Logic Flow

```
1. Admin clicks "Confirm Payment" button
   ↓
2. Frontend sends PUT request with order ID
   ↓
3. Backend validates:
   - User is authenticated admin
   - Order exists
   - Payment method is COD
   - Payment status is pending
   ↓
4. Update order in database:
   - Set paymentStatus = "completed"
   - Set paymentConfirmedAt = now
   - Set paymentConfirmedBy = admin ID
   - Update status to "processing"
   ↓
5. Send email notification to customer
   ↓
6. Return success response
   ↓
7. Frontend updates UI:
   - Remove "Confirm Payment" button
   - Show "Payment Confirmed" badge
   - Display success toast
   - Refresh order list
```

---

## Security Considerations

1. **Admin-Only Access**: Endpoint uses `verifyAdmin` middleware
2. **JWT Validation**: Token must be valid and not expired
3. **Order Ownership**: No ownership check needed (admin can confirm any COD order)
4. **Payment Method Validation**: Only COD orders can be manually confirmed
5. **Status Validation**: Only pending payments can be confirmed (prevents double confirmation)

---

## Email Configuration

### Required Environment Variables

Add these to your `backend/.env` file:

```env
# Email Configuration (Gmail SMTP)
EMAIL_USER=your-email@gmail.com
EMAIL_PASSWORD=your-16-char-app-password
SUPPORT_EMAIL=support@malak.com
FRONTEND_URL=http://localhost:3000
```

### Gmail App Password Setup

1. Go to [Google Account Settings](https://myaccount.google.com/apppasswords)
2. Select "Mail" as the app
3. Select "Windows Computer" (or your platform)
4. Click "Generate"
5. Copy the 16-character password
6. Paste it as `EMAIL_PASSWORD` in `.env`

**Important:** Do not use your regular Gmail password. Use the app-specific password.

---

## Testing

### Manual Testing Steps

1. **Create a COD order** (via frontend or API)
2. **Login as admin** (ensure user has role: 'admin')
3. **Get the order ID** from the orders list
4. **Make the API request**:
   ```bash
   curl -X PUT \
     http://localhost:3000/admin/orders/ORD-1234567890-123/confirm-payment \
     -H 'Authorization: Bearer YOUR_ADMIN_TOKEN' \
     -H 'Content-Type: application/json'
   ```
5. **Verify response** is successful
6. **Check customer email** for confirmation
7. **Verify database** - payment status should be "completed"

### Expected Behavior

✅ Payment status changes to "completed"
✅ paymentConfirmedAt timestamp is set
✅ Order status changes to "processing"
✅ Customer receives email notification
✅ Admin sees updated status in dashboard
✅ "Confirm Payment" button disappears

---

## Error Handling

The API includes comprehensive error handling:

- **Missing token**: Returns 401 Unauthorized
- **Invalid token**: Returns 400 Invalid token
- **Non-admin user**: Returns 403 Access denied
- **Order not found**: Returns 404 Order not found
- **Wrong payment method**: Returns 400 with explanation
- **Already confirmed**: Returns 400 with current status
- **Email failure**: Logs error but doesn't fail the confirmation
- **Database error**: Returns 500 with error details

---

## Logging

The endpoint includes detailed console logging:

```
=== Admin Payment Confirmation Request ===
Order ID: ORD-1234567890-123
User ID: 507f1f77bcf86cd799439011
User Role: admin

Order found: {
  orderId: 'ORD-1234567890-123',
  paymentMethod: 'cod',
  paymentStatus: 'pending',
  totalAmount: 1250.50
}

Payment status updated successfully
Sending payment confirmation email to: customer@example.com
Payment confirmation completed successfully
==========================================
```

---

## Integration with Frontend

### React Component Example

```jsx
const handleConfirmPayment = async (orderId) => {
  try {
    setLoading(true);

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
      toast.success('Payment confirmed successfully!');
      // Refresh order list
      fetchOrders();
    } else {
      toast.error(data.message);
    }
  } catch (error) {
    toast.error('Failed to confirm payment');
  } finally {
    setLoading(false);
  }
};
```

---

## Related Endpoints

- `GET /admin/orders` - Get all orders (includes payment status)
- `GET /orders/:id` - Get single order details
- `PUT /orders/:id` - Update order (admin only)
- `POST /order/create-cod` - Create COD order

---

## Future Enhancements

Potential improvements for future versions:

1. **SMS Notification**: Send SMS along with email
2. **Payment Receipt**: Generate PDF receipt
3. **Partial Payments**: Support partial payment confirmation
4. **Payment Tracking**: Track multiple payment attempts
5. **Automated Reminders**: Send payment reminders for pending COD orders
6. **Bulk Confirmation**: Confirm multiple orders at once
7. **Payment Notes**: Add admin notes during confirmation
8. **Payment History**: Track all payment status changes

---

## Support

For issues or questions:
- **Technical Issues**: Check server logs for detailed error messages
- **Email Not Sending**: Verify Gmail credentials and app password
- **Permission Errors**: Ensure user has admin role
- **Order Not Found**: Verify you're using the correct order ID format

---

**Last Updated:** January 2025
**API Version:** 1.0
**Maintained By:** Backend Development Team
