
// GroceryHub frontend configuration

window.GROCERYHUB_CONFIG = {
  API_BASE_URL: "http://localhost:5000",

  // Add your Google OAuth Client ID here.
  GOOGLE_CLIENT_ID: "",

  CURRENCY: "INR",
  CURRENCY_SYMBOL: "₹",

  DELIVERY_FEE: 30,

  // These paths must match the routes in backend/server.js.
  API: {
    products: "/api/products",
    register: "/api/auth/register",
    sendOtp: "/api/auth/send-otp",
    verifyOtp: "/api/auth/verify-otp",
    login: "/api/auth/login",
    googleLogin: "/api/auth/google",
    me: "/api/auth/me",
    profile: "/api/profile",
    addresses: "/api/profile/address",
    orders: "/api/orders",
    createPayment: "/api/payments/razorpay/order",
    verifyPayment: "/api/payments/razorpay/verify"
  }
};

