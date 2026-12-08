'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const { after, before, test } = require('node:test');
const handler = require('../server');

const server = http.createServer(handler);
let baseUrl;

before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
});

test('staff order access requires a configured authenticated session', async () => {
  const previous = {
    databaseUrl: process.env.DATABASE_URL,
    password: process.env.PK_STAFF_PASSWORD,
    sessionSecret: process.env.PK_SESSION_SECRET
  };
  delete process.env.DATABASE_URL;
  delete process.env.PK_STAFF_PASSWORD;
  delete process.env.PK_SESSION_SECRET;

  try {
    const ordersWithoutSession = await fetch(`${baseUrl}/api/orders`);
    assert.equal(ordersWithoutSession.status, 401);

    const unconfiguredLogin = await fetch(`${baseUrl}/api/staff/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'test-password' })
    });
    assert.equal(unconfiguredLogin.status, 503);

    process.env.PK_STAFF_PASSWORD = 'test-password';
    process.env.PK_SESSION_SECRET = 'test-session-secret-with-at-least-32-characters';

    const wrongPassword = await fetch(`${baseUrl}/api/staff/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong-password' })
    });
    assert.equal(wrongPassword.status, 401);

    const login = await fetch(`${baseUrl}/api/staff/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'test-password' })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie');
    assert.match(cookie, /pk_staff_session=.*HttpOnly/);

    const ordersWithSessionButNoDatabase = await fetch(`${baseUrl}/api/orders`, {
      headers: { Cookie: cookie.split(';')[0] }
    });
    assert.equal(ordersWithSessionButNoDatabase.status, 503);
  } finally {
    if (previous.databaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous.databaseUrl;
    if (previous.password === undefined) delete process.env.PK_STAFF_PASSWORD;
    else process.env.PK_STAFF_PASSWORD = previous.password;
    if (previous.sessionSecret === undefined) delete process.env.PK_SESSION_SECRET;
    else process.env.PK_SESSION_SECRET = previous.sessionSecret;
  }
});
