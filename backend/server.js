
require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const twilio = require("twilio");
const Razorpay = require("razorpay");
const crypto = require("crypto");
const { OAuth2Client } = require("google-auth-library");

const { User, Product, Order } = require("./models");

const app = express();

app.use(express.json({ limit: "1mb" }));

const allowedOrigins = (
  process.env.CLIENT_ORIGIN || "http://localhost:5500"
).split(",").map(origin => origin.trim());

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    callback(new Error("Origin not allowed"));
  }
}));

const otpStore = new Map();

const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID
);

const razorpay =
  process.env.RAZORPAY_KEY_ID &&
  process.env.RAZORPAY_KEY_SECRET
    ? new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET
      })
    : null;

// ================= AUTHENTICATION =================

function tokenFor(user) {
  return jwt.sign(
    { id: user._id },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function auth(req, res, next) {
  try {
    const token = (req.headers.authorization || "")
      .replace(/^Bearer\s+/i, "");

    if (!token) {
      return res.status(401).json({
        message: "Please sign in"
      });
    }

    req.userId = jwt.verify(
      token,
      process.env.JWT_SECRET
    ).id;

    next();
  } catch {
    res.status(401).json({
      message: "Invalid or expired session"
    });
  }
}

function safeUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    addresses: user.addresses,
    verified: user.verified
  };
}

// ================= OTP DELIVERY =================

async function deliverOtp(destination, channel, code) {

  if (channel === "email") {

    if (
      !process.env.SMTP_HOST ||
      !process.env.SMTP_USER ||
      !process.env.SMTP_PASS
    ) {
      throw new Error("Email SMTP is not configured");
    }

    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });

    await transporter.sendMail({
      from: process.env.EMAIL_FROM || process.env.SMTP_USER,
      to: destination,
      subject: "GroceryHub Verification Code",
      text: `Your GroceryHub OTP is ${code}. It expires in 5 minutes.`
    });

  } else {

    if (
      !process.env.TWILIO_ACCOUNT_SID ||
      !process.env.TWILIO_AUTH_TOKEN ||
      !process.env.TWILIO_PHONE_NUMBER
    ) {
      throw new Error("SMS provider is not configured");
    }

    await twilio(
      process.env.TWILIO_ACCOUNT_SID,
      process.env.TWILIO_AUTH_TOKEN
    ).messages.create({
      body: `Your GroceryHub OTP is ${code}. It expires in 5 minutes.`,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: destination
    });
  }
}

// ================= HEALTH CHECK =================

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    service: "GroceryHub API"
  });
});

// ================= REGISTER =================

app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;

    if (!name || !password || (!email && !phone)) {
      return res.status(400).json({
        message: "Name, password and email or phone are required"
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: "Password must be at least 8 characters"
      });
    }

    const query = [];

    if (email) query.push({ email: email.toLowerCase() });
    if (phone) query.push({ phone });

    if (await User.findOne({ $or: query })) {
      return res.status(409).json({
        message: "Account already exists"
      });
    }

    const user = await User.create({
      name,
      email: email?.toLowerCase(),
      phone,
      passwordHash: await bcrypt.hash(password, 12)
    });

    res.status(201).json({
      token: tokenFor(user),
      user: safeUser(user),
      message: "Account created. Verify your contact using OTP."
    });

  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
});

// ================= SEND OTP =================

app.post("/api/auth/otp/send", async (req, res) => {
  try {
    const { destination, channel } = req.body;

    if (
      !destination ||
      !["email", "sms"].includes(channel)
    ) {
      return res.status(400).json({
        message: "Enter destination and email or sms channel"
      });
    }

    const code = String(
      crypto.randomInt(100000, 1000000)
    );

    await deliverOtp(destination, channel, code);

    otpStore.set(`${channel}:${destination}`, {
      hash: await bcrypt.hash(code, 8),
      expires: Date.now() + 5 * 60 * 1000,
      attempts: 0
    });

    res.json({
      message: `Verification code sent by ${channel}`
    });

  } catch (error) {
    res.status(400).json({
      message: error.message
    });
  }
});

// ================= VERIFY OTP =================

app.post("/api/auth/otp/verify", auth, async (req, res) => {
  try {
    const { destination, channel, code } = req.body;

    const key = `${channel}:${destination}`;
    const record = otpStore.get(key);

    if (
      !record ||
      record.expires < Date.now() ||
      record.attempts >= 5
    ) {
      return res.status(400).json({
        message: "Code expired. Request a new one."
      });
    }

    record.attempts++;

    if (!await bcrypt.compare(String(code), record.hash)) {
      return res.status(400).json({
        message: "Incorrect verification code"
      });
    }

    const user = await User.findById(req.userId);

    if (!user) {
      return res.status(404).json({
        message: "Account not found"
      });
    }

    if (channel === "email") {
      user.email = destination.toLowerCase();
    } else if (channel === "sms") {
      user.phone = destination;
    } else {
      return res.status(400).json({
        message: "Invalid verification channel"
      });
    }

    user.verified = true;
    await user.save();

    otpStore.delete(key);

    res.json({
      message: "Contact verified",
      user: safeUser(user)
    });

  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
});

// ================= LOGIN =================

app.post("/api/auth/login", async (req, res) => {
  try {
    const { identifier, password } = req.body;

    const user = await User.findOne({
      $or: [
        { email: String(identifier).toLowerCase() },
        { phone: identifier }
      ]
    });

    if (
      !user ||
      !user.passwordHash ||
      !await bcrypt.compare(password || "", user.passwordHash)
    ) {
      return res.status(401).json({
        message: "Invalid login details"
      });
    }

    res.json({
      token: tokenFor(user),
      user: safeUser(user)
    });

  } catch (error) {
    res.status(500).json({
      message: error.message
    });
  }
});

// ================= GOOGLE LOGIN =================

app.post("/api/auth/google", async (req, res) => {
  try {
    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.status(503).json({
        message: "Google sign-in is not configured"
      });
    }

    const ticket = await googleClient.verifyIdToken({
      idToken: req.body.credential,
      audience: process.env.GOOGLE_CLIENT_ID
    });

    const payload = ticket.getPayload();

    let user = await User.findOne({
      email: payload.email
    });

    if (!user) {
      user = await User.create({
        name: payload.name,
        email: payload.email,
        googleId: payload.sub,
        verified: !!payload.email_verified
      });
    } else {
      user.googleId = payload.sub;
      await user.save();
    }

    res.json({
      token: tokenFor(user),
      user: safeUser(user)
    });

  } catch (error) {
    res.status(401).json({
      message: "Google sign-in failed"
    });
  }
});

// ================= CURRENT USER =================

app.get("/api/auth/me", auth, async (req, res) => {
  const user = await User.findById(req.userId);

  if (!user) {
    return res.status(404).json({
      message: "Account not found"
    });
  }

  res.json({
    user: safeUser(user)
  });
});

// ================= PRODUCTS =================

app.get("/api/products", async (req, res) => {
  const filter = {};

  if (req.query.category && req.query.category !== "All") {
    filter.category = req.query.category;
  }

  if (req.query.search) {
    filter.name = {
      $regex: String(req.query.search),
      $options: "i"
    };
  }

  const products = await Product.find(filter)
    .sort({ featured: -1, name: 1 });

  res.json({ products });
});

// ================= CUSTOMER PROFILE =================

app.get("/api/profile", auth, async (req, res) => {
  const user = await User.findById(req.userId);

  res.json({
    user: safeUser(user)
  });
});

app.put("/api/profile", auth, async (req, res) => {
  const user = await User.findByIdAndUpdate(
    req.userId,
    {
      name: req.body.name,
      phone: req.body.phone
    },
    {
      new: true,
      runValidators: true
    }
  );

  res.json({
    user: safeUser(user)
  });
});

// ================= CUSTOMER ADDRESSES =================

app.post("/api/profile/addresses", auth, async (req, res) => {
  const user = await User.findById(req.userId);

  if (req.body.isDefault) {
    user.addresses.forEach(address => {
      address.isDefault = false;
    });
  }

  user.addresses.push(req.body);
  await user.save();

  res.status(201).json({
    addresses: user.addresses
  });
});

app.delete("/api/profile/addresses/:id", auth, async (req, res) => {
  const user = await User.findById(req.userId);

  user.addresses = user.addresses.filter(
    address => String(address._id) !== req.params.id
  );

  await user.save();

  res.json({
    addresses: user.addresses
  });
});

// ================= ORDER CREATION =================

async function makeOrder(req, paymentMethod) {

  const { items, address } = req.body;

  if (
    !Array.isArray(items) ||
    !items.length ||
    !address?.line1
  ) {
    throw new Error("Cart items and delivery address are required");
  }

  const ids = items.map(item => item.productId);

  const products = await Product.find({
    _id: { $in: ids }
  });

  if (products.length !== items.length) {
    throw new Error("One or more products are unavailable");
  }

  const normalized = items.map(item => {
    const product = products.find(
      p => String(p._id) === String(item.productId)
    );

    const quantity = Math.max(
      1,
      Math.min(99, Number(item.quantity) || 1)
    );

    return {
      product: product._id,
      name: product.name,
      price: product.price,
      quantity
    };
  });

  const subtotal = normalized.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  const deliveryFee = subtotal >= 499 ? 0 : 35;

  return await Order.create({
    user: req.userId,
    items: normalized,
    address,
    subtotal,
    deliveryFee,
    total: subtotal + deliveryFee,
    paymentMethod
  });
}

// ================= CASH ON DELIVERY =================

app.post("/api/orders/cod", auth, async (req, res) => {
  try {
    const order = await makeOrder(req, "COD");

    res.status(201).json({
      order
    });

  } catch (error) {
    res.status(400).json({
      message: error.message
    });
  }
});

// ================= RAZORPAY PAYMENT =================

app.post("/api/payments/create-order", auth, async (req, res) => {
  try {
    if (!razorpay) {
      return res.status(503).json({
        message: "Razorpay is not configured"
      });
    }

    const order = await makeOrder(req, "RAZORPAY");

    const paymentOrder = await razorpay.orders.create({
      amount: Math.round(order.total * 100),
      currency: "INR",
      receipt: String(order._id)
    });

    order.razorpayOrderId = paymentOrder.id;
    await order.save();

    res.json({
      key: process.env.RAZORPAY_KEY_ID,
      razorpayOrder: paymentOrder,
      orderId: order._id
    });

  } catch (error) {
    res.status(400).json({
      message: error.message
    });
  }
});

// ================= VERIFY PAYMENT =================

app.post("/api/payments/verify", auth, async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      orderId
    } = req.body;

    const expected = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    if (expected !== razorpay_signature) {
      return res.status(400).json({
        message: "Payment signature verification failed"
      });
    }

    const order = await Order.findOne({
      _id: orderId,
      user: req.userId,
      razorpayOrderId: razorpay_order_id
    });

    if (!order) {
      return res.status(404).json({
        message: "Order not found"
      });
    }

    order.paymentStatus = "PAID";
    order.orderStatus = "Placed";

    await order.save();

    res.json({
      message: "Payment verified",
      order
    });

  } catch (error) {
    res.status(400).json({
      message: error.message
    });
  }
});

// ================= CUSTOMER ORDERS =================

app.get("/api/orders", auth, async (req, res) => {
  const orders = await Order.find({
    user: req.userId
  }).sort({ createdAt: -1 });

  res.json({ orders });
});

// ================= SERVER START =================

const PORT = process.env.PORT || 5000;

mongoose.connect(process.env.MONGODB_URI)
  .then(() => {
    app.listen(PORT, () => {
      console.log(`GroceryHub API running on port ${PORT}`);
    });
  })
  .catch(error => {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  });

