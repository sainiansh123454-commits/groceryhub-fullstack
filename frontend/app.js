
const CONFIG = window.GROCERYHUB_CONFIG;
const API_BASE = CONFIG.API_BASE_URL.replace(/\/$/, "");
const API = CONFIG.API;

let products = [];
let cart = JSON.parse(localStorage.getItem("groceryhub_cart") || "[]");
let token = localStorage.getItem("groceryhub_token") || "";
let currentUser = null;
let addresses = [];
let selectedCategory = "All";
let pendingRegistration = null;

const $ = (id) => document.getElementById(id);

function money(amount) {
  return `${CONFIG.CURRENCY_SYMBOL}${Number(amount || 0).toFixed(2)}`;
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 3000);
}

async function api(path, options = {}) {
  const headers = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers
  };

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || data.error || "Something went wrong.");
  }

  return data;
}

function saveCart() {
  localStorage.setItem("groceryhub_cart", JSON.stringify(cart));
  renderCart();
}

function cartCount() {
  return cart.reduce((sum, item) => sum + item.quantity, 0);
}

function cartSubtotal() {
  return cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

function deliveryFee() {
  return cart.length ? Number(CONFIG.DELIVERY_FEE || 0) : 0;
}

function cartTotal() {
  return cartSubtotal() + deliveryFee();
}

function productEmoji(category) {
  const emojis = {
    Fruits: "🍎",
    Vegetables: "🥦",
    Dairy: "🥛",
    Bakery: "🍞",
    Beverages: "🧃",
    Snacks: "🍿"
  };
  return emojis[category] || "🛒";
}

// ================= PRODUCTS =================

async function loadProducts() {
  const grid = $("productGrid");

  try {
    const data = await api(API.products);
    products = Array.isArray(data) ? data : data.products || [];
    renderProducts();
  } catch (error) {
    grid.innerHTML = `
      <p class="empty-message">
        Unable to load products. Please check your backend connection.
        <br>${escapeHTML(error.message)}
      </p>`;
  }
}

function renderProducts() {
  const grid = $("productGrid");
  let filtered = [...products];

  if (selectedCategory !== "All") {
    filtered = filtered.filter(
      p => p.category?.toLowerCase() === selectedCategory.toLowerCase()
    );
  }

  const search = $("searchInput").value.trim().toLowerCase();

  if (search) {
    filtered = filtered.filter(p =>
      `${p.name} ${p.category} ${p.description || ""}`
        .toLowerCase().includes(search)
    );
  }

  const sort = $("sortSelect").value;

  if (sort === "low") filtered.sort((a, b) => a.price - b.price);
  if (sort === "high") filtered.sort((a, b) => b.price - a.price);
  if (sort === "name") filtered.sort((a, b) => a.name.localeCompare(b.name));

  if (!filtered.length) {
    grid.innerHTML = `<p class="empty-message">No products found.</p>`;
    return;
  }

  grid.innerHTML = filtered.map(product => {
    const image = product.image
      ? `<img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)}"
          onerror="this.style.display='none';this.nextElementSibling.style.display='grid'">
         <span class="product-placeholder" style="display:none">${productEmoji(product.category)}</span>`
      : `<span class="product-placeholder">${productEmoji(product.category)}</span>`;

    return `
      <article class="product-card">
        <div class="product-image">
          ${image}
          ${product.featured ? '<span class="featured-tag">POPULAR</span>' : ""}
        </div>
        <div class="product-info">
          <span class="product-category">${escapeHTML(product.category)}</span>
          <h3>${escapeHTML(product.name)}</h3>
          <p class="product-description">${escapeHTML(product.description || "Fresh quality product")}</p>
          <div class="product-bottom">
            <span class="product-price">${money(product.price)}</span>
            <button class="add-btn" data-add="${escapeHTML(product._id || product.id)}" type="button">
              + Add
            </button>
          </div>
        </div>
      </article>`;
  }).join("");

  grid.querySelectorAll("[data-add]").forEach(button => {
    button.addEventListener("click", () => addToCart(button.dataset.add));
  });
}

function addToCart(id) {
  const product = products.find(p => String(p._id || p.id) === String(id));
  if (!product) return;

  const existing = cart.find(item => String(item.id) === String(id));

  if (existing) {
    existing.quantity += 1;
  } else {
    cart.push({
      id: String(product._id || product.id),
      name: product.name,
      price: Number(product.price),
      image: product.image || "",
      category: product.category,
      quantity: 1
    });
  }

  saveCart();
  showToast(`${product.name} added to cart`);
}

function changeQuantity(id, change) {
  const item = cart.find(p => String(p.id) === String(id));
  if (!item) return;

  item.quantity += change;

  if (item.quantity <= 0) {
    cart = cart.filter(p => String(p.id) !== String(id));
  }

  saveCart();
}

function removeFromCart(id) {
  cart = cart.filter(p => String(p.id) !== String(id));
  saveCart();
}

function renderCart() {
  $("cartCount").textContent = cartCount();
  $("drawerCartCount").textContent = `(${cartCount()})`;

  $("cartSubtotal").textContent = money(cartSubtotal());
  $("cartDelivery").textContent = money(deliveryFee());
  $("cartTotal").textContent = money(cartTotal());

  const container = $("cartItems");

  if (!cart.length) {
    container.innerHTML = `<p class="muted">Your cart is empty. Start shopping!</p>`;
  } else {
    container.innerHTML = cart.map(item => `
      <div class="cart-item">
        ${
          item.image
            ? `<img src="${escapeHTML(item.image)}" alt="${escapeHTML(item.name)}">`
            : `<div class="cart-emoji">${productEmoji(item.category)}</div>`
        }
        <div>
          <h4>${escapeHTML(item.name)}</h4>
          <small>${money(item.price)} each</small>
          <div class="quantity-controls">
            <button data-minus="${escapeHTML(item.id)}" type="button">−</button>
            <strong>${item.quantity}</strong>
            <button data-plus="${escapeHTML(item.id)}" type="button">+</button>
          </div>
        </div>
        <div>
          <strong>${money(item.price * item.quantity)}</strong>
          <button class="remove-btn" data-remove="${escapeHTML(item.id)}" type="button">Remove</button>
        </div>
      </div>
    `).join("");

    container.querySelectorAll("[data-minus]").forEach(b =>
      b.addEventListener("click", () => changeQuantity(b.dataset.minus, -1))
    );
    container.querySelectorAll("[data-plus]").forEach(b =>
      b.addEventListener("click", () => changeQuantity(b.dataset.plus, 1))
    );
    container.querySelectorAll("[data-remove]").forEach(b =>
      b.addEventListener("click", () => removeFromCart(b.dataset.remove))
    );
  }

  $("checkoutBtn").disabled = !cart.length;
}

function openCart() {
  $("cartDrawer").classList.add("open");
  $("cartOverlay").classList.remove("hidden");
}

function closeCart() {
  $("cartDrawer").classList.remove("open");
  $("cartOverlay").classList.add("hidden");
}

// ================= ACCOUNT =================

function openAccount() {
  $("accountSection").classList.remove("hidden");
  $("accountSection").scrollIntoView({ behavior: "smooth" });
}

function closeAccount() {
  $("accountSection").classList.add("hidden");
  $("productsSection").scrollIntoView({ behavior: "smooth" });
}

function showLoginTab() {
  $("loginTab").classList.add("active");
  $("registerTab").classList.remove("active");
  $("loginForm").classList.remove("hidden");
  $("registerForm").classList.add("hidden");
  $("otpPanel").classList.add("hidden");
}

function showRegisterTab() {
  $("registerTab").classList.add("active");
  $("loginTab").classList.remove("active");
  $("registerForm").classList.remove("hidden");
  $("loginForm").classList.add("hidden");
  $("otpPanel").classList.add("hidden");
}

async function login(email, password) {
  try {
    const data = await api(API.login, {
      method: "POST",
      body: JSON.stringify({ email, password })
    });

    if (!data.token) throw new Error("Login response did not contain a token.");

    token = data.token;
    localStorage.setItem("groceryhub_token", token);

    await loadProfile();
    showToast("Login successful!");
    return true;
  } catch (error) {
    showToast(error.message);
    return false;
  }
}

async function registerUser(event) {
  event.preventDefault();

  const name = $("registerName").value.trim();
  const email = $("registerEmail").value.trim();
  const phone = $("registerPhone").value.trim();
  const password = $("registerPassword").value;

  pendingRegistration = { name, email, phone, password };

  try {
    await api(API.register, {
      method: "POST",
      body: JSON.stringify(pendingRegistration)
    });

    await api(API.sendOtp, {
      method: "POST",
      body: JSON.stringify({ email, phone })
    });

    $("otpPanel").classList.remove("hidden");
    $("registerForm").classList.add("hidden");
    showToast("OTP sent. Please check your email and phone.");
  } catch (error) {
    showToast(error.message);
  }
}

async function verifyOtp() {
  if (!pendingRegistration) {
    showToast("Please register first.");
    return;
  }

  const emailOtp = $("emailOtp").value.trim();
  const smsOtp = $("smsOtp").value.trim();

  try {
    const data = await api(API.verifyOtp, {
      method: "POST",
      body: JSON.stringify({
        email: pendingRegistration.email,
        phone: pendingRegistration.phone,
        emailOtp,
        smsOtp,
        otp: emailOtp || smsOtp
      })
    });

    if (data.token) {
      token = data.token;
      localStorage.setItem("groceryhub_token", token);
      pendingRegistration = null;
      await loadProfile();
      showToast("Account verified successfully!");
    } else {
      showToast(data.message || "OTP verified. Please log in.");
      showLoginTab();
      $("loginEmail").value = pendingRegistration.email;
      pendingRegistration = null;
    }
  } catch (error) {
    showToast(error.message);
  }
}

async function resendOtp() {
  if (!pendingRegistration) return;

  try {
    await api(API.sendOtp, {
      method: "POST",
      body: JSON.stringify({
        email: pendingRegistration.email,
        phone: pendingRegistration.phone
      })
    });
    showToast("A new OTP has been requested.");
  } catch (error) {
    showToast(error.message);
  }
}

async function googleLogin(credential) {
  try {
    const data = await api(API.googleLogin, {
      method: "POST",
      body: JSON.stringify({ credential })
    });

    if (!data.token) throw new Error("Google login did not return a token.");

    token = data.token;
    localStorage.setItem("groceryhub_token", token);
    await loadProfile();
    showToast("Google login successful!");
  } catch (error) {
    showToast(error.message);
  }
}

function initializeGoogleLogin() {
  if (!CONFIG.GOOGLE_CLIENT_ID) return;

  const checkGoogle = setInterval(() => {
    if (window.google?.accounts?.id) {
      clearInterval(checkGoogle);

      google.accounts.id.initialize({
        client_id: CONFIG.GOOGLE_CLIENT_ID,
        callback: response => googleLogin(response.credential)
      });

      google.accounts.id.renderButton($("googleButton"), {
        theme: "outline",
        size: "large",
        width: "300",
        text: "continue_with"
      });
    }
  }, 500);

  setTimeout(() => clearInterval(checkGoogle), 10000);
}

function logout() {
  token = "";
  currentUser = null;
  addresses = [];
  localStorage.removeItem("groceryhub_token");

  $("profileContent").innerHTML =
    '<p class="muted">Login to view and manage your profile, delivery addresses and orders.</p>';

  $("addressPanel").classList.add("hidden");
  $("ordersContent").innerHTML = "";
  showLoginTab();
  showToast("You have logged out.");
}

// ================= PROFILE AND ADDRESSES =================

async function loadProfile() {
  if (!token) return;

  try {
    const data = await api(API.me);
    currentUser = data.user || data;

    addresses = currentUser.addresses || [];

    renderProfile();
    await loadOrders();
    $("accountBtn").textContent = "My Account";
  } catch (error) {
    if (error.message.toLowerCase().includes("token") ||
        error.message.toLowerCase().includes("unauthorized")) {
      logout();
    }
    console.error("Profile error:", error);
  }
}

function renderProfile() {
  if (!currentUser) return;

  $("profileContent").innerHTML = `
    <p><strong>Name:</strong> ${escapeHTML(currentUser.name || "")}</p>
    <p><strong>Email:</strong> ${escapeHTML(currentUser.email || "")}</p>
    <p><strong>Phone:</strong> ${escapeHTML(currentUser.phone || "Not added")}</p>
    <button class="outline-btn" id="logoutBtn" type="button">Logout</button>
    <h4>Saved addresses</h4>
    <div id="savedAddresses">
      ${
        addresses.length
          ? addresses.map(a => `
            <div class="saved-address">
              <strong>${escapeHTML(a.fullName || currentUser.name)}</strong><br>
              ${escapeHTML(a.house || "")}, ${escapeHTML(a.street || "")}<br>
              ${escapeHTML(a.city || "")}, ${escapeHTML(a.state || "")} - ${escapeHTML(a.pincode || "")}
            </div>
          `).join("")
          : '<p class="muted">No saved address yet.</p>'
      }
    </div>
    <button class="outline-btn" id="showAddressBtn" type="button">Add delivery address</button>
  `;

  $("addressPanel").classList.remove("hidden");

  $("logoutBtn").addEventListener("click", logout);
  $("showAddressBtn").addEventListener("click", () => {
    $("addressForm").scrollIntoView({ behavior: "smooth" });
  });

  updateCheckoutAddresses();
}

async function saveAddress(event) {
  event.preventDefault();

  if (!token) {
    showToast("Please login first.");
    return;
  }

  const address = {
    fullName: $("addressName").value.trim(),
    phone: $("addressPhone").value.trim(),
    house: $("addressHouse").value.trim(),
    street: $("addressStreet").value.trim(),
    landmark: $("addressLandmark").value.trim(),
    city: $("addressCity").value.trim(),
    state: $("addressState").value.trim(),
    pincode: $("addressPincode").value.trim(),
    addressType: "Home"
  };

  try {
    await api(API.addresses, {
      method: "POST",
      body: JSON.stringify(address)
    });

    $("addressForm").reset();
    await loadProfile();
    showToast("Address saved successfully!");
  } catch (error) {
    showToast(error.message);
  }
}

function updateCheckoutAddresses() {
  const select = $("checkoutAddress");
  if (!select) return;

  select.innerHTML = '<option value="">Select saved address</option>';

  addresses.forEach((address, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent =
      `${address.fullName || "Address"} - ${address.city || ""}, ${address.pincode || ""}`;
    select.appendChild(option);
  });
}

async function loadOrders() {
  try {
    const data = await api(API.orders);
    const orders = Array.isArray(data) ? data : data.orders || [];

    $("ordersContent").innerHTML = `
      <h4>Your orders</h4>
      ${
        orders.length
          ? orders.map(order => `
            <div class="order-card">
              <strong>Order #${escapeHTML(String(order._id || "").slice(-7))}</strong>
              <p>Total: ${money(order.total)}</p>
              <p>Payment: ${escapeHTML(order.paymentMethod || "")} · ${escapeHTML(order.paymentStatus || "")}</p>
              <p>Status: ${escapeHTML(order.orderStatus || "")}</p>
            </div>
          `).join("")
          : '<p class="muted">You have not placed any orders yet.</p>'
      }
    `;
  } catch (error) {
    $("ordersContent").innerHTML = `<p class="muted">${escapeHTML(error.message)}</p>`;
  }
}

// ================= CHECKOUT AND PAYMENTS =================

function openCheckout() {
  if (!cart.length) {
    showToast("Your cart is empty.");
    return;
  }

  if (!token) {
    closeCart();
    openAccount();
    showToast("Please login before checkout.");
    return;
  }

  if (!addresses.length) {
    closeCart();
    openAccount();
    showToast("Please add a delivery address first.");
    return;
  }

  updateCheckoutAddresses();
  $("checkoutTotal").textContent = money(cartTotal());
  $("checkoutModal").classList.remove("hidden");
  closeCart();
}

function closeCheckout() {
  $("checkoutModal").classList.add("hidden");
}

async function placeOrder(event) {
  event.preventDefault();

  const addressIndex = $("checkoutAddress").value;
  const paymentMethod = document.querySelector(
    'input[name="paymentMethod"]:checked'
  )?.value;

  if (addressIndex === "" || !addresses[addressIndex]) {
    showToast("Please select a delivery address.");
    return;
  }

  if (!cart.length) {
    showToast("Your cart is empty.");
    return;
  }

  const selectedAddress = addresses[Number(addressIndex)];

  const orderPayload = {
    items: cart.map(item => ({
      product: item.id,
      productId: item.id,
      name: item.name,
      price: item.price,
      quantity: item.quantity,
      image: item.image
    })),
    address: selectedAddress,
    subtotal: cartSubtotal(),
    deliveryFee: deliveryFee(),
    total: cartTotal(),
    paymentMethod
  };

  const submitButton = $("checkoutForm").querySelector('button[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = "Processing...";

  try {
    if (paymentMethod === "COD") {
      await api(API.orders, {
        method: "POST",
        body: JSON.stringify(orderPayload)
      });

      cart = [];
      saveCart();
      closeCheckout();
      showToast("Your COD order has been placed!");
      await loadOrders();
      return;
    }

    await startRazorpayPayment(orderPayload);
  } catch (error) {
    showToast(error.message);
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Place order";
  }
}

async function startRazorpayPayment(orderPayload) {
  if (!window.Razorpay) {
    throw new Error("Payment service could not be loaded. Refresh and try again.");
  }

  const data = await api(API.createPayment, {
    method: "POST",
    body: JSON.stringify(orderPayload)
  });

  const paymentOrder = data.razorpayOrder || data.order || data;
  const key = data.key || data.keyId || data.razorpayKeyId;

  if (!key || !paymentOrder.id) {
    throw new Error("Payment setup response is incomplete. Check backend configuration.");
  }

  const checkout = new Razorpay({
    key,
    amount: paymentOrder.amount,
    currency: paymentOrder.currency || "INR",
    name: "GroceryHub",
    description: "Grocery order payment",
    order_id: paymentOrder.id,

    prefill: {
      name: currentUser?.name || "",
      email: currentUser?.email || "",
      contact: currentUser?.phone || ""
    },

    theme: { color: "#167c45" },

    handler: async function (response) {
      try {
        await api(API.verifyPayment, {
          method: "POST",
          body: JSON.stringify({
            ...response,
            razorpayOrderId: paymentOrder.id
          })
        });

        cart = [];
        saveCart();
        closeCheckout();
        showToast("Payment successful! Your order is confirmed.");
        await loadOrders();
      } catch (error) {
        showToast("Payment verification failed: " + error.message);
      }
    },

    modal: {
      ondismiss: () => showToast("Payment window closed.")
    }
  });

  checkout.open();
}

// ================= LOCATION =================

function detectLocation() {
  if (!navigator.geolocation) {
    showToast("Location detection is not supported by this browser.");
    return;
  }

  $("locationText").textContent = "Locating...";

  navigator.geolocation.getCurrentPosition(
    async position => {
      const { latitude, longitude } = position.coords;

      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`
        );
        const data = await response.json();
        const a = data.address || {};

        const place = [
          a.suburb || a.neighbourhood || a.village || a.town || a.city,
          a.state
        ].filter(Boolean).join(", ");

        $("locationText").textContent = place || "Location detected";
        showToast("Location detected.");
      } catch {
        $("locationText").textContent = "Location detected";
        showToast("Coordinates detected, but address lookup failed.");
      }
    },
    error => {
      $("locationText").textContent = "Set location";
      showToast(error.message || "Please allow location access.");
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

// ================= EVENT LISTENERS =================

function initializeApp() {
  $("year").textContent = new Date().getFullYear();

  $("searchInput").addEventListener("input", renderProducts);
  $("sortSelect").addEventListener("change", renderProducts);

  $("categoryList").addEventListener("click", event => {
    const button = event.target.closest("[data-category]");
    if (!button) return;

    selectedCategory = button.dataset.category;

    document.querySelectorAll(".category-card").forEach(card =>
      card.classList.toggle("active", card === button)
    );

    renderProducts();
  });

  $("shopNowBtn").addEventListener("click", () =>
    $("productsSection").scrollIntoView({ behavior: "smooth" })
  );

  $("cartBtn").addEventListener("click", openCart);
  $("closeCartBtn").addEventListener("click", closeCart);
  $("cartOverlay").addEventListener("click", closeCart);

  $("accountBtn").addEventListener("click", openAccount);
  $("closeAccountBtn").addEventListener("click", closeAccount);

  $("loginTab").addEventListener("click", showLoginTab);
  $("registerTab").addEventListener("click", showRegisterTab);

  $("loginForm").addEventListener("submit", async event => {
    event.preventDefault();
    await login($("loginEmail").value.trim(), $("loginPassword").value);
  });

  $("registerForm").addEventListener("submit", registerUser);
  $("verifyOtpBtn").addEventListener("click", verifyOtp);
  $("resendOtpBtn").addEventListener("click", resendOtp);
  $("addressForm").addEventListener("submit", saveAddress);

  $("checkoutBtn").addEventListener("click", openCheckout);
  $("closeCheckoutBtn").addEventListener("click", closeCheckout);
  $("checkoutForm").addEventListener("submit", placeOrder);

  $("locationBtn").addEventListener("click", detectLocation);

  $("googleLoginBtn").addEventListener("click", () => {
    if (!CONFIG.GOOGLE_CLIENT_ID) {
      showToast("Add your Google Client ID in config.js first.");
      return;
    }

    if (window.google?.accounts?.id) {
      google.accounts.id.prompt();
    } else {
      showToast("Google sign-in is loading. Please try again.");
    }
  });

  renderCart();
  loadProducts();

  if (token) {
    loadProfile();
  }

  initializeGoogleLogin();
}

document.addEventListener("DOMContentLoaded", initializeApp);

