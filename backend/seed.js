
require("dotenv").config();

const mongoose = require("mongoose");
const { Product } = require("./models");

const products = [
  // Fruits
  {
    name: "Fresh Apples",
    category: "Fruits",
    price: 120,
    image: "https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6",
    featured: true
  },
  {
    name: "Fresh Bananas",
    category: "Fruits",
    price: 50,
    image: "https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e",
    featured: true
  },
  {
    name: "Fresh Oranges",
    category: "Fruits",
    price: 80,
    image: "https://images.unsplash.com/photo-1547514701-42782101795e",
    featured: false
  },
  {
    name: "Green Grapes",
    category: "Fruits",
    price: 100,
    image: "https://images.unsplash.com/photo-1537640538966-79f369143f8f",
    featured: false
  },

  // Vegetables
  {
    name: "Fresh Tomatoes",
    category: "Vegetables",
    price: 40,
    image: "https://images.unsplash.com/photo-1546094096-0df4bcaaa337",
    featured: true
  },
  {
    name: "Potatoes",
    category: "Vegetables",
    price: 30,
    image: "https://images.unsplash.com/photo-1518977676601-b53f82aba655",
    featured: false
  },
  {
    name: "Fresh Carrots",
    category: "Vegetables",
    price: 45,
    image: "https://images.unsplash.com/photo-1445282768818-728615cc910a",
    featured: false
  },
  {
    name: "Fresh Broccoli",
    category: "Vegetables",
    price: 90,
    image: "https://images.unsplash.com/photo-1459411621453-7b03977f4bfc",
    featured: true
  },

  // Dairy
  {
    name: "Fresh Milk",
    category: "Dairy",
    price: 60,
    image: "https://images.unsplash.com/photo-1563636619-e9143da7973b",
    featured: true
  },
  {
    name: "Cheese",
    category: "Dairy",
    price: 150,
    image: "https://images.unsplash.com/photo-1486297678162-eb2a19b0a32d",
    featured: false
  },
  {
    name: "Butter",
    category: "Dairy",
    price: 55,
    image: "https://images.unsplash.com/photo-1589985270826-4b7bb135bc9d",
    featured: false
  },
  {
    name: "Yogurt",
    category: "Dairy",
    price: 40,
    image: "https://images.unsplash.com/photo-1488477181946-6428a0291777",
    featured: false
  },

  // Bakery
  {
    name: "White Bread",
    category: "Bakery",
    price: 40,
    image: "https://images.unsplash.com/photo-1509440159596-0249088772ff",
    featured: true
  },
  {
    name: "Croissants",
    category: "Bakery",
    price: 100,
    image: "https://images.unsplash.com/photo-1555507036-ab1f4038808a",
    featured: false
  },

  // Beverages
  {
    name: "Orange Juice",
    category: "Beverages",
    price: 110,
    image: "https://images.unsplash.com/photo-1600271886742-f049cd451bba",
    featured: true
  },
  {
    name: "Mineral Water",
    category: "Beverages",
    price: 20,
    image: "https://images.unsplash.com/photo-1548839140-29a749e1cf4d",
    featured: false
  },

  // Snacks
  {
    name: "Potato Chips",
    category: "Snacks",
    price: 30,
    image: "https://images.unsplash.com/photo-1566478989037-eec170784d0b",
    featured: true
  },
  {
    name: "Mixed Nuts",
    category: "Snacks",
    price: 180,
    image: "https://images.unsplash.com/photo-1599599810694-b5b37304c2b6",
    featured: false
  }
];

async function seedDatabase() {
  try {
    if (!process.env.MONGODB_URI) {
      throw new Error("MONGODB_URI is missing from the environment variables.");
    }

    await mongoose.connect(process.env.MONGODB_URI);
    console.log("MongoDB connected.");

    // Clear existing products before inserting the sample products.
    await Product.deleteMany({});

    await Product.insertMany(products);

    console.log(`${products.length} grocery products added successfully.`);
  } catch (error) {
    console.error("Seeding error:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedDatabase();

