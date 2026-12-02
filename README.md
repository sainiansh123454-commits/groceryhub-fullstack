# GroceryHub

A full-stack grocery shopping starter with a premium green-and-white interface.

## Features
- Customer registration/login using email + password
- Email OTP and SMS OTP verification (SMTP + Twilio credentials required)
- Google sign-in (Google Identity Services)
- Customer profile, saved addresses, browser geolocation
- Product catalogue, search, category filters, cart and checkout
- Cash on Delivery and Razorpay online payment integration
- Order history and order status
- Admin product/order management (admin role)

## Stack
- Frontend: HTML, CSS, vanilla JavaScript
- Backend: Node.js, Express, MongoDB/Mongoose
- Authentication: JWT, bcrypt, Google ID token verification
- OTP: Nodemailer + Twilio
- Payments: Razorpay

## 1. Requirements
Install Node.js 18+ and create a MongoDB Atlas database (or use local MongoDB).

## 2. Backend setup
```bash
cd backend
npm install
cp .env.example .env
```
Fill in `.env`. At minimum set `MONGO_URI`, `JWT_SECRET`, `CLIENT_ORIGIN`.
Start:
```bash
npm run dev
```
The API runs at `http://localhost:5000`.

## 3. Frontend setup
Open `frontend/config.js` and set `API_BASE` to `http://localhost:5000/api`.
Serve the frontend folder using a local static server, e.g. VS Code Live Server. Do not open `index.html` as a `file://` URL.

## 4. Configure authentication providers
- Email OTP: set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`.
- SMS OTP: create a Twilio account and set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`. Phone numbers must be in E.164 format, e.g. `+919876543210`.
- Google login: create a Google OAuth Web client ID, set `GOOGLE_CLIENT_ID` in backend `.env` and the same ID in `frontend/config.js`.
- If a provider is not configured, that delivery/login option returns a clear error; password login still works.

## 5. Configure Razorpay
Create Razorpay test keys. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in backend `.env`, and `RAZORPAY_KEY_ID` in `frontend/config.js`. Use test mode until the integration is verified. Never put the secret key in frontend code.

## 6. Create an admin
Register a normal account first. Then in MongoDB, change that user's `role` field from `customer` to `admin`. Admin APIs require an admin JWT.

## 7. Deployment
- Deploy `backend` to Render. Set all environment variables in Render dashboard.
- Deploy `frontend` to Vercel as a static site. Set `API_BASE` in `frontend/config.js` to your Render API URL + `/api`.
- Add your Vercel domain to `CLIENT_ORIGIN`.
- Use HTTPS URLs for production callbacks and browser geolocation.

## Important
This is a working starter, not a production-certified commerce system. Before accepting real payments or customer data, add rate limiting, monitoring, backups, privacy/terms pages, delivery-zone validation, tax/invoice rules, and security review. Do not commit `.env` or real API secrets.
