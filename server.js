'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {
  createHash,
  createHmac,
  randomInt,
  timingSafeEqual
} = require('node:crypto');
const database = require('./db/store');

const host = '127.0.0.1';
const port = Number(process.env.PORT || 3000);

function sendJson(response, statusCode, payload, headers = {}) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  });
  response.end(JSON.stringify(payload));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', chunk => {
      body += chunk;
      if (body.length > 64 * 1024) {
        reject(Object.assign(new Error('Request body is too large.'), { statusCode: 413 }));
        request.destroy();
      }
    });
    request.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(Object.assign(new Error('Request body must be valid JSON.'), { statusCode: 400 }));
      }
    });
    request.on('error', reject);
  });
}

function requiredText(value, field, maxLength = 500) {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw Object.assign(new Error(`${field} is required and must be at most ${maxLength} characters.`), {
      statusCode: 400
    });
  }
  return value.trim();
}

function createOrderNumber() {
  return `RST-${randomInt(10000, 100000)}`;
}

function isStaffAuthConfigured() {
  return Boolean(
    process.env.PK_STAFF_PASSWORD &&
    process.env.PK_SESSION_SECRET &&
    Buffer.byteLength(process.env.PK_SESSION_SECRET) >= 32
  );
}

function passwordMatches(candidate, expected) {
  const candidateDigest = createHash('sha256').update(candidate).digest();
  const expectedDigest = createHash('sha256').update(expected).digest();
  return timingSafeEqual(candidateDigest, expectedDigest);
}

function createStaffSession(expiresAt) {
  const signature = createHmac('sha256', process.env.PK_SESSION_SECRET)
    .update(expiresAt)
    .digest('hex');
  return `${expiresAt}.${signature}`;
}

function isStaffAuthenticated(request) {
  if (!isStaffAuthConfigured()) {
    return false;
  }

  const cookie = (request.headers.cookie || '')
    .split(';')
    .map(part => part.trim())
    .find(part => part.startsWith('pk_staff_session='));
  if (!cookie) {
    return false;
  }

  const [expiresAt, signature] = cookie.slice('pk_staff_session='.length).split('.');
  if (!/^\d+$/.test(expiresAt || '') || !/^[a-f0-9]{64}$/.test(signature || '')) {
    return false;
  }
  if (Number(expiresAt) <= Date.now()) {
    return false;
  }

  const expected = createHmac('sha256', process.env.PK_SESSION_SECRET)
    .update(expiresAt)
    .digest('hex');
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

async function createOrder(order) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await database.createOrder({
        ...order,
        orderNumber: createOrderNumber()
      });
    } catch (error) {
      if (error.code !== '23505' || attempt === 4) {
        throw error;
      }
    }
  }

  throw new Error('Could not generate a unique order number.');
}

function getPaymentInstructions() {
  const defaultNumber = process.env.PK_MOBILE_MONEY_NUMBER || '';
  const defaultName = process.env.PK_MOBILE_MONEY_NAME || '';
  const wallet = (number, name) => ({
    number: process.env[number] || defaultNumber,
    accountName: process.env[name] || defaultName
  });

  return {
    mobileMoney: {
      'M-Pesa': wallet('PK_MPESA_NUMBER', 'PK_MPESA_NAME'),
      'Airtel Money': wallet('PK_AIRTEL_MONEY_NUMBER', 'PK_AIRTEL_MONEY_NAME'),
      'Mixx by Yas': wallet('PK_MIXX_NUMBER', 'PK_MIXX_NAME'),
      HaloPesa: wallet('PK_HALOPESA_NUMBER', 'PK_HALOPESA_NAME')
    },
    bankTransfer: {
      bankName: process.env.PK_BANK_NAME || '',
      accountName: process.env.PK_BANK_ACCOUNT_NAME || '',
      accountNumber: process.env.PK_BANK_ACCOUNT_NUMBER || ''
    }
  };
}

async function handleApi(request, response, pathname) {
  if (request.method === 'GET' && pathname === '/api/health') {
    await database.checkConnection();
    return sendJson(response, 200, { status: 'ok' });
  }

  if (request.method === 'GET' && pathname === '/api/payment-instructions') {
    return sendJson(response, 200, getPaymentInstructions());
  }

  if (request.method === 'POST' && pathname === '/api/staff/login') {
    if (!isStaffAuthConfigured()) {
      return sendJson(response, 503, {
        error: 'Staff login is not configured. Set PK_STAFF_PASSWORD and a 32-character PK_SESSION_SECRET.'
      });
    }

    const body = await readJson(request);
    const password = requiredText(body.password, 'Password', 256);
    if (!passwordMatches(password, process.env.PK_STAFF_PASSWORD)) {
      return sendJson(response, 401, { error: 'Invalid staff password.' });
    }

    const expiresAt = String(Date.now() + 8 * 60 * 60 * 1000);
    const secure = process.env.VERCEL ? '; Secure' : '';
    const cookie = `pk_staff_session=${createStaffSession(expiresAt)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure}`;
    return sendJson(response, 200, { authenticated: true }, { 'Set-Cookie': cookie });
  }

  if (request.method === 'POST' && pathname === '/api/staff/logout') {
    return sendJson(
      response,
      200,
      { authenticated: false },
      { 'Set-Cookie': 'pk_staff_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' }
    );
  }

  if (request.method === 'GET' && pathname === '/api/orders') {
    if (!isStaffAuthenticated(request)) {
      return sendJson(response, 401, { error: 'Staff sign-in required.' });
    }
    return sendJson(response, 200, await database.listOrders(50));
  }

  if (request.method === 'POST' && pathname === '/api/orders') {
    const body = await readJson(request);
    const name = requiredText(body.name, 'Name', 100);
    const phone = requiredText(body.phone, 'Phone', 30);
    const type = requiredText(body.type, 'Order type', 30);
    const payment = requiredText(body.payment, 'Payment method', 50);
    const paymentMethods = [
      'M-Pesa',
      'Airtel Money',
      'Mixx by Yas',
      'HaloPesa',
      'Bank transfer',
      'Cash on delivery'
    ];
    if (!paymentMethods.includes(payment)) {
      throw Object.assign(new Error('Choose a supported payment method.'), { statusCode: 400 });
    }
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length || items.length > 50 || items.some(item => typeof item !== 'string' || !item.trim())) {
      throw Object.assign(new Error('The order must contain between 1 and 50 valid items.'), { statusCode: 400 });
    }
    const total = Number(body.total);
    if (!Number.isFinite(total) || total <= 0) {
      throw Object.assign(new Error('Order total must be greater than zero.'), { statusCode: 400 });
    }

    const order = await createOrder({
      createdAt: new Date().toISOString(),
      status: 'Order received',
      paymentStatus: payment === 'Cash on delivery' ? 'Due on delivery' : 'Awaiting manual confirmation',
      name,
      phone,
      type,
      address: typeof body.address === 'string' ? body.address.trim().slice(0, 500) : '',
      payment,
      total,
      items: items.map(item => item.trim().slice(0, 200)),
      note: typeof body.note === 'string' ? body.note.trim().slice(0, 500) : ''
    });
    return sendJson(response, 201, order);
  }

  const orderMatch = pathname.match(/^\/api\/orders\/([^/]+)$/);
  if (request.method === 'GET' && orderMatch) {
    const orderNumber = decodeURIComponent(orderMatch[1]).toUpperCase();
    const order = await database.findOrderForTracking(orderNumber);
    if (!order) {
      return sendJson(response, 404, { error: 'Order not found.' });
    }
    return sendJson(response, 200, order);
  }

  if (request.method === 'POST' && pathname === '/api/reservations') {
    const body = await readJson(request);
    const reservation = {
      id: `RES-${Date.now()}-${randomInt(100, 1000)}`,
      createdAt: new Date().toISOString(),
      name: requiredText(body.name, 'Name', 100),
      phone: requiredText(body.phone, 'Phone', 30),
      date: requiredText(body.date, 'Date', 20),
      time: requiredText(body.time, 'Time', 20),
      guests: Number(body.guests),
      request: typeof body.request === 'string' ? body.request.trim().slice(0, 500) : ''
    };
    if (!Number.isInteger(reservation.guests) || reservation.guests < 1 || reservation.guests > 20) {
      throw Object.assign(new Error('Guest count must be between 1 and 20.'), { statusCode: 400 });
    }
    await database.createReservation(reservation);
    return sendJson(response, 201, { id: reservation.id, message: 'Reservation request saved.' });
  }

  if (request.method === 'POST' && pathname === '/api/catering') {
    const body = await readJson(request);
    const cateringRequest = {
      id: `CAT-${Date.now()}-${randomInt(100, 1000)}`,
      createdAt: new Date().toISOString(),
      name: requiredText(body.name, 'Name', 100),
      phone: requiredText(body.phone, 'Phone', 30),
      event: requiredText(body.event, 'Event type', 100),
      date: requiredText(body.date, 'Date', 20),
      guests: Number(body.guests),
      location: requiredText(body.location, 'Location', 300),
      budget: typeof body.budget === 'string' ? body.budget.trim().slice(0, 100) : ''
    };
    if (!Number.isInteger(cateringRequest.guests) || cateringRequest.guests < 10 || cateringRequest.guests > 10000) {
      throw Object.assign(new Error('Guest count must be between 10 and 10,000.'), { statusCode: 400 });
    }
    await database.createCateringRequest(cateringRequest);
    return sendJson(response, 201, { id: cateringRequest.id, message: 'Catering request saved.' });
  }

  return sendJson(response, 404, { error: 'API route not found.' });
}

const staticFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/script.js', ['script.js', 'text/javascript; charset=utf-8']],
  ['/payments.js', ['payments.js', 'text/javascript; charset=utf-8']]
]);

async function handler(request, response) {
  try {
    const url = new URL(request.url, `http://${request.headers.host || host}`);
    const pathname = url.pathname;
    if (pathname.startsWith('/api/')) {
      return await handleApi(request, response, pathname);
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return sendJson(response, 405, { error: 'Method not allowed.' });
    }

    const asset = staticFiles.get(decodeURIComponent(pathname));
    if (!asset) {
      return sendJson(response, 404, { error: 'Page not found.' });
    }
    const [fileName, contentType] = asset;
    const content = fs.readFileSync(path.join(__dirname, fileName));
    response.writeHead(200, {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache'
    });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch (error) {
    if (!response.headersSent) {
      sendJson(response, error.statusCode || 500, {
        error: error.statusCode ? error.message : 'The server could not process the request.'
      });
    } else {
      response.destroy(error);
    }
    if (!error.statusCode) {
      console.error(error);
    }
  }
}

module.exports = handler;

if (require.main === module) {
  const server = http.createServer(handler);
  server.listen(port, host, () => {
    console.log(`Msosi Chap is running at http://${host}:${port}`);
  });
}
