const mongoose = require("mongoose");

const addressSchema = new mongoose.Schema({
  label: { type: String, default: "Home" },
  fullName: String,
  phone: String,
  line1: { type: String, required: true },
  line2: String,
  city: { type: String, required: true },
  state: String,
  pincode: { type: String, required: true },
  landmark: String,
  isDefault: { type: Boolean, default: false },
  coordinates: { lat: Number, lng: Number }
}, { _id: true });

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, default: "" },
  passwordHash: { type: String, default: "" },
  googleId: { type: String, default: "" },
  emailVerified: { type: Boolean, default: false },
  phoneVerified: { type: Boolean, default: false },
  role: { type: String, enum: ["customer", "admin"], default: "customer" },
  avatar: { type: String, default: "" },
  addresses: [addressSchema]
}, { timestamps: true });

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: String,
  category: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  mrp: { type: Number, default: 0 },
  unit: { type: String, default: "1 unit" },
  image: String,
  stock: { type: Number, default: 0, min: 0 },
  active: { type: Boolean, default: true }
}, { timestamps: true });

const orderSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  items: [{ product: { type: mongoose.Schema.Types.ObjectId, ref: "Product" }, name: String, price: Number, quantity: Number }],
  address: { type: Object, required: true },
  subtotal: Number,
  deliveryFee: Number,
  total: Number,
  paymentMethod: { type: String, enum: ["cod", "razorpay"], required: true },
  paymentStatus: { type: String, enum: ["pending", "paid", "failed"], default: "pending" },
  razorpayOrderId: String,
  status: { type: String, enum: ["Placed", "Confirmed", "Packed", "Out for delivery", "Delivered", "Cancelled"], default: "Placed" }
}, { timestamps: true });

module.exports = {
  User: mongoose.model("User", userSchema),
  Product: mongoose.model("Product", productSchema),
  Order: mongoose.model("Order", orderSchema)
};
