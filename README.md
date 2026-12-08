# Msosi Chap

The site is separated into HTML, CSS, and JavaScript and includes a small Node.js backend. No extra packages are required.

## Run locally

1. Install Node.js if it is not already installed.
2. From this folder, run `npm start`.
3. Open `http://127.0.0.1:3000` in your browser. Do not open `index.html` directly; the forms and tracking use the backend API.

The server stores orders, table reservations, and catering requests in `data/store.json`. That file is created automatically and is excluded from source control.

## Configure payment instructions

Checkout supports M-Pesa, Airtel Money, Mixx by Yas, HaloPesa, bank transfer, and cash on delivery. Bank and mobile-money orders use manual payment: the customer receives the configured transfer details and staff must confirm receipt. This does not initiate or verify a transfer through a payment gateway.

Set these environment variables before starting the server; do not put real account details in source control:

- For each wallet you accept, set its number and optionally its account name: `PK_MPESA_NUMBER` / `PK_MPESA_NAME`, `PK_AIRTEL_MONEY_NUMBER` / `PK_AIRTEL_MONEY_NAME`, `PK_MIXX_NUMBER` / `PK_MIXX_NAME`, and `PK_HALOPESA_NUMBER` / `PK_HALOPESA_NAME`.
- `PK_BANK_NAME`, `PK_BANK_ACCOUNT_NAME`, and `PK_BANK_ACCOUNT_NUMBER`

If you use one receiving number for every wallet, you can instead set `PK_MOBILE_MONEY_NUMBER` and optionally `PK_MOBILE_MONEY_NAME` as shared defaults. Provider-specific values take precedence. For example, set them in the terminal session before running `npm start`. If the relevant details are missing, checkout blocks that payment option and tells the customer to contact the restaurant. Restart the server after changing the variables.

## API

- `GET /api/health` — backend status
- `GET /api/payment-instructions` — configured mobile-money and bank-transfer instructions
- `GET /api/orders` — latest orders for the kitchen display
- `GET /api/orders/:orderNumber` — look up an order
- `POST /api/orders` — save an order
- `POST /api/reservations` — save a table reservation request
- `POST /api/catering` — save a catering request

The checkout records orders and offers WhatsApp confirmation. Orders paid by bank transfer or mobile money remain `Awaiting manual confirmation`; no payment provider or automated payment verification is configured. The server currently binds to localhost and is intended for local use, not direct public deployment.

## Deploy to Vercel

The root `vercel.json` routes `/api/*` requests to a Node.js function and lets Vercel serve the site's static files. Import this repository into Vercel or run `vercel` from the project directory; no build command or additional package is required.

Add the payment environment variables listed above in the Vercel project's Settings → Environment Variables. Never commit payment account details.

**Production limitations:** orders, reservations, and catering requests are stored in a local JSON file. On Vercel that file is placed under the function's temporary directory, which is not durable or shared between function instances. Do not use this deployment for real customer transactions until the store uses a persistent database. Also, the kitchen order-list endpoint and order lookup currently have no server-side staff authentication; the client-side PIN does not protect API data. Secure these endpoints before using the deployment with real customer information.
