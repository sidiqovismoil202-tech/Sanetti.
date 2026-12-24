import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Load public Firebase config strictly for verifying ID tokens via Identity Toolkit API
interface FirebaseWebConfig {
  apiKey?: string;
  projectId?: string;
}

let firebaseConfig: FirebaseWebConfig = {};
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    firebaseConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as FirebaseWebConfig;
  }
} catch {
  firebaseConfig = {};
}

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'sidiqovismoil202@gmail.com').trim().toLowerCase();

// In-memory Eskiz.uz JWT token cache
let eskizTokenCache: { token: string; expiresAt: number } | null = null;

// In-memory rate limiter for public order SMS endpoint
const smsRateMap = new Map<string, number[]>();
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 8;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = (smsRateMap.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_REQUESTS) {
    smsRateMap.set(ip, prev);
    return true;
  }
  prev.push(now);
  smsRateMap.set(ip, prev);
  if (smsRateMap.size > 1000) {
    for (const [k, v] of smsRateMap.entries()) {
      const active = v.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (active.length === 0) smsRateMap.delete(k);
      else smsRateMap.set(k, active);
    }
  }
  return false;
}

const orderItemSchema = z.object({
  productId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  productName: z.string().min(1).max(120),
  category: z.enum(['koylaklar', 'kurtkalar']),
  size: z.enum(['S', 'M', 'L', 'XL', 'XXL']),
  quantity: z.number().int().min(1).max(50),
  price: z.number().positive().max(100_000_000),
});

const notifySmsSchema = z.object({
  orderNumber: z.string().min(4).max(16).regex(/^QM-[0-9]{4,10}$/),
  customerName: z.string().min(2).max(100),
  customerPhone: z.string().regex(/^\+998[0-9]{9}$/),
  customerAddress: z.string().min(5).max(300),
  items: z.array(orderItemSchema).min(1).max(20),
  totalAmount: z.number().positive().max(500_000_000),
});

function formatSum(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function normalizePhoneForEskiz(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 9) return `998${digits}`;
  return digits;
}

function getEskizConfig() {
  const email = (process.env.ESKIZ_EMAIL || '').trim();
  const password = process.env.ESKIZ_PASSWORD || '';
  const shopPhone = (process.env.SHOP_PHONE || '').trim();
  const from = (process.env.ESKIZ_FROM || '4546').trim();

  const missingKeys: string[] = [];
  if (!email) missingKeys.push('ESKIZ_EMAIL');
  if (!password) missingKeys.push('ESKIZ_PASSWORD');
  if (!shopPhone) missingKeys.push('SHOP_PHONE');

  return {
    email,
    password,
    shopPhone,
    from: from || '4546',
    configured: missingKeys.length === 0,
    missingKeys,
  };
}

function sanitizeSmsText(input: string, maxLen: number): string {
  return input.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 8000): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getEskizToken(email: string, password: string, forceRefresh = false): Promise<string> {
  if (!forceRefresh && eskizTokenCache && Date.now() < eskizTokenCache.expiresAt) {
    return eskizTokenCache.token;
  }

  const body = new URLSearchParams();
  body.set('email', email);
  body.set('password', password);

  const res = await fetchWithTimeout('https://notify.eskiz.uz/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errData = (await res.json()) as { message?: string };
      if (typeof errData.message === 'string' && errData.message.trim()) {
        detail = errData.message.trim().slice(0, 140);
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(`Eskiz.uz kirish xatosi: ${detail}`);
  }

  const data = (await res.json()) as { data?: { token?: string } };
  const token = data?.data?.token;
  if (!token || typeof token !== 'string') {
    throw new Error("Eskiz.uz token olinmadi.");
  }

  // Eskiz tokens remain valid ~30 days; refresh after 20 days
  eskizTokenCache = {
    token,
    expiresAt: Date.now() + 20 * 24 * 60 * 60 * 1000,
  };
  return token;
}

interface SmsResult {
  ok: boolean;
  smsStatus: 'yuborildi' | 'xato';
  smsError: string;
}

async function sendEskizSms(message: string): Promise<SmsResult> {
  const cfg = getEskizConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      smsStatus: 'xato',
      smsError: `Eskiz.uz sozlanmagan. Secrets ichiga qo'shing: ${cfg.missingKeys.join(', ')}.`,
    };
  }

  const mobilePhone = normalizePhoneForEskiz(cfg.shopPhone);
  if (!/^998\d{9}$/.test(mobilePhone)) {
    return {
      ok: false,
      smsStatus: 'xato',
      smsError: "SHOP_PHONE noto'g'ri formatda. Masalan: +998901234567.",
    };
  }

  try {
    let token = await getEskizToken(cfg.email, cfg.password, false);

    const doSend = async (authToken: string) => {
      const form = new URLSearchParams();
      form.set('mobile_phone', mobilePhone);
      form.set('message', message);
      form.set('from', cfg.from);
      return fetchWithTimeout('https://notify.eskiz.uz/api/message/sms/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });
    };

    let res = await doSend(token);

    if (res.status === 401) {
      token = await getEskizToken(cfg.email, cfg.password, true);
      res = await doSend(token);
    }

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as { message?: string };
        if (typeof errJson.message === 'string' && errJson.message.trim()) {
          detail = errJson.message.trim().slice(0, 180);
        }
      } catch {
        // ignore parse error
      }
      return {
        ok: false,
        smsStatus: 'xato',
        smsError: `Eskiz.uz SMS yuborilmadi: ${detail}`,
      };
    }

    return { ok: true, smsStatus: 'yuborildi', smsError: '' };
  } catch (err) {
    const rawMsg =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Eskiz.uz serveri javob bermadi (vaqt tugadi).'
          : err.message
        : "Noma'lum SMS xatoligi.";
    return {
      ok: false,
      smsStatus: 'xato',
      smsError: rawMsg.slice(0, 350),
    };
  }
}

async function verifyAdminBearerToken(req: Request): Promise<{ ok: boolean; email?: string; error?: string }> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, error: 'Avtorizatsiya tokeni topilmadi.' };
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    return { ok: false, error: "Token noto'g'ri." };
  }
  if (!firebaseConfig.apiKey) {
    return { ok: false, error: 'Firebase sozlamasi topilmadi.' };
  }

  try {
    const lookupRes = await fetchWithTimeout(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
      6000
    );
    if (!lookupRes.ok) {
      return { ok: false, error: 'Google tokeni tasdiqlanmadi.' };
    }
    const data = (await lookupRes.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = data?.users?.[0];
    if (!user || !user.email || !user.emailVerified) {
      return { ok: false, error: 'Tasdiqlangan email talab qilinadi.' };
    }
    if (user.email.trim().toLowerCase() !== ADMIN_EMAIL) {
      return { ok: false, error: "Faqat do'kon boshqaruvchisi kira oladi." };
    }
    return { ok: true, email: user.email };
  } catch {
    return { ok: false, error: 'Tokenni tekshirishda xatolik yuz berdi.' };
  }
}

function buildOrderSmsMessage(payload: z.infer<typeof notifySmsSchema>): string {
  const itemsText = payload.items
    .map((item) => `${sanitizeSmsText(item.productName, 36)} (${item.size}) x${item.quantity}`)
    .join(', ');
  const message = [
    `QOMAT yangi buyurtma #${payload.orderNumber}`,
    `Ism: ${sanitizeSmsText(payload.customerName, 50)}`,
    `Tel: ${payload.customerPhone}`,
    `Manzil: ${sanitizeSmsText(payload.customerAddress, 110)}`,
    `Mahsulot: ${itemsText.slice(0, 180)}`,
    `Jami: ${formatSum(payload.totalAmount)} so'm`,
  ].join('\n');
  return message.slice(0, 480);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use('/api', express.json({ limit: '64kb' }));

  app.post('/api/orders/notify-sms', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        ok: false,
        smsStatus: 'xato',
        smsError: "Juda ko'p so'rov yuborildi. Birozdan so'ng urinib ko'ring.",
      });
      return;
    }

    const parsed = notifySmsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        smsStatus: 'xato',
        smsError: "Buyurtma ma'lumotlari noto'g'ri formatda.",
      });
      return;
    }

    const message = buildOrderSmsMessage(parsed.data);
    const result = await sendEskizSms(message);
    res.status(200).json(result);
  });

  app.get('/api/admin/sms-status', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminBearerToken(req);
    if (!authCheck.ok) {
      res.status(403).json({ error: authCheck.error || 'Ruxsat berilmadi.' });
      return;
    }
    const cfg = getEskizConfig();
    res.json({
      configured: cfg.configured,
      missingKeys: cfg.missingKeys,
      fromName: cfg.from,
    });
  });

  app.post('/api/admin/test-sms', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminBearerToken(req);
    if (!authCheck.ok) {
      res.status(403).json({ ok: false, smsStatus: 'xato', smsError: authCheck.error || 'Ruxsat berilmadi.' });
      return;
    }
    const result = await sendEskizSms(
      `QOMAT do'kon test SMS xabari. Eskiz.uz ulanishi muvaffaqiyatli ishlamoqda.`
    );
    res.status(200).json(result);
  });

  app.post('/api/admin/retry-order-sms', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminBearerToken(req);
    if (!authCheck.ok) {
      res.status(403).json({ ok: false, smsStatus: 'xato', smsError: authCheck.error || 'Ruxsat berilmadi.' });
      return;
    }
    const parsed = notifySmsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        smsStatus: 'xato',
        smsError: "Buyurtma ma'lumotlari noto'g'ri.",
      });
      return;
    }
    const message = buildOrderSmsMessage(parsed.data);
    const result = await sendEskizSms(message);
    res.status(200).json(result);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`QOMAT server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server start failed:', err);
  process.exit(1);
});
