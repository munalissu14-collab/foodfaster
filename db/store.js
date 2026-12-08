'use strict';

const { neon } = require('@neondatabase/serverless');

let connectionString;
let sql;

function getSql() {
  if (!process.env.DATABASE_URL) {
    throw Object.assign(new Error('DATABASE_URL is not configured.'), { statusCode: 503 });
  }

  if (!sql || connectionString !== process.env.DATABASE_URL) {
    connectionString = process.env.DATABASE_URL;
    sql = neon(connectionString);
  }

  return sql;
}

function mapOrder(row) {
  return {
    orderNumber: row.order_number,
    createdAt: new Date(row.created_at).toISOString(),
    status: row.status,
    paymentStatus: row.payment_status,
    name: row.name,
    phone: row.phone,
    type: row.order_type,
    address: row.address,
    payment: row.payment,
    total: Number(row.total),
    items: typeof row.items === 'string' ? JSON.parse(row.items) : row.items,
    note: row.note
  };
}

async function checkConnection() {
  await getSql()`SELECT 1`;
}

async function createOrder(order) {
  const rows = await getSql()`
    INSERT INTO orders (
      order_number, created_at, status, payment_status, name, phone,
      order_type, address, payment, total, items, note
    ) VALUES (
      ${order.orderNumber}, ${order.createdAt}, ${order.status}, ${order.paymentStatus},
      ${order.name}, ${order.phone}, ${order.type}, ${order.address}, ${order.payment},
      ${order.total}, ${JSON.stringify(order.items)}::jsonb, ${order.note}
    )
    RETURNING order_number, created_at, status, payment_status, name, phone,
      order_type, address, payment, total, items, note
  `;

  if (!rows[0]) {
    throw new Error('The database did not return the saved order.');
  }
  return mapOrder(rows[0]);
}

async function listOrders(limit) {
  const rows = await getSql()`
    SELECT order_number, created_at, status, payment_status, name, phone,
      order_type, address, payment, total, items, note
    FROM orders
    ORDER BY created_at DESC
    LIMIT ${limit}
  `;
  return rows.map(mapOrder);
}

async function findOrderForTracking(orderNumber) {
  const rows = await getSql()`
    SELECT order_number, status, order_type, total
    FROM orders
    WHERE order_number = ${orderNumber}
    LIMIT 1
  `;
  if (!rows[0]) {
    return null;
  }
  return {
    orderNumber: rows[0].order_number,
    status: rows[0].status,
    type: rows[0].order_type,
    total: Number(rows[0].total)
  };
}

async function createReservation(reservation) {
  await getSql()`
    INSERT INTO reservations (
      id, created_at, name, phone, reservation_date, reservation_time, guests, request
    ) VALUES (
      ${reservation.id}, ${reservation.createdAt}, ${reservation.name}, ${reservation.phone},
      ${reservation.date}, ${reservation.time}, ${reservation.guests}, ${reservation.request}
    )
  `;
}

async function createCateringRequest(request) {
  await getSql()`
    INSERT INTO catering_requests (
      id, created_at, name, phone, event, event_date, guests, location, budget
    ) VALUES (
      ${request.id}, ${request.createdAt}, ${request.name}, ${request.phone},
      ${request.event}, ${request.date}, ${request.guests}, ${request.location}, ${request.budget}
    )
  `;
}

module.exports = {
  checkConnection,
  createCateringRequest,
  createOrder,
  createReservation,
  findOrderForTracking,
  listOrders
};
