# Msosi Chap

The site is separated into HTML, CSS, and JavaScript and includes a Node.js API backed by Neon PostgreSQL.

## Run locally

1. Install Node.js if it is not already installed.
2. From this folder, run `npm start`.
3. Open `http://127.0.0.1:3000` in your browser. Do not open `index.html` directly; the forms and tracking use the backend API.

Orders, table reservations, and catering requests are stored in PostgreSQL. The database schema is in `db/schema.sql`.

## Database setup

The Vercel project is connected to a Neon PostgreSQL resource, which supplies `DATABASE_URL` to Vercel. To initialize its tables locally:

1. Run `vercel env pull .env.local --environment production` to obtain the database connection string. Keep `.env.local` private; it is excluded from Git and Vercel uploads.
2. Run `npm run db:migrate`; it loads `.env.local` when present, or uses `DATABASE_URL` from the environment.

The migration is idempotent and creates the `orders`, `reservations`, and `catering_requests` tables and the order lookup index. It does not import data from the old temporary JSON store.

## Staff authentication

The kitchen display and staff entry points now require server-side authentication. In the Vercel project's Environment Variables, set:

- `PK_STAFF_PASSWORD` to a strong, unique staff password.
- `PK_SESSION_SECRET` to a random secret of at least 32 characters.

Set these for Production and Preview, then redeploy. Do not send passwords in chat or commit them to source control. The staff session is an HTTP-only, same-site cookie that expires after eight hours. Customer order tracking returns only the order status, type, and total; it does not expose customer contact details.

## Configure payment instructions

Checkout supports M-Pesa, Airtel Money, Mixx by Yas, HaloPesa, bank transfer, and cash on delivery. Bank and mobile-money orders use manual payment: the customer receives the configured transfer details and staff must confirm receipt. This does not initiate or verify a transfer through a payment gateway.

Set these environment variables before starting the server; do not put real account details in source control:

- For each wallet you accept, set its number and optionally its account name: `PK_MPESA_NUMBER` / `PK_MPESA_NAME`, `PK_AIRTEL_MONEY_NUMBER` / `PK_AIRTEL_MONEY_NAME`, `PK_MIXX_NUMBER` / `PK_MIXX_NAME`, and `PK_HALOPESA_NUMBER` / `PK_HALOPESA_NAME`.
- `PK_BANK_NAME`, `PK_BANK_ACCOUNT_NAME`, and `PK_BANK_ACCOUNT_NUMBER`

If you use one receiving number for every wallet, you can instead set `PK_MOBILE_MONEY_NUMBER` and optionally `PK_MOBILE_MONEY_NAME` as shared defaults. Provider-specific values take precedence. For example, set them in the terminal session before running `npm start`. If the relevant details are missing, checkout blocks that payment option and tells the customer to contact the restaurant. Restart the server after changing the variables.

## API

- `GET /api/health` — database connectivity status
- `GET /api/payment-instructions` — configured mobile-money and bank-transfer instructions
- `POST /api/staff/login` — create an authenticated staff session
- `POST /api/staff/logout` — clear the staff session
- `GET /api/orders` — latest orders for the kitchen display (staff session required)
- `GET /api/orders/:orderNumber` — public order tracking with limited fields
- `POST /api/orders` — save an order
- `POST /api/reservations` — save a table reservation request
- `POST /api/catering` — save a catering request

The checkout records orders and offers WhatsApp confirmation. Orders paid by bank transfer or mobile money remain `Awaiting manual confirmation`; no payment provider or automated payment verification is configured.

## Deploy to Vercel

Vercel runs the Node.js handler in `server.js`; `vercel.json` includes the HTML, CSS, and JavaScript assets needed by that handler. The production project uses the Neon database resource connected through the Vercel Marketplace.

Set the staff authentication variables above and any payment account environment variables listed in this README under Settings → Environment Variables. Never commit credentials or connection strings.

**Payment limitation:** bank and mobile-money payments are manual; the site does not initiate or verify payments through a payment gateway.
