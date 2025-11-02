const nodemailer = require('nodemailer');

/**
 * Email Service for sending payment confirmation notifications
 * Uses Gmail SMTP or configured email service
 */

// Create email transporter
const createTransporter = () => {
  // Check if email credentials are configured
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.warn('Warning: Email credentials not configured. Emails will be logged but not sent.');
    return null;
  }

  return nodemailer.createTransporter({
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS
    }
  });
};

/**
 * Send payment confirmation email to customer
 * @param {Object} options - Email options
 * @param {string} options.customerEmail - Customer's email address
 * @param {string} options.customerName - Customer's name
 * @param {string} options.orderId - Order ID
 * @param {number} options.totalAmount - Total order amount
 * @returns {Promise<void>}
 */
const sendPaymentConfirmedEmail = async ({ customerEmail, customerName, orderId, totalAmount }) => {
  try {
    // Validate required parameters
    if (!customerEmail || !orderId || !totalAmount) {
      throw new Error('Missing required email parameters');
    }

    // Create email content
    const emailSubject = `Payment Confirmed - Your Order ${orderId}`;
    const emailBody = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
        <div style="text-align: center; padding-bottom: 20px; border-bottom: 2px solid #E6A817;">
          <h1 style="color: #E6A817; margin: 0;">Payment Confirmed</h1>
        </div>

        <div style="padding: 30px 20px;">
          <p style="font-size: 16px; color: #333;">Dear ${customerName || 'Customer'},</p>

          <p style="font-size: 16px; color: #333; line-height: 1.6;">
            We are pleased to confirm that your payment has been successfully received and verified.
          </p>

          <div style="background-color: #f9f9f9; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h2 style="color: #333; margin-top: 0;">Order Details:</h2>
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 10px 0; color: #666; font-weight: bold;">Order ID:</td>
                <td style="padding: 10px 0; color: #333;">${orderId}</td>
              </tr>
              <tr>
                <td style="padding: 10px 0; color: #666; font-weight: bold;">Amount Paid:</td>
                <td style="padding: 10px 0; color: #333; font-size: 18px; font-weight: bold;">₹${totalAmount.toFixed(2)}</td>
              </tr>
              <tr>
                <td style="padding: 10px 0; color: #666; font-weight: bold;">Payment Status:</td>
                <td style="padding: 10px 0; color: #28a745; font-weight: bold;">COMPLETED</td>
              </tr>
            </table>
          </div>

          <p style="font-size: 16px; color: #333; line-height: 1.6;">
            Your order is now being processed and will be shipped soon. You will receive a shipping confirmation email with tracking details once your order is dispatched.
          </p>

          <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e0e0e0;">
            <p style="font-size: 14px; color: #666; margin: 5px 0;">
              If you have any questions or concerns, please don't hesitate to contact us.
            </p>
            <p style="font-size: 14px; color: #666; margin: 5px 0;">
              Thank you for your purchase!
            </p>
          </div>
        </div>

        <div style="text-align: center; padding-top: 20px; border-top: 2px solid #E6A817;">
          <p style="font-size: 12px; color: #999; margin: 5px 0;">
            This is an automated email. Please do not reply to this message.
          </p>
          <p style="font-size: 12px; color: #999; margin: 5px 0;">
            © ${new Date().getFullYear()} Melmons Industries. All rights reserved.
          </p>
        </div>
      </div>
    `;

    // Create transporter
    const transporter = createTransporter();

    // If no transporter (email not configured), log the email instead
    if (!transporter) {
      console.log('\n=== Email Not Sent (Email Service Not Configured) ===');
      console.log('To:', customerEmail);
      console.log('Subject:', emailSubject);
      console.log('Order ID:', orderId);
      console.log('Amount:', `₹${totalAmount}`);
      console.log('Email content would contain payment confirmation details.');
      console.log('\nTo enable email sending, configure EMAIL_USER and EMAIL_PASS in .env file');
      console.log('===================================================\n');
      return;
    }

    // Mail options
    const mailOptions = {
      from: {
        name: 'Melmons Industries',
        address: process.env.EMAIL_USER
      },
      to: customerEmail,
      subject: emailSubject,
      html: emailBody
    };

    // Send email
    const info = await transporter.sendMail(mailOptions);

    console.log('\n=== Payment Confirmation Email Sent Successfully ===');
    console.log('Message ID:', info.messageId);
    console.log('To:', customerEmail);
    console.log('Order ID:', orderId);
    console.log('Amount:', `₹${totalAmount}`);
    console.log('================================================\n');

  } catch (error) {
    console.error('\n=== Error Sending Payment Confirmation Email ===');
    console.error('Order ID:', orderId);
    console.error('Customer Email:', customerEmail);
    console.error('Error:', error.message);
    console.error('===============================================\n');

    // Don't throw error - email failure shouldn't fail the payment confirmation
    // Just log it for monitoring
  }
};

module.exports = {
  sendPaymentConfirmedEmail
};
