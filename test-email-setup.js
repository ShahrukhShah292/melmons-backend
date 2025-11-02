/**
 * Email Configuration Test Script
 *
 * This script verifies that your email service is properly configured.
 * Run this before testing the payment confirmation endpoint.
 *
 * Usage: node test-email-setup.js
 */

require('dotenv').config({ path: '.env' });
const { sendPaymentConfirmedEmail } = require('./utils/emailService');

console.log('\n╔════════════════════════════════════════════════════════════╗');
console.log('║         EMAIL CONFIGURATION TEST SCRIPT                    ║');
console.log('╚════════════════════════════════════════════════════════════╝\n');

// Check environment variables
console.log('📋 Checking environment variables...\n');

const requiredVars = [
  'EMAIL_USER',
  'EMAIL_PASSWORD',
  'SUPPORT_EMAIL',
  'FRONTEND_URL'
];

let missingVars = [];
let hasAllVars = true;

requiredVars.forEach(varName => {
  const value = process.env[varName];
  const isSet = value && value !== 'your-email@gmail.com' && value !== 'your-16-char-app-password';

  if (isSet) {
    console.log(`✅ ${varName}: ${varName.includes('PASSWORD') ? '****' : value.substring(0, 30)}${value.length > 30 ? '...' : ''}`);
  } else {
    console.log(`❌ ${varName}: Not configured`);
    missingVars.push(varName);
    hasAllVars = false;
  }
});

console.log('\n' + '─'.repeat(60) + '\n');

if (!hasAllVars) {
  console.log('⚠️  Missing Configuration\n');
  console.log('Please configure the following in your backend/.env file:\n');

  missingVars.forEach(varName => {
    console.log(`   ${varName}=your-actual-value`);
  });

  console.log('\n📖 Setup Instructions:');
  console.log('   1. Edit backend/.env file');
  console.log('   2. Replace placeholder values with actual credentials');
  console.log('   3. For Gmail: Generate app password at https://myaccount.google.com/apppasswords');
  console.log('   4. Run this script again to verify\n');

  process.exit(1);
}

// Test email sending
console.log('📧 Testing email service...\n');

const testEmailConfig = {
  customerEmail: process.env.EMAIL_USER, // Send to yourself
  customerName: 'Test User',
  orderId: 'TEST-' + Date.now(),
  totalAmount: 999.99
};

console.log('Sending test email to:', testEmailConfig.customerEmail);
console.log('Order ID:', testEmailConfig.orderId);
console.log('Amount:', `₹${testEmailConfig.totalAmount}`);
console.log('\nPlease wait...\n');

sendPaymentConfirmedEmail(testEmailConfig)
  .then(() => {
    console.log('\n' + '─'.repeat(60) + '\n');
    console.log('✅ SUCCESS! Email configuration is working correctly.\n');
    console.log('Next steps:');
    console.log('   1. Check your inbox: ' + testEmailConfig.customerEmail);
    console.log('   2. Verify the email looks correct');
    console.log('   3. Check spam folder if not in inbox');
    console.log('   4. Test the API endpoint with a real order\n');
    console.log('📖 API Documentation: backend/docs/PAYMENT_CONFIRMATION_API.md');
    console.log('📖 Quick Setup Guide: backend/docs/QUICK_SETUP_GUIDE.md\n');
  })
  .catch(error => {
    console.log('\n' + '─'.repeat(60) + '\n');
    console.log('❌ ERROR: Email test failed\n');
    console.log('Error message:', error.message);
    console.log('\nCommon issues:');
    console.log('   1. Invalid Gmail app password (not regular password)');
    console.log('   2. Gmail 2-Step Verification not enabled');
    console.log('   3. Incorrect EMAIL_USER (must be full email address)');
    console.log('   4. Network/firewall blocking SMTP connection');
    console.log('\n📖 Troubleshooting: backend/docs/QUICK_SETUP_GUIDE.md\n');
    process.exit(1);
  });
