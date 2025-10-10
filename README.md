# ==============================
# REPO STRUCTURE (copy/paste)
# ==============================
# Create these files & folders in your GitHub repo root:
#
# .gitignore
# README.md
#
# backend/
#   package.json
#   server.js
#   .env.example
#   pos_adapters/
#     sample.js
#
# frontend/
#   common.js
#   style.css
#   index.html
#   auth.html
#   dashboard.html
#   kitchen.html
#
# .github/
#   workflows/
#     deploy-backend.yml
#     deploy-frontend-netlify.yml


############################
# .gitignore
############################
# Node
node_modules/
npm-debug.log*
yarn.lock
pnpm-lock.yaml

# Env & secrets
.env
*.env

# Build artefacts
dist/
build/

# SQLite & uploads
backend/milky.db
backend/uploads/

# OS files
.DS_Store
Thumbs.db


############################
# README.md
############################
# Milky Digital Menu

Full-stack multi-tenant digital menu for restaurants with:
- Email/password auth, JWT
- Restaurant branding (colors + logo)
- Public menu page with Milky AI ChatBot widget
- Dashboard for menu, inventory, and orders
- KDS (kitchen tablet page)
- POS integration hook/adapter structure

## Run locally

### Backend
```bash
cd backend
npm install
cp .env.example .env
# edit .env (JWT_SECRET, BASE_URL)
npm start
```
Backend runs at `http://localhost:5000` and creates `milky.db` (SQLite).

### Frontend
Open these files directly in a browser (or serve statically):
- `frontend/auth.html` – register/login restaurant
- `frontend/dashboard.html` – manage restaurant
- `frontend/index.html?restaurantId=1` – public menu
- `frontend/kitchen.html?restaurantId=1` – KDS view

> For Wix, deploy `frontend/index.html` to Netlify/Vercel and embed via iFrame. Point `API_BASE` to deployed backend domain (set `window.__API_BASE__` in Wix page before the iFrame if needed).

## Deploy (Auto)

### Frontend → Netlify
Set repo secrets:
- `NETLIFY_AUTH_TOKEN`
- `NETLIFY_SITE_ID`

### Backend → Render (Deploy Hook)
Set repo secret:
- `RENDER_DEPLOY_HOOK_URL`

Workflows are in `.github/workflows/`.

## Security
- Don’t commit `.env` or `milky.db`.
- Use HTTPS and restrict CORS in production.


############################
# backend/package.json
############################
{
  "name": "milky-backend",
  "version": "1.0.0",
  "main": "server.js",
  "type": "module",
  "scripts": {
    "start": "node server.js"
  },
  "dependencies": {
    "bcryptjs": "^2.4.3",
    "cors": "^2.8.5",
    "dotenv": "^16.4.0",
    "express": "^4.19.2",
    "jsonwebtoken": "^9.0.2",
    "multer": "^1.4.5-lts.1",
    "sqlite3": "^5.1.7"
  }
}


############################
# backend/.env.example
############################
PORT=5000
JWT_SECRET=replace_with_long_random_string
BASE_URL=http://localhost:5000


############################
# backend/pos_adapters/sample.js
############################
// Minimal sample POS adapter. Expand per vendor.
export async function pushOrderToPOS({ restaurant, order, items }) {
  // Example: send to external POS API
  // fetch(restaurant.pos_api_url, { headers: { 'Authorization': 'Bearer ' + restaurant.pos_api_key }, body: JSON.stringify({order, items}) })
  console.log('[POS] Pushing order to vendor for restaurant', restaurant.name, { orderId: order.id, items: items.length });
  return { ok: true };
}


############################
# backend/server.js
############################
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import { fileURLToPath } from 'url';
import { pushOrderToPOS } from './pos_adapters/sample.js';

dotenv.config();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret';
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

// Storage for logos
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadDir),
  filename: (_, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
    cb(null, `logo-${unique}${ext}`);
  }
});
const upload = multer({ storage });

// SQLite init
let db;
(async () => {
  db = await open({ filename: path.join(__dirname, 'milky.db'), driver: sqlite3.Database });
  await db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS restaurants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      brand_primary TEXT DEFAULT '#f59e0b',
      brand_secondary TEXT DEFAULT '#f55d8e',
      logo_url TEXT,
      pos_vendor TEXT,
      pos_api_url TEXT,
      pos_api_key TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      price INTEGER NOT NULL,
      category TEXT,
      allergens TEXT,
      available INTEGER DEFAULT 1,
      image_url TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL,
      table_label TEXT,
      status TEXT DEFAULT 'new',
      total INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      menu_item_id INTEGER NOT NULL,
      qty INTEGER NOT NULL,
      price_each INTEGER NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS inventory_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      restaurant_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      unit TEXT DEFAULT 'pcs',
      quantity REAL DEFAULT 0,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      inventory_item_id INTEGER NOT NULL,
      delta REAL NOT NULL,
      reason TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id) ON DELETE CASCADE
    );
  `);

  // Seed one admin if none
  const admin = await db.get('SELECT * FROM users WHERE role = "admin" LIMIT 1');
  if (!admin) {
    const hash = await bcrypt.hash('admin123', 10);
    await db.run('INSERT INTO users(email, password_hash, role) VALUES(?,?,?)', ['admin@milky.app', hash, 'admin']);
    console.log('Seeded admin user: admin@milky.app / admin123');
  }
})();

// Helpers
function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
}

async function auth(req, res, next) {
  const hdr = req.headers.authorization || '';
  const token = hdr.startsWith('Bearer ') ? hdr.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

// Auth
app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, password, restaurantName } = req.body;
    if (!email || !password || !restaurantName) return res.status(400).json({ error: 'Missing fields' });
    const exists = await db.get('SELECT id FROM users WHERE email = ?', [email]);
    if (exists) return res.status(409).json({ error: 'Email already registered' });
    const hash = await bcrypt.hash(password, 10);
    const result = await db.run('INSERT INTO users(email, password_hash, role) VALUES(?,?,?)', [email, hash, 'owner']);
    const userId = result.lastID;
    const r = await db.run('INSERT INTO restaurants(owner_user_id, name) VALUES(?,?)', [userId, restaurantName]);
    const token = signToken({ id: userId, role: 'owner' });
    res.json({ token, user: { id: userId, email, role: 'owner' }, restaurantId: r.lastID });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await db.get('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
    const token = signToken(user);
    const restaurant = await db.get('SELECT * FROM restaurants WHERE owner_user_id = ? LIMIT 1', [user.id]);
    res.json({ token, user: { id: user.id, email: user.email, role: user.role }, restaurant });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Login failed' });
  }
});

// Admin – list all restaurants
app.get('/api/admin/restaurants', auth, requireAdmin, async (req, res) => {
  const rows = await db.all('SELECT r.*, u.email as owner_email FROM restaurants r JOIN users u ON r.owner_user_id = u.id ORDER BY r.created_at DESC');
  res.json(rows);
});

// Restaurant – get/update own profile
app.get('/api/restaurants/me', auth, async (req, res) => {
  const restaurant = await db.get('SELECT * FROM restaurants WHERE owner_user_id = ? LIMIT 1', [req.user.id]);
  res.json(restaurant || null);
});

app.put('/api/restaurants/me', auth, async (req, res) => {
  const { name, brand_primary, brand_secondary, pos_vendor, pos_api_url, pos_api_key } = req.body;
  const restaurant = await db.get('SELECT * FROM restaurants WHERE owner_user_id = ? LIMIT 1', [req.user.id]);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
  await db.run(
    'UPDATE restaurants SET name = COALESCE(?, name), brand_primary = COALESCE(?, brand_primary), brand_secondary = COALESCE(?, brand_secondary), pos_vendor = COALESCE(?, pos_vendor), pos_api_url = COALESCE(?, pos_api_url), pos_api_key = COALESCE(?, pos_api_key) WHERE id = ?',
    [name, brand_primary, brand_secondary, pos_vendor, pos_api_url, pos_api_key, restaurant.id]
  );
  const updated = await db.get('SELECT * FROM restaurants WHERE id = ?', [restaurant.id]);
  res.json(updated);
});

// Logo upload
app.post('/api/restaurants/me/logo', auth, upload.single('logo'), async (req, res) => {
  const restaurant = await db.get('SELECT * FROM restaurants WHERE owner_user_id = ? LIMIT 1', [req.user.id]);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
  const url = `${BASE_URL}/uploads/${req.file.filename}`;
  await db.run('UPDATE restaurants SET logo_url = ? WHERE id = ?', [url, restaurant.id]);
  res.json({ logo_url: url });
});

// Public Menu – by restaurant id
app.get('/api/menu', async (req, res) => {
  const restaurantId = Number(req.query.restaurantId);
  if (!restaurantId) return res.status(400).json({ error: 'restaurantId required' });
  const items = await db.all('SELECT * FROM menu_items WHERE restaurant_id = ? AND available = 1 ORDER BY id DESC', [restaurantId]);
  const restaurant = await db.get('SELECT * FROM restaurants WHERE id = ?', [restaurantId]);
  res.json({ restaurant, items });
});

// Owner Menu CRUD
app.get('/api/menu/me', auth, async (req, res) => {
  const restaurant = await db.get('SELECT id FROM restaurants WHERE owner_user_id = ? LIMIT 1', [req.user.id]);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
  const items = await db.all('SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY id DESC', [restaurant.id]);
  res.json(items);
});

app.post('/api/menu/me', auth, async (req, res) => {
  const restaurant = await db.get('SELECT id FROM restaurants WHERE owner_user_id = ? LIMIT 1', [req.user.id]);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
  const { name, description, price, category, allergens, available, image_url } = req.body;
  const result = await db.run(
    'INSERT INTO menu_items(restaurant_id, name, description, price, category, allergens, available, image_url) VALUES(?,?,?,?,?,?,?,?)',
    [restaurant.id, name, description || '', price, category || '', allergens || '', available ? 1 : 0, image_url || '']
  );
  const item = await db.get('SELECT * FROM menu_items WHERE id = ?', [result.lastID]);
  res.json(item);
});

app.put('/api/menu/me/:id', auth, async (req, res) => {
  const { id } = req.params;
  const restaurant = await db.get('SELECT id FROM restaurants WHERE owner_user_id = ? LIMIT 1', [req.user.id]);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
  const item = await db.get('SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?', [id, restaurant.id]);
  if (!item) return res.status(404).json({ error: 'Item not found' });
  const { name, description, price, category, allergens, available, image_url } = req.body;
  await db.run(
    'UPDATE menu_items SET name = COALESCE(?, name), description = COALESCE(?, description), price = COALESCE(?, price), category = COALESCE(?, category), allergens = COALESCE(?, allergens), available = COALESCE(?, available), image_url = COALESCE(?, image_url) WHERE id = ?',
    [name, description, price, category, allergens, (available === undefined ? undefined : (available ? 1 : 0)), image_url, id]
  );
  const updated = await db.get('SELECT * FROM menu_items WHERE id = ?', [id]);
  res.json(updated);
});

app.delete('/api/menu/me/:id', auth, async (req, res) => {
  const { id } = req.params;
  const restaurant = await db.get('SELECT id FROM restaurants WHERE owner_user_id = ? LIMIT 1', [req.user.id]);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
  await db.run('DELETE FROM menu_items WHERE id = ? AND restaurant_id = ?', [id, restaurant.id]);
  res.json({ ok: true });
});

// Orders
app.post('/api/orders', async (req, res) => {
  const { restaurantId, table_label, items } = req.body; // items: [{menu_item_id, qty}]
  if (!restaurantId || !Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'Invalid order' });
  const placeholders = items.map(() => '?').join(',');
  const menuItems = await db.all('SELECT * FROM menu_items WHERE restaurant_id = ? AND id IN (' + placeholders + ')',
    [restaurantId, ...items.map(i=>i.menu_item_id)]);
  const byId = Object.fromEntries(menuItems.map(m => [m.id, m]));
  let total = 0;
  items.forEach(i => { total += (byId[i.menu_item_id]?.price || 0) * i.qty; });
  const orderRes = await db.run('INSERT INTO orders(restaurant_id, table_label, status, total) VALUES(?,?,?,?)', [restaurantId, table_label || '', 'new', total]);
  const orderId = orderRes.lastID;
  for (const i of items) {
    const mi = byId[i.menu_item_id];
    if (!mi) continue;
    await db.run('INSERT INTO order_items(order_id, menu_item_id, qty, price_each) VALUES(?,?,?,?)', [orderId, mi.id, i.qty, mi.price]);
  }
  const order = await db.get('SELECT * FROM orders WHERE id = ?', [orderId]);

  const restaurant = await db.get('SELECT * FROM restaurants WHERE id = ?', [restaurantId]);
  if (restaurant?.pos_vendor) {
    try { await pushOrderToPOS({ restaurant, order, items }); } catch (e) { console.warn('POS push failed', e.message); }
  }

  res.json({ orderId, total });
});

app.get('/api/orders/kitchen', async (req, res) => {
  const restaurantId = Number(req.query.restaurantId);
  if (!restaurantId) return res.status(400).json({ error: 'restaurantId required' });
  const rows = await db.all('SELECT * FROM orders WHERE restaurant_id = ? AND status IN ("new","preparing","ready") ORDER BY id DESC', [restaurantId]);
  const orderIds = rows.map(r => r.id);
  let items = [];
  if (orderIds.length) {
    const q = 'SELECT oi.*, mi.name FROM order_items oi JOIN menu_items mi ON oi.menu_item_id = mi.id WHERE order_id IN (' + orderIds.map(_=>'?').join(',') + ')';
    items = await db.all(q, orderIds);
  }
  res.json({ orders: rows, items });
});

app.patch('/api/orders/:id/status', async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  const valid = ['new','preparing','ready','served','cancelled'];
  if (!valid.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  await db.run('UPDATE orders SET status = ? WHERE id = ?', [status, id]);
  res.json({ ok: true });
});

// Inventory CRUD & movements
app.get('/api/inventory/me', auth, async (req, res) => {
  const r = await db.get('SELECT id FROM restaurants WHERE owner_user_id = ? LIMIT 1', [req.user.id]);
  if (!r) return res.status(404).json({ error: 'Restaurant not found' });
  const rows = await db.all('SELECT * FROM inventory_items WHERE restaurant_id = ? ORDER BY name ASC', [r.id]);
  res.json(rows);
});

app.post('/api/inventory/me', auth, async (req, res) => {
  const r = await db.get('SELECT id FROM restaurants WHERE owner_user_id = ? LIMIT 1', [req.user.id]);
  if (!r) return res.status(404).json({ error: 'Restaurant not found' });
  const { name, unit, quantity } = req.body;
  const result = await db.run('INSERT INTO inventory_items(restaurant_id, name, unit, quantity) VALUES(?,?,?,?)', [r.id, name, unit || 'pcs', quantity || 0]);
  const item = await db.get('SELECT * FROM inventory_items WHERE id = ?', [result.lastID]);
  res.json(item);
});

app.post('/api/inventory/me/:id/move', auth, async (req, res) => {
  const { id } = req.params;
  const { delta, reason } = req.body;
  const r = await db.get('SELECT id FROM restaurants WHERE owner_user_id = ? LIMIT 1', [req.user.id]);
  if (!r) return res.status(404).json({ error: 'Restaurant not found' });
  const item = await db.get('SELECT * FROM inventory_items WHERE id = ? AND restaurant_id = ?', [id, r.id]);
  if (!item) return res.status(404).json({ error: 'Item not found' });
  await db.run('UPDATE inventory_items SET quantity = quantity + ? WHERE id = ?', [delta, id]);
  await db.run('INSERT INTO inventory_movements(inventory_item_id, delta, reason) VALUES(?,?,?)', [id, delta, reason || '']);
  const updated = await db.get('SELECT * FROM inventory_items WHERE id = ?', [id]);
  res.json(updated);
});

// POS webhooks
app.post('/api/integrations/pos/:vendor/hooks', async (req, res) => {
  console.log('POS webhook from', req.params.vendor, req.body);
  res.json({ ok: true });
});

app.get('/', (_, res) => res.send('Milky Backend OK'));

app.listen(PORT, () => console.log(`✅ Backend running on ${BASE_URL}`));


############################
# frontend/common.js
############################
// Configure this to your deployed backend
const qpApi = new URLSearchParams(location.search).get('apiBase');
export const API_BASE = qpApi || window.__API_BASE__ || 'http://localhost:5000';

export function getToken() { return localStorage.getItem('token') || ''; }
export function setToken(t) { localStorage.setItem('token', t); }
export function authHeaders() { const t = getToken(); return t ? { 'Authorization': 'Bearer ' + t } : {}; }

export function applyBranding(restaurant) {
  const p = restaurant?.brand_primary || '#f59e0b';
  const s = restaurant?.brand_secondary || '#f55d8e';
  document.documentElement.style.setProperty('--brand-primary', p);
  document.documentElement.style.setProperty('--brand-secondary', s);
  const logoEl = document.getElementById('restaurantLogoImg');
  if (logoEl && restaurant?.logo_url) logoEl.src = restaurant.logo_url;
  const nameEls = document.querySelectorAll('[data-restaurant-name]');
  nameEls.forEach(el => el.textContent = restaurant?.name || 'Milky');
}


############################
# frontend/style.css
############################
:root {
  --brand-primary: #f59e0b;
  --brand-secondary: #f55d8e;
}
.brand-gradient {
  background-image: linear-gradient(135deg, var(--brand-primary), var(--brand-secondary));
}


############################
# frontend/index.html
############################
<!DOCTYPE html>
<html lang="sr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Milky Digital Menu</title>
  <link rel="stylesheet" href="style.css" />
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-gray-50 min-h-screen">
  <header class="bg-white shadow">
    <div class="container mx-auto px-4 py-4 flex items-center justify-between">
      <div class="flex items-center space-x-3">
        <img id="restaurantLogoImg" alt="logo" class="w-12 h-12 rounded-full object-cover border" />
        <div>
          <h1 class="text-2xl font-bold" data-restaurant-name>Milky</h1>
          <p class="text-sm text-gray-600">Dobrodošli u naš digitalni meni</p>
        </div>
      </div>
      <a href="auth.html" class="text-sm text-blue-600 hover:underline">Prijava restorana</a>
    </div>
  </header>

  <main class="container mx-auto px-4 py-8">
    <div id="hero" class="brand-gradient rounded-2xl p-8 text-white shadow">
      <h2 class="text-3xl font-bold mb-2">Izaberite vaše omiljene ukuse ✨</h2>
      <p>Skrolujte i poručite direktno sa tableta/telefona.</p>
    </div>

    <div class="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" id="menuGrid"></div>
  </main>

  <script type="module">
    import { API_BASE, applyBranding } from './common.js';

    const params = new URLSearchParams(location.search);
    const restaurantId = params.get('restaurantId') || '1';

    async function loadMenu() {
      const res = await fetch(`${API_BASE}/api/menu?restaurantId=${restaurantId}`);
      const data = await res.json();
      applyBranding(data.restaurant);
      const grid = document.getElementById('menuGrid');
      grid.innerHTML = data.items.map(item => `
        <div class="bg-white rounded-xl shadow p-5 flex flex-col">
          <div class="flex-1">
            <div class="flex items-center justify-between mb-2">
              <h3 class="font-bold text-lg">${item.name}</h3>
              <span class="text-green-600 font-semibold">${item.price} RSD</span>
            </div>
            <p class="text-sm text-gray-600 mb-3">${item.description || ''}</p>
            ${item.allergens ? `<p class='text-xs text-gray-500'>Alergeni: ${item.allergens}</p>` : ''}
          </div>
          <button class="mt-4 py-2 rounded-lg text-white" style="background: var(--brand-primary)" onclick='addToCart(${JSON.stringify({ id: 0 }).replace("0", String('${item.id}'))})'>🛒 Dodaj</button>
        </div>
      `).join('');
    }

    window.addToCart = async function(item){
      const payload = { restaurantId: Number(restaurantId), table_label: 'T1', items: [{ menu_item_id: Number(item.id), qty: 1 }] };
      const res = await fetch(`${API_BASE}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json();
      alert(`Porudžbina #${data.orderId} kreirana. Ukupno: ${data.total} RSD`);
    }

    loadMenu();
  </script>

  <!-- Milky AI ChatBot Widget -->
  <script type="text/javascript">
  (function(d, t) {
    var v = d.createElement(t), s = d.getElementsByTagName(t)[0];
    v.onload = function() {
      if (window.AIChatBot && typeof window.AIChatBot.init === 'function') {
        window.AIChatBot.init({
          botId: "2415d60e-6d29-4183-a060-44c059e89d82",
          position: "bottom-right",
          apiEndpoint: "https://equjrxwpxrkchicetyvs.supabase.co/functions/v1/openai-chat"
        });
      }
    };
    v.src = "https://aichatbot-rs.lovable.app/widget-loader.js";
    v.type = "text/javascript";
    v.async = true;
    s.parentNode.insertBefore(v, s);
  })(document, 'script');
  </script>
</body>
</html>


############################
# frontend/auth.html
############################
<!DOCTYPE html>
<html lang="sr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Milky Auth</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-gray-50 min-h-screen flex items-center justify-center p-4">
  <div class="bg-white rounded-2xl shadow max-w-md w-full p-6">
    <h1 class="text-2xl font-bold mb-4">Prijava / Registracija</h1>

    <div class="space-y-3">
      <input id="email" type="email" placeholder="Email" class="w-full border rounded-lg p-3" />
      <input id="password" type="password" placeholder="Lozinka" class="w-full border rounded-lg p-3" />
      <input id="restaurantName" type="text" placeholder="Naziv restorana (samo za registraciju)" class="w-full border rounded-lg p-3" />
      <div class="flex gap-2">
        <button id="loginBtn" class="flex-1 bg-blue-600 text-white rounded-lg py-2">Prijavi se</button>
        <button id="registerBtn" class="flex-1 bg-green-600 text-white rounded-lg py-2">Registruj</button>
      </div>
    </div>

    <p class="mt-4 text-sm text-gray-600">Nakon prijave, bićete preusmereni na dashboard.</p>
  </div>

  <script type="module">
    import { API_BASE, setToken } from './common.js';
    const email = document.getElementById('email');
    const password = document.getElementById('password');
    const restaurantName = document.getElementById('restaurantName');

    document.getElementById('loginBtn').onclick = async () => {
      const res = await fetch(`${API_BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.value, password: password.value }) });
      const data = await res.json();
      if (data.token) { setToken(data.token); location.href = 'dashboard.html'; } else alert(data.error || 'Greška');
    }

    document.getElementById('registerBtn').onclick = async () => {
      const body = { email: email.value, password: password.value, restaurantName: restaurantName.value };
      const res = await fetch(`${API_BASE}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data.token) { setToken(data.token); location.href = 'dashboard.html'; } else alert(data.error || 'Greška');
    }
  </script>
</body>
</html>


############################
# frontend/dashboard.html
############################
<!DOCTYPE html>
<html lang="sr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Milky Dashboard</title>
  <link rel="stylesheet" href="style.css" />
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-gray-50 min-h-screen">
  <header class="bg-white shadow">
    <div class="container mx-auto px-4 py-4 flex items-center justify-between">
      <h1 class="text-2xl font-bold">Restoran – Dashboard</h1>
      <div class="space-x-3">
        <a class="text-blue-600" href="kitchen.html" target="_blank">KDS (kuhinja)</a>
        <button id="logoutBtn" class="text-red-600">Odjava</button>
      </div>
    </div>
  </header>

  <main class="container mx-auto px-4 py-8">
    <!-- Branding -->
    <section class="bg-white rounded-xl shadow p-6 mb-6">
      <h2 class="font-bold text-xl mb-4">Brending</h2>
      <div class="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
        <div>
          <label class="text-sm">Naziv</label>
          <input id="rname" class="w-full border rounded p-2" />
        </div>
        <div>
          <label class="text-sm">Primarna boja</label>
          <input id="pcolor" type="color" class="w-full border rounded p-2" />
        </div>
        <div>
          <label class="text-sm">Sekundarna boja</label>
          <input id="scolor" type="color" class="w-full border rounded p-2" />
        </div>
        <div>
          <button id="saveBrand" class="bg-blue-600 text-white rounded p-2 w-full">Sačuvaj</button>
        </div>
      </div>
      <div class="mt-4 flex items-center gap-4">
        <img id="logoPrev" class="w-16 h-16 rounded-full object-cover border" />
        <input id="logoFile" type="file" accept="image/*" />
        <button id="uploadLogo" class="bg-gray-700 text-white rounded p-2">Otpremi logo</button>
      </div>
      <p class="text-sm text-gray-500 mt-2">Javni meni: <a id="publicUrl" class="text-blue-600" target="_blank" rel="noopener"></a></p>
    </section>

    <!-- Menu -->
    <section class="bg-white rounded-xl shadow p-6 mb-6">
      <h2 class="font-bold text-xl mb-4">Meni</h2>
      <div class="grid grid-cols-1 md:grid-cols-6 gap-3">
        <input id="m_name" placeholder="Naziv" class="border rounded p-2" />
        <input id="m_desc" placeholder="Opis" class="border rounded p-2" />
        <input id="m_price" type="number" placeholder="Cena (RSD)" class="border rounded p-2" />
        <input id="m_cat" placeholder="Kategorija" class="border rounded p-2" />
        <input id="m_all" placeholder="Alergeni" class="border rounded p-2" />
        <button id="addItem" class="bg-green-600 text-white rounded p-2">Dodaj</button>
      </div>
      <div id="menuList" class="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3"></div>
    </section>

    <!-- Inventory -->
    <section class="bg-white rounded-xl shadow p-6 mb-6">
      <h2 class="font-bold text-xl mb-4">Magacin</h2>
      <div class="grid grid-cols-1 md:grid-cols-5 gap-3">
        <input id="i_name" placeholder="Naziv namirnice" class="border rounded p-2" />
        <input id="i_unit" placeholder="Jedinica (npr. kg, l, pcs)" class="border rounded p-2" />
        <input id="i_qty" type="number" step="0.01" placeholder="Količina" class="border rounded p-2" />
        <button id="addInv" class="bg-green-600 text-white rounded p-2">Dodaj artikal</button>
        <button id="refreshInv" class="bg-gray-700 text-white rounded p-2">Osveži</button>
      </div>
      <div id="invList" class="mt-4"></div>
    </section>

    <!-- Orders quick view -->
    <section class="bg-white rounded-xl shadow p-6 mb-6">
      <h2 class="font-bold text-xl mb-4">Porudžbine (aktuelne)</h2>
      <div id="ordersBox" class="grid grid-cols-1 md:grid-cols-2 gap-3"></div>
    </section>
  </main>

  <script type="module">
    import { API_BASE, authHeaders } from './common.js';

    if (!localStorage.getItem('token')) location.href = 'auth.html';

    let restaurant;
    async function loadMe() {
      const res = await fetch(`${API_BASE}/api/restaurants/me`, { headers: { ...authHeaders() } });
      restaurant = await res.json();
      document.getElementById('rname').value = restaurant?.name || '';
      document.getElementById('pcolor').value = restaurant?.brand_primary || '#f59e0b';
      document.getElementById('scolor').value = restaurant?.brand_secondary || '#f55d8e';
      if (restaurant?.logo_url) document.getElementById('logoPrev').src = restaurant.logo_url;
      const pub = `${location.origin}/frontend/index.html?restaurantId=${restaurant.id}`;
      const linkEl = document.getElementById('publicUrl');
      linkEl.textContent = pub; linkEl.href = pub;
    }

    async function saveBrand() {
      const body = {
        name: document.getElementById('rname').value,
        brand_primary: document.getElementById('pcolor').value,
        brand_secondary: document.getElementById('scolor').value,
      };
      await fetch(`${API_BASE}/api/restaurants/me`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify(body) });
      alert('Sačuvano');
      loadMe();
    }

    async function uploadLogo() {
      const f = document.getElementById('logoFile').files[0];
      if (!f) return alert('Izaberi fajl');
      const fd = new FormData();
      fd.append('logo', f);
      const res = await fetch(`${API_BASE}/api/restaurants/me/logo`, { method: 'POST', headers: { ...authHeaders() }, body: fd });
      const data = await res.json();
      document.getElementById('logoPrev').src = data.logo_url;
      alert('Logo postavljen');
    }

    // MENU
    async function loadMenu() {
      const res = await fetch(`${API_BASE}/api/menu/me`, { headers: { ...authHeaders() } });
      const items = await res.json();
      const box = document.getElementById('menuList');
      box.innerHTML = items.map(m => `
        <div class="border rounded p-3 flex items-center justify-between">
          <div>
            <div class="font-semibold">${m.name} <span class="text-xs text-gray-500">(${m.category || '-'})</span></div>
            <div class="text-sm text-gray-600">${m.description || ''}</div>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-green-700 font-semibold">${m.price} RSD</span>
            <button class="px-2 py-1 text-white rounded" style="background: var(--brand-secondary)" onclick='toggleAvail(${m.id}, ${m.available ? 0 : 1})'>${m.available ? 'Deaktiviraj' : 'Aktiviraj'}</button>
            <button class="px-2 py-1 bg-red-600 text-white rounded" onclick='delItem(${m.id})'>Obriši</button>
          </div>
        </div>`).join('');
    }

    window.toggleAvail = async (id, val) => {
      await fetch(`${API_BASE}/api/menu/me/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify({ available: !!val }) });
      loadMenu();
    }
    window.delItem = async (id) => {
      await fetch(`${API_BASE}/api/menu/me/${id}`, { method: 'DELETE', headers: { ...authHeaders() } });
      loadMenu();
    }

    document.getElementById('addItem').onclick = async () => {
      const body = {
        name: document.getElementById('m_name').value,
        description: document.getElementById('m_desc').value,
        price: Number(document.getElementById('m_price').value),
        category: document.getElementById('m_cat').value,
        allergens: document.getElementById('m_all').value,
        available: 1
      };
      await fetch(`${API_BASE}/api/menu/me`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify(body) });
      loadMenu();
    }

    // INVENTORY
    async function loadInv() {
      const res = await fetch(`${API_BASE}/api/inventory/me`, { headers: { ...authHeaders() } });
      const items = await res.json();
      const box = document.getElementById('invList');
      box.innerHTML = items.map(i => `
        <div class="border rounded p-3 flex items-center justify-between mb-2">
          <div>
            <div class="font-semibold">${i.name}</div>
            <div class="text-sm text-gray-600">${i.quantity} ${i.unit}</div>
          </div>
          <div class="flex gap-2">
            <button class="bg-gray-700 text-white rounded px-2 py-1" onclick='moveInv(${i.id}, 1)'>+1</button>
            <button class="bg-gray-700 text-white rounded px-2 py-1" onclick='moveInv(${i.id}, -1)'>-1</button>
          </div>
        </div>`).join('');
    }

    document.getElementById('addInv').onclick = async () => {
      const body = { name: document.getElementById('i_name').value, unit: document.getElementById('i_unit').value, quantity: Number(document.getElementById('i_qty').value) };
      await fetch(`${API_BASE}/api/inventory/me`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify(body) });
      loadInv();
    }

    window.moveInv = async (id, delta) => {
      await fetch(`${API_BASE}/api/inventory/me/${id}/move`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify({ delta, reason: 'manual' }) });
      loadInv();
    }

    // ORDERS quick view (polling)
    async function loadOrders() {
      const resMe = await fetch(`${API_BASE}/api/restaurants/me`, { headers: { ...authHeaders() } });
      const r = await resMe.json();
      const res = await fetch(`${API_BASE}/api/orders/kitchen?restaurantId=${r.id}`);
      const data = await res.json();
      const map = new Map();
      data.items.forEach(i => { if (!map.has(i.order_id)) map.set(i.order_id, []); map.get(i.order_id).push(i); });
      const box = document.getElementById('ordersBox');
      box.innerHTML = data.orders.map(o => `
        <div class="border rounded p-
