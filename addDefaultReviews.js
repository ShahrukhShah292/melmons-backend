require('dotenv').config();
const mongoose = require('mongoose');
const Review = require('./models/review');
const User = require('./models/user');
const Address = require('./models/address');
const { Product, CATEGORIES } = require('./models/product');

// MongoDB connection URL from your .env file
const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error('MONGODB_URI is not defined in .env file');
  process.exit(1);
}

// Generic reviews that can apply to any product
const genericReviews = [
  {
    comment: "Amazing product! Definitely worth the money.",
    rating: 5,
    userName: "Aditya R."
  },
  {
    comment: "Just wow! Will buy again.",
    rating: 5,
    userName: "Priya M."
  },
  {
    comment: "Great quality product. Happy with my purchase.",
    rating: 4,
    userName: "Rohan S."
  },
  {
    comment: "Excellent value for money.",
    rating: 5,
    userName: "Kavita P."
  },
  {
    comment: "Good product, fast delivery.",
    rating: 4,
    userName: "Amit K."
  }
];

// Category-specific reviews
const reviewsData = {
  [CATEGORIES.BATHROOM_CARE]: {
    reviews: [
      {
        comment: "Perfect for removing tough bathroom stains. The tile surfaces look brand new.",
        rating: 5,
        userName: "Riya S."
      },
      {
        comment: "Very effective in cleaning both Indian and Western toilets. No harsh chemical smell.",
        rating: 4,
        userName: "Aarav T."
      },
      {
        comment: "Great for removing hard water marks. Works better than expensive brands.",
        rating: 5,
        userName: "Meera K."
      },
      {
        comment: "Lasting fresh fragrance. Makes bathroom cleaning much easier.",
        rating: 4,
        userName: "Neha D."
      },
      {
        comment: "Excellent for daily bathroom maintenance. Very effective.",
        rating: 5,
        userName: "Rajesh P."
      }
    ]
  },
  [CATEGORIES.KITCHEN_CARE]: {
    reviews: [
      {
        comment: "Cuts through grease easily. Perfect for Indian cooking cleanup.",
        rating: 5,
        userName: "Nidhi T."
      },
      {
        comment: "Gentle on hands but tough on grease. One drop is enough for lots of dishes.",
        rating: 4,
        userName: "Arjun M."
      },
      {
        comment: "Works great with hard water. Dishes come out sparkling clean.",
        rating: 5,
        userName: "Simran G."
      },
      {
        comment: "No residue left on utensils. Very economical to use.",
        rating: 4,
        userName: "Karan P."
      },
      {
        comment: "Perfect for cleaning greasy kadais and pressure cookers.",
        rating: 5,
        userName: "Ritu S."
      }
    ]
  },
  [CATEGORIES.SURFACE_CARE]: {
    reviews: [
      {
        comment: "Makes floor cleaning a breeze. Works great on marble.",
        rating: 5,
        userName: "Sonia R."
      },
      {
        comment: "Perfect for daily mopping. Leaves a pleasant fragrance.",
        rating: 4,
        userName: "Rahul S."
      },
      {
        comment: "Works well on all types of floors. No sticky residue.",
        rating: 5,
        userName: "Tara N."
      },
      {
        comment: "Excellent for removing food stains from floor tiles.",
        rating: 4,
        userName: "Aman D."
      },
      {
        comment: "Great on wooden furniture too. Very versatile cleaner.",
        rating: 5,
        userName: "Geeta P."
      }
    ]
  },
  [CATEGORIES.LAUNDRY_CARE]: {
    reviews: [
      {
        comment: "Excellent stain removal power. Perfect for kids' clothes.",
        rating: 5,
        userName: "Nisha P."
      },
      {
        comment: "Works great in both washing machine and bucket wash.",
        rating: 4,
        userName: "Sanjay M."
      },
      {
        comment: "Safe on colored clothes. No color bleeding issues.",
        rating: 5,
        userName: "Aarti T."
      },
      {
        comment: "Keeps whites bright and removes tough stains.",
        rating: 4,
        userName: "Mohit J."
      },
      {
        comment: "Gentle on fabrics but effective on dirt. Great product.",
        rating: 5,
        userName: "Kriti S."
      }
    ]
  }
};

// Helper function to generate a random Indian mobile number
function generateIndianMobileNumber() {
  const prefixes = ['9', '8', '7', '6'];
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
  const rest = Math.floor(Math.random() * 900000000) + 100000000;
  return prefix + rest.toString();
}

// Function to create a user with address
async function createUserWithAddress(userName) {
  try {
    const [firstName, lastName] = userName.split(' ');
    const phone = generateIndianMobileNumber();
    const email = `${firstName.toLowerCase()}${lastName.toLowerCase()}@example.com`;

    // Check if user already exists
    let user = await User.findOne({ email });
    if (!user) {
      // Create user
      user = new User({
        username: userName,
        mobileNumber: phone,
        email: email,
        role: 'user',
        isPhoneVerified: true
      });
      await user.save();
      console.log(`Created new user: ${userName}`);

      // Create address
      const address = new Address({
        userId: user._id,
        type: 'Home',
        fullName: userName,
        phone: phone,
        email: email,
        address1: '123 Sample Street',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400001',
        isDefault: true
      });
      await address.save();
      console.log(`Created address for user: ${userName}`);
    }

    return user;
  } catch (error) {
    console.error(`Error creating user ${userName}:`, error);
    throw error;
  }
}

// Function to add reviews for a product
async function addReviewsForProduct(product) {
  // Get category-specific reviews
  const categoryData = reviewsData[product.category];
  const reviewsToAdd = [
    ...(categoryData ? categoryData.reviews : []),
    ...genericReviews
  ];

  console.log(`Adding reviews for product ${product._id} (${product.category})`);

  for (const review of reviewsToAdd) {
    try {
      // Check if review already exists
      const existingReview = await Review.findOne({
        productId: product._id,
        comment: review.comment
      });

      if (existingReview) {
        console.log(`Review already exists for ${review.userName}`);
        continue;
      }

      // Create user with address
      const user = await createUserWithAddress(review.userName);

      // Create review
      const newReview = new Review({
        userId: user._id,
        productId: product._id,
        productCategory: product.category,
        rating: review.rating,
        comment: review.comment
      });
      await newReview.save();

      console.log(`Added review by ${review.userName} for product ${product._id}`);
    } catch (error) {
      console.error(`Error adding review for ${review.userName}:`, error);
    }
  }
}

// Main function to add all reviews
async function addAllReviews() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB successfully');

    // Delete all existing reviews
    await Review.deleteMany({});
    console.log('Deleted existing reviews');

    // Fetch all products from the database
    const products = await Product.find();
    console.log(`Found ${products.length} products`);

    for (const product of products) {
      await addReviewsForProduct(product);
    }

    console.log('All reviews added successfully');
  } catch (error) {
    console.error('Error:', error);
  } finally {
    try {
      await mongoose.disconnect();
      console.log('Disconnected from MongoDB');
    } catch (error) {
      console.error('Error disconnecting from MongoDB:', error);
    }
  }
}

// Run the script
addAllReviews().then(() => {
  console.log('Script completed');
  process.exit(0);
}).catch(error => {
  console.error('Script failed:', error);
  process.exit(1);
});