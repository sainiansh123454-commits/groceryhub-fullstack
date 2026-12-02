require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const twilio = require("twilio");
const Razorpay = require("razorpay");
const { OAuth2Client } = require("google-auth-library");
const crypto = require("crypto");
const { User, Product, Order } = require("./models");

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(",") : true }));
app.use(express.json({ limit: "1mb" }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 30 }));
const PORT = process.env.PORT || 5000;
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
const otpStore = new Map(); // Use Redis in production; OTPs expire and are one-time use.

const signToken = user => jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "7d" });
const safeUser = user => ({
  id: user._id, name: user.name, email: user.email, phone: user.phone,
  emailVerified: user.emailVerified, phoneVerified: user.phoneVerified,
  avatar: user.avatar, addresses: user.addresses, role: user.role
});
async function auth(req, res, next) {
  try {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) return res.status(401).json({ message: "Please log in." });
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch { res.status(401).json({ message: "Invalid or expired session." }); }
}
const admin = (req, res, next) => req.user?.role === "admin" ? next() : res.status(403).json({ message: "Admin access required." });
const transporter = () => nodemailer.createTransport({
  host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
  secure: String(process.env.SMTP_SECURE) === "true",
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
});
function makeOtp() { return String(crypto.randomInt(100000, 1000000)); }

app.get("/api/health", (_req, res) => res.json({ status: "ok", app: "GroceryHub API" }));

app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;
    if (!name || !email || !password || password.length < 8) return res.status(400).json({ message: "Name, email and a password of at least 8 characters are required." });
    const normalized = email.toLowerCase().trim();
    if (await User.findOne({ email: normalized })) return res.status(409).json({ message: "Email already registered." });
    const user = await User.create({ name, email: normalized, phone: phone || "", passwordHash: await bcrypt.hash(password, 12) });
    res.status(201).json({ token: signToken(user), user: safeUser(user), message: "Account created. Verify your email and phone from your profile." });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.post("/api/auth/login", async (req, res) => {
  const user = await User.findOne({ email: String(req.body.email || "").toLowerCase().trim() });
  if (!user || !user.passwordHash || !(await bcrypt.compare(req.body.password || "", user.passwordHash))) return res.status(401).json({ message: "Incorrect email or password." });
  res.json({ token: signToken(user), user: safeUser(user) });
});

app.post("/api/auth/google", async (req, res) => {
  try {
    if (!process.env.GOOGLE_CLIENT_ID) return res.status(503).json({ message: "Google sign-in is not configured yet." });
    const ticket = await googleClient.verifyIdToken({ idToken: req.body.credential, audience: process.env.GOOGLE_CLIENT_ID });
    const p = ticket.getPayload();
    let user = await User.findOne({ $or: [{ googleId: p.sub }, { email: p.email.toLowerCase() }] });
    if (!user) user = await User.create({ name: p.name || "GroceryHub customer", email: p.email.toLowerCase(), googleId: p.sub, avatar: p.picture || "", emailVerified: !!p.email_verified });
    else if (!user.googleId) { user.googleId = p.sub; user.emailVerified = !!p.email_verified; await user.save(); }
    res.json({ token: signToken(user), user: safeUser(user) });
  } catch { res.status(401).json({ message: "Google sign-in could not be verified." }); }
});

app.post("/api/auth/send-otp", auth, async (req, res) => {
  try {
    const { channel } = req.body;
    const user = await User.findById(req.user.id);
    const destination = channel === "sms" ? user.phone : user.email;
    if (!destination) return res.status(400).json({ message: channel === "sms" ? "Add a phone number to your profile first." : "Email is missing." });
    const code = makeOtp();
    otpStore.set(`${user.id}:${channel}`, { hash: await bcrypt.hash(code, 10), expires: Date.now() + 5 * 60 * 1000, attempts: 0 });
    if (channel === "email") {
      if (!process.env.SMTP_HOST || !process.env.SMTP_USER) return res.status(503).json({ message: "Email OTP provider is not configured. Add SMTP settings to backend environment." });
      await transporter().sendMail({ from: process.env.EMAIL_FROM, to: destination, subject: "Your GroceryHub verification code", text: `Your GroceryHub OTP is ${code}. It expires in 5 minutes.` });
    } else if (channel === "sms") {
      if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_PHONE_NUMBER) return res.status(503).json({ message: "SMS OTP provider is not configured. Add Twilio settings to backend environment." });
      await twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN).messages.create({ body: `Your GroceryHub OTP is ${code}. It expires in 5 minutes.`, from: process.env.TWILIO_PHONE_NUMBER, to: destination });
    } else return res.status(400).json({ message: "Choose email or sms." });
    res.json({ message: `OTP sent to your ${channel}.` });
  } catch (e) { res.status(500).json({ message: "Could not send OTP. Check provider settings.", detail: e.message }); }
});

app.post("/api/auth/verify-otp", auth, async (req, res) => {
  const { channel, code } = req.body;
  const key = `${req.user.id}:${channel}`, record = otpStore.get(key);
  if (!record || record.expires < Date.now() || record.attempts >= 5) { otpStore.delete(key); return res.status(400).json({ message: "OTP expired. Request a new one." }); }
  record.attempts++;
  if (!(await bcrypt.compare(String(code || ""), record.hash))) return res.status(400).json({ message: "Incorrect OTP." });
  const update = channel === "email" ? { emailVerified: true } : channel === "sms" ? { phoneVerified: true } : null;
  if (!update) return res.status(400).json({ message: "Invalid channel." });
  otpStore.delete(key);
  const user = await User.findByIdAndUpdate(req.user.id, update, { new: true });
  res.json({ message: `${channel} verified successfully.`, user: safeUser(user) });
});

app.get("/api/profile", auth, async (req, res) => res.json({ user: safeUser(await User.findById(req.user.id)) }));
app.put("/api/profile", auth, async (req, res) => {
  const allowed = ["name", "phone", "avatar"];
  const patch = {}; allowed.forEach(k => { if (req.body[k] !== undefined) patch[k] = req.body[k]; });
  const user = await User.findByIdAndUpdate(req.user.id, patch, { new: true, runValidators: true });
  res.json({ user: safeUser(user) });
});
app.post("/api/profile/addresses", auth, async (req, res) => {
  const { label, fullName, phone, line1, line2, city, state, pincode, landmark, coordinates } = req.body;
  if (!line1 || !city || !pincode) return res.status(400).json({ message: "Address, city and pincode are required." });
  const user = await User.findById(req.user.id);
  user.addresses.push({ label, fullName, phone, line1, line2, city, state, pincode, landmark, coordinates, isDefault: user.addresses.length === 0 });
  await user.save(); res.status(201).json({ user: safeUser(user) });
});
app.delete("/api/profile/addresses/:id", auth, async (req, res) => {
  const user = await User.findById(req.user.id);
  user.addresses = user.addresses.filter(a => String(a._id) !== req.params.id);
  await user.save(); res.json({ user: safeUser(user) });
});

app.get("/api/products", async (req, res) => {
  const filter = { active: true, stock: { $gt: 0 } };
  if (req.query.category && req.query.category !== "All") filter.category = req.query.category;
  if (req.query.q) filter.name = { $regex: req.query.q, $options: "i" };
  res.json({ products: await Product.find(filter).sort({ category: 1, name: 1 }) });
});

app.post("/api/orders", auth, async (req, res) => {
  try {
    const { items, address, paymentMethod } = req.body;
    if (!Array.isArray(items) || !items.length || !address || !["cod", "razorpay"].includes(paymentMethod)) return res.status(400).json({ message: "Cart, delivery address and valid payment method are required." });
    let subtotal = 0, orderItems = [];
    for (const item of items) {
      const p = await Product.findById(item.productId);
      const qty = Math.max(1, Math.min(50, Number(item.quantity) || 1));
      if (!p || !p.active || p.stock < qty) return res.status(400).json({ message: `Insufficient stock for ${p?.name || "an item"}.` });
      subtotal += p.price * qty; orderItems.push({ product: p._id, name: p.name, price: p.price, quantity: qty });
    }
    const deliveryFee = subtotal >= 499 ? 0 : 35, total = subtotal + deliveryFee;
    let rpOrder = null;
    if (paymentMethod === "razorpay") {
      if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return res.status(503).json({ message: "Online payment is not configured. Use COD or configure Razorpay." });
      rpOrder = await new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET }).orders.create({ amount: Math.round(total * 100), currency: "INR", receipt: `gh_${Date.now()}` });
    }
    const order = await Order.create({ user: req.user.id, items: orderItems, address, subtotal, deliveryFee, total, paymentMethod, razorpayOrderId: rpOrder?.id, paymentStatus: paymentMethod === "cod" ? "pending" : "pending" });
    if (paymentMethod === "cod") {
      for (const item of orderItems) await Product.updateOne({ _id: item.product }, { $inc: { stock: -item.quantity } });
    }
    res.status(201).json({ order, razorpay: rpOrder ? { orderId: rpOrder.id, amount: rpOrder.amount, currency: rpOrder.currency, keyId: process.env.RAZORPAY_KEY_ID } : null });
  } catch (e) { res.status(500).json({ message: e.message }); }
});
app.post("/api/payments/verify", auth, async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, orderId } = req.body;
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "").update(`${razorpay_order_id}|${razorpay_payment_id}`).digest("hex");
  if (!process.env.RAZORPAY_KEY_SECRET || expected !== razorpay_signature) return res.status(400).json({ message: "Payment signature verification failed." });
  const order = await Order.findOne({ _id: orderId, user: req.user.id, razorpayOrderId: razorpay_order_id });
  if (!order) return res.status(404).json({ message: "Order not found." });
  order.paymentStatus = "paid"; await order.save();
  for (const item of order.items) await Product.updateOne({ _id: item.product }, { $inc: { stock: -item.quantity } });
  res.json({ message: "Payment verified.", order });
});
app.get("/api/orders/my", auth, async (req, res) => res.json({ orders: await Order.find({ user: req.user.id }).sort({ createdAt: -1 }) }));

app.get("/api/admin/orders", auth, admin, async (_req, res) => res.json({ orders: await Order.find().populate("user", "name email phone").sort({ createdAt: -1 }) }));
app.patch("/api/admin/orders/:id", auth, admin, async (req, res) => {
  const allowed = ["Confirmed", "Packed", "Out for delivery", "Delivered", "Cancelled"];
  if (!allowed.includes(req.body.status)) return res.status(400).json({ message: "Invalid status." });
  const order = await Order.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true });
  if (!order) return res.status(404).json({ message: "Order not found." });
  res.json({ order });
});
app.post("/api/admin/products", auth, admin, async (req, res) => {
  const p = await Product.create(req.body); res.status(201).json({ product: p });
});
app.put("/api/admin/products/:id", auth, admin, async (req, res) => {
  const p = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!p) return res.status(404).json({ message: "Product not found." }); res.json({ product: p });
});
app.delete("/api/admin/products/:id", auth, admin, async (req, res) => {
  await Product.findByIdAndUpdate(req.params.id, { active: false }); res.json({ message: "Product hidden." });
});

mongoose.connect(process.env.MONGO_URI).then(() => {
  app.listen(PORT, () => console.log(`GroceryHub API running on ${PORT}`));
}).catch(err => { console.error("MongoDB connection failed:", err.message); process.exit(1); });
