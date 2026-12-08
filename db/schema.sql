CREATE TABLE IF NOT EXISTS orders (
  order_number text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL,
  payment_status text NOT NULL,
  name text NOT NULL,
  phone text NOT NULL,
  order_type text NOT NULL,
  address text NOT NULL DEFAULT '',
  payment text NOT NULL,
  total numeric(12, 2) NOT NULL CHECK (total > 0),
  items jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array'),
  note text NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS orders_created_at_idx ON orders (created_at DESC);

CREATE TABLE IF NOT EXISTS reservations (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  name text NOT NULL,
  phone text NOT NULL,
  reservation_date text NOT NULL,
  reservation_time text NOT NULL,
  guests integer NOT NULL CHECK (guests BETWEEN 1 AND 20),
  request text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS catering_requests (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  name text NOT NULL,
  phone text NOT NULL,
  event text NOT NULL,
  event_date text NOT NULL,
  guests integer NOT NULL CHECK (guests BETWEEN 10 AND 10000),
  location text NOT NULL,
  budget text NOT NULL DEFAULT ''
);
