import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ProductSection = 'summer' | 'winter' | 'watches' | 'shoes' | 'slippers' | 'accessories';
type UserRole = 'customer' | 'owner';
type PaymentMethod = 'apple_pay' | 'mada' | 'visa';

interface StoredUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  walletBalance: number;
  phone?: string;
  city?: string;
  address?: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
}

interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  walletBalance: number;
  phone?: string;
  city?: string;
  address?: string;
  createdAt: string;
}

interface StoredProduct {
  id: string;
  name: string;
  section: ProductSection;
  price: number;
  image: string;
  description: string;
  inStock: boolean;
  createdAt: string;
}

interface StoredOrder {
  id: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  items: Array<{
    productId: string;
    name: string;
    unitPrice: number;
    qty: number;
    lineTotal: number;
  }>;
  totalAmount: number;
  currency: 'SAR';
  paymentMethod: PaymentMethod;
  cardLast4: string | null;
  status: 'مؤكد — قيد التجهيز' | 'قيد الشحن' | 'تم التسليم';
  legalAcceptedAt: string;
  createdAt: string;
}

interface StoreDatabase {
  sessionSecret: string;
  nextOrderSeq: number;
  users: StoredUser[];
  products: StoredProduct[];
  orders: StoredOrder[];
}

interface AuthenticatedRequest extends Request {
  user?: PublicUser;
}

const ALLOWED_SECTIONS = new Set<ProductSection>([
  'summer',
  'winter',
  'watches',
  'shoes',
  'slippers',
  'accessories',
]);

const FORBIDDEN_KEYWORDS = [
  'underwear',
  'lingerie',
  'boxer',
  'briefs',
  'ملابس داخلية',
  'داخلية',
  'داخلي',
];

const COOKIE_NAME = 'da_session';
const DATA_DIR = path.resolve(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'store.json');

const SEED_PRODUCTS: StoredProduct[] = [
  {
    id: 'da-sum-1',
    name: 'تيشيرت أوفرسايز قطن فاخر',
    section: 'summer',
    price: 145,
    image: '/src/assets/images/product_oversized_tee_1798470004073.jpg',
    description: 'قصة مريحة واسعة من قطن طبيعي ثقيل 260 جم بلون أسود مطفي.',
    inStock: true,
    createdAt: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 'da-sum-2',
    name: 'تيشيرت بولو صيفي داكن',
    section: 'summer',
    price: 165,
    image: '/src/assets/images/product_polo_dark_1798470004096.jpg',
    description: 'نسيج محبوك خفيف بياقة مرتبة وأزرار معدنية داكنة للإطلالات الصيفية.',
    inStock: true,
    createdAt: '2026-12-02T10:00:00.000Z',
  },
  {
    id: 'da-win-1',
    name: 'جاكيت شتوي مبطن فحمي',
    section: 'winter',
    price: 429,
    image: '/src/assets/images/product_winter_jacket_1798470240614.jpg',
    description: 'خامة شتوية عازلة للبرد بياقة مرتفعة ولمسة فاخرة مطفية.',
    inStock: true,
    createdAt: '2026-12-03T10:00:00.000Z',
  },
  {
    id: 'da-win-2',
    name: 'هودي شبابي شتوي ثقيل',
    section: 'winter',
    price: 249,
    image: '/src/assets/images/product_casual_hoodie_1798470004253.jpg',
    description: 'تصميم عصري مبطن بنسيج دافئ متماسك بلون رصاصي فحمي.',
    inStock: true,
    createdAt: '2026-12-04T10:00:00.000Z',
  },
  {
    id: 'da-wtc-1',
    name: 'ساعة كرونوغراف معدنية',
    section: 'watches',
    price: 389,
    image: '/src/assets/images/product_chrono_watch_1798470004982.jpg',
    description: 'هيكل ستانلس ستيل مطفي مع عقارب ذهبية وسوار جلد طبيعي فاخر.',
    inStock: true,
    createdAt: '2026-12-05T10:00:00.000Z',
  },
  {
    id: 'da-sho-1',
    name: 'شوز كاجوال رياضي عصري',
    section: 'shoes',
    price: 320,
    image: '/src/assets/images/product_casual_sneakers_1798470005231.jpg',
    description: 'جلد مطفي مريح مع نعل مرن مقاوم للانزلاق للاستخدام اليومي.',
    inStock: true,
    createdAt: '2026-12-06T10:00:00.000Z',
  },
  {
    id: 'da-slp-1',
    name: 'سليبر جلد أسود فاخر',
    section: 'slippers',
    price: 215,
    image: '/src/assets/images/product_luxury_slippers_1798470240061.jpg',
    description: 'تصميم مريح بإبزيم معدني داكن ونعل طبي ناعم للارتداء اليومي.',
    inStock: true,
    createdAt: '2026-12-07T10:00:00.000Z',
  },
  {
    id: 'da-acc-1',
    name: 'عطر ليلي فاخر — TOMFOOD',
    section: 'accessories',
    price: 349,
    image: '/src/assets/images/product_luxury_perfume_1798470240018.jpg',
    description: 'نفحات عنبر وخشب عود داكنة في زجاجة سوداء بغطاء ذهبي مصقول.',
    inStock: true,
    createdAt: '2026-12-08T10:00:00.000Z',
  },
  {
    id: 'da-acc-2',
    name: 'نظارة شمسية مستقطبة',
    section: 'accessories',
    price: 179,
    image: '/src/assets/images/product_polarized_shades_1798470006032.jpg',
    description: 'إطار أسود أنيق بمفاصل ذهبية وعدسات حماية UV400 عالية الوضوح.',
    inStock: true,
    createdAt: '2026-12-09T10:00:00.000Z',
  },
];

function loadDatabase(): StoreDatabase {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    const initial: StoreDatabase = {
      sessionSecret: crypto.randomBytes(32).toString('hex'),
      nextOrderSeq: 1042,
      users: [],
      products: SEED_PRODUCTS,
      orders: [],
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  const raw = fs.readFileSync(DATA_FILE, 'utf8');
  const parsed = JSON.parse(raw) as Partial<StoreDatabase>;
  const existingProducts = Array.isArray(parsed.products) ? parsed.products : [];
  // Ensure newly added categories (winter, slippers, perfume) exist when migrating older store.json
  const hasNewSections = existingProducts.some(
    (p) => (p.section as string) === 'winter' || (p.section as string) === 'slippers',
  );
  const normalizedProducts = (hasNewSections ? existingProducts : SEED_PRODUCTS).map((p) => ({
    ...p,
    name: p.name.replace(/TOMFOD/g, 'TOMFOOD').replace(/متجر دَا/g, 'TOMFOOD'),
    description: p.description.replace(/TOMFOD/g, 'TOMFOOD').replace(/متجر دَا/g, 'TOMFOOD'),
  }));
  return {
    sessionSecret: parsed.sessionSecret || crypto.randomBytes(32).toString('hex'),
    nextOrderSeq: typeof parsed.nextOrderSeq === 'number' ? parsed.nextOrderSeq : 1042,
    users: Array.isArray(parsed.users) ? parsed.users : [],
    products: normalizedProducts,
    orders: Array.isArray(parsed.orders) ? parsed.orders : [],
  };
}

let db: StoreDatabase = loadDatabase();

function saveDatabase() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), 'utf8');
}

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || db.sessionSecret;
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    walletBalance: user.walletBalance,
    phone: user.phone || '',
    city: user.city || '',
    address: user.address || '',
    createdAt: user.createdAt,
  };
}

function signSessionToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, exp: Date.now() + 1000 * 60 * 60 * 24 * 7 }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    if (!decoded.sub || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    return decoded.sub;
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function setSessionCookie(res: Response, token: string) {
  const isProd = process.env.NODE_ENV === 'production';
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 7}`,
  ];
  if (isProd) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(res: Response) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`,
  );
}

function hasOwnerAccount(): boolean {
  return db.users.some((u) => u.role === 'owner');
}

function resolveSessionUser(req: Request): PublicUser | null {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  const userId = verifySessionToken(token);
  if (!userId) return null;
  const user = db.users.find((u) => u.id === userId);
  return user ? toPublicUser(user) : null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const user = resolveSessionUser(req);
  if (!user) {
    return res.status(401).json({ error: 'يجب تسجيل الدخول للمتابعة' });
  }
  req.user = user;
  next();
}

function requireOwner(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'owner') {
    return res.status(403).json({ error: 'غير مصرح: هذه العملية مخصصة للمالك (fahad) فقط' });
  }
  const envOwner = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (envOwner && req.user.email.toLowerCase() !== envOwner) {
    return res.status(403).json({ error: 'غير مصرح: بريد المالك غير مطابق' });
  }
  next();
}

function containsForbidden(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  return FORBIDDEN_KEYWORDS.some((kw) => normalized.includes(kw));
}

function isSafeImage(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return trimmed.startsWith('/src/assets/') || /^https?:\/\//i.test(trimmed);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // --- Auth endpoints (real server-verified HttpOnly session cookies) ---
  app.get('/api/auth/me', (req: Request, res: Response) => {
    const user = resolveSessionUser(req);
    res.json({ user, ownerClaimed: hasOwnerAccount() });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (name.length < 2) {
      return res.status(400).json({ error: 'الاسم مطلوب (حرفان على الأقل)' });
    }
    if (!email.includes('@') || email.length < 5) {
      return res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
    }
    if (db.users.some((u) => u.email === email)) {
      return res.status(409).json({ error: 'هذا البريد مسجّل بالفعل، يمكنك تسجيل الدخول' });
    }

    const envOwner = process.env.OWNER_EMAIL?.trim().toLowerCase();
    const role: UserRole = envOwner && email === envOwner ? 'owner' : 'customer';
    const { salt, hash } = hashPassword(password);
    const newUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      role,
      walletBalance: 150,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
    };
    db.users.push(newUser);
    saveDatabase();

    setSessionCookie(res, signSessionToken(newUser.id));
    res.status(201).json({ user: toPublicUser(newUser), ownerClaimed: hasOwnerAccount() });
  });

  // One-time owner claim (locks immediately once an owner exists)
  app.post('/api/auth/claim-owner', (req: Request, res: Response) => {
    if (hasOwnerAccount()) {
      return res.status(403).json({ error: 'تم تفعيل حساب المالك مسبقاً. يرجى تسجيل الدخول.' });
    }
    const name = String(req.body?.name || 'fahad').trim() || 'fahad';
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email.includes('@') || email.length < 5) {
      return res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح للمالك' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
    }
    if (db.users.some((u) => u.email === email)) {
      return res.status(409).json({ error: 'هذا البريد مستخدم بالفعل' });
    }

    const { salt, hash } = hashPassword(password);
    const ownerUser: StoredUser = {
      id: `usr-owner-${crypto.randomUUID().slice(0, 6)}`,
      name,
      email,
      role: 'owner',
      walletBalance: 0,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
    };
    db.users.push(ownerUser);
    saveDatabase();

    setSessionCookie(res, signSessionToken(ownerUser.id));
    res.status(201).json({ user: toPublicUser(ownerUser), ownerClaimed: true });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    const user = db.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      return res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' });
    }

    setSessionCookie(res, signSessionToken(user.id));
    res.json({ user: toPublicUser(user), ownerClaimed: hasOwnerAccount() });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.put('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const idx = db.users.findIndex((u) => u.id === req.user!.id);
    if (idx === -1) {
      return res.status(404).json({ error: 'الحساب غير موجود' });
    }
    const name = String(req.body?.name ?? db.users[idx].name).trim();
    const phone = String(req.body?.phone ?? '').trim().slice(0, 24);
    const city = String(req.body?.city ?? '').trim().slice(0, 60);
    const address = String(req.body?.address ?? '').trim().slice(0, 220);

    if (name.length < 2) {
      return res.status(400).json({ error: 'الاسم يجب أن يكون حرفين على الأقل' });
    }

    db.users[idx] = {
      ...db.users[idx],
      name,
      phone,
      city,
      address,
    };
    saveDatabase();
    res.json({ user: toPublicUser(db.users[idx]), ownerClaimed: hasOwnerAccount() });
  });

  app.delete('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    db.users = db.users.filter((u) => u.id !== userId);
    saveDatabase();
    clearSessionCookie(res);
    res.json({ deleted: true });
  });

  // --- Public product browsing (NO auth required!) ---
  app.get('/api/products', (req: Request, res: Response) => {
    const section = typeof req.query.section === 'string' ? req.query.section : 'all';
    if (section !== 'all' && ALLOWED_SECTIONS.has(section as ProductSection)) {
      return res.json(db.products.filter((p) => p.section === section));
    }
    res.json(db.products);
  });

  // --- Owner-only product CRUD ---
  app.post('/api/products', requireAuth, requireOwner, (req: AuthenticatedRequest, res: Response) => {
    const name = String(req.body?.name || '').trim();
    const section = String(req.body?.section || '');
    const price = Number(req.body?.price);
    const image = String(req.body?.image || '').trim();
    const description = String(req.body?.description || '').trim();

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'اسم المنتج مطلوب' });
    }
    if (!ALLOWED_SECTIONS.has(section as ProductSection)) {
      return res.status(400).json({ error: 'القسم غير مسموح به' });
    }
    if (containsForbidden(name) || containsForbidden(description)) {
      return res.status(400).json({ error: 'لا يُسمح بإضافة أقسام أو منتجات مستبعدة' });
    }
    if (!Number.isFinite(price) || price <= 0) {
      return res.status(400).json({ error: 'السعر يجب أن يكون رقماً أكبر من صفر' });
    }
    const finalImage = isSafeImage(image)
      ? image
      : '/src/assets/images/product_oversized_tee_1798470004073.jpg';

    const created: StoredProduct = {
      id: `da-${crypto.randomUUID().slice(0, 8)}`,
      name,
      section: section as ProductSection,
      price: Math.round(price * 100) / 100,
      image: finalImage,
      description: description || 'قطعة مختارة من تشكيلة TOMFOOD.',
      inStock: true,
      createdAt: new Date().toISOString(),
    };
    db.products.unshift(created);
    saveDatabase();
    res.status(201).json(created);
  });

  app.put('/api/products/:id', requireAuth, requireOwner, (req: AuthenticatedRequest, res: Response) => {
    const idx = db.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ error: 'المنتج غير موجود' });
    }
    const existing = db.products[idx];
    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    const section = req.body?.section !== undefined ? String(req.body.section) : existing.section;
    const price = req.body?.price !== undefined ? Number(req.body.price) : existing.price;
    const image = req.body?.image !== undefined ? String(req.body.image).trim() : existing.image;
    const description =
      req.body?.description !== undefined ? String(req.body.description).trim() : existing.description;
    const inStock =
      req.body?.inStock !== undefined ? Boolean(req.body.inStock) : existing.inStock;

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'اسم المنتج مطلوب' });
    }
    if (!ALLOWED_SECTIONS.has(section as ProductSection)) {
      return res.status(400).json({ error: 'القسم غير مسموح به' });
    }
    if (containsForbidden(name) || containsForbidden(description)) {
      return res.status(400).json({ error: 'لا يُسمح بإضافة أقسام أو منتجات مستبعدة' });
    }
    if (!Number.isFinite(price) || price <= 0) {
      return res.status(400).json({ error: 'السعر يجب أن يكون رقماً أكبر من صفر' });
    }

    const updated: StoredProduct = {
      ...existing,
      name,
      section: section as ProductSection,
      price: Math.round(price * 100) / 100,
      image: isSafeImage(image) ? image : existing.image,
      description,
      inStock,
    };
    db.products[idx] = updated;
    saveDatabase();
    res.json(updated);
  });

  app.delete('/api/products/:id', requireAuth, requireOwner, (req: AuthenticatedRequest, res: Response) => {
    const before = db.products.length;
    db.products = db.products.filter((p) => p.id !== req.params.id);
    if (db.products.length === before) {
      return res.status(404).json({ error: 'المنتج غير موجود' });
    }
    saveDatabase();
    res.json({ deleted: true, id: req.params.id });
  });

  // --- Orders & Server-side verified checkout ---
  app.get('/api/orders/mine', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const mine = db.orders.filter((o) => o.userId === req.user!.id);
    res.json(mine);
  });

  app.get('/api/orders/all', requireAuth, requireOwner, (_req: AuthenticatedRequest, res: Response) => {
    res.json(db.orders);
  });

  app.post('/api/checkout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const paymentMethod = req.body?.paymentMethod as PaymentMethod;
    const legalAcceptedAt = String(req.body?.legalAcceptedAt || '');
    const rawLast4 = req.body?.cardLast4 ? String(req.body.cardLast4).replace(/\D/g, '').slice(-4) : null;

    if (!legalAcceptedAt || Number.isNaN(Date.parse(legalAcceptedAt))) {
      return res.status(400).json({ error: 'الموافقة القانونية الدولية مطلوبة قبل الدفع' });
    }
    if (!['apple_pay', 'mada', 'visa'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'طريقة الدفع غير مدعومة' });
    }
    if (rawItems.length === 0) {
      return res.status(400).json({ error: 'السلة فارغة' });
    }

    // Recalculate prices exclusively from server catalog (prevent client price tampering)
    const verifiedItems: StoredOrder['items'] = [];
    let totalAmount = 0;

    for (const item of rawItems) {
      const productId = String(item?.productId || '');
      const qty = Math.floor(Number(item?.qty));
      if (!productId || !Number.isFinite(qty) || qty <= 0 || qty > 50) {
        return res.status(400).json({ error: 'كمية غير صالحة في السلة' });
      }
      const catalogProduct = db.products.find((p) => p.id === productId);
      if (!catalogProduct) {
        return res.status(400).json({ error: 'أحد المنتجات في السلة لم يعد متوفراً' });
      }
      const lineTotal = Math.round(catalogProduct.price * qty * 100) / 100;
      totalAmount += lineTotal;
      verifiedItems.push({
        productId: catalogProduct.id,
        name: catalogProduct.name,
        unitPrice: catalogProduct.price,
        qty,
        lineTotal,
      });
    }

    const orderId = `DA-${db.nextOrderSeq++}`;
    const order: StoredOrder = {
      id: orderId,
      userId: req.user!.id,
      customerName: req.user!.name,
      customerEmail: req.user!.email,
      items: verifiedItems,
      totalAmount: Math.round(totalAmount * 100) / 100,
      currency: 'SAR',
      paymentMethod,
      cardLast4: paymentMethod === 'apple_pay' ? null : rawLast4 && rawLast4.length === 4 ? rawLast4 : null,
      status: 'مؤكد — قيد التجهيز',
      legalAcceptedAt,
      createdAt: new Date().toISOString(),
    };

    db.orders.unshift(order);
    saveDatabase();
    res.status(201).json(order);
  });

  // --- Serve Vite in dev or static dist in production ---
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`DA Store server running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
