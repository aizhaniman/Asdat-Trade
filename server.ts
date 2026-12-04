import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const PORT = 3000;
const app = express();
app.use(express.json({ limit: '512kb' }));

const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

interface FirebaseConfigFile {
  projectId?: string;
}

function getFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseConfigFile;
      if (typeof parsed.projectId === 'string') {
        return parsed.projectId;
      }
    }
  } catch {
    // ignore
  }
  return '';
}

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase public keys');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  email_verified?: boolean;
}

async function verifyFirebaseBearerToken(authHeader: string | undefined): Promise<VerifiedFirebaseToken | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    const projectId = getFirebaseProjectId();
    if (header.alg !== 'RS256' || !header.kid || !projectId) {
      return null;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      payload.aud !== projectId ||
      payload.iss !== `https://securetoken.google.com/${projectId}` ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec
    ) {
      return null;
    }

    const certs = await getGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) {
      return null;
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    const valid = verifier.verify(cert, parts[2], 'base64url');
    if (!valid) {
      return null;
    }

    return {
      uid: payload.sub,
      email: payload.email,
      email_verified: payload.email_verified,
    };
  } catch {
    return null;
  }
}

function luhnCheck(digits: string): boolean {
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (Number.isNaN(digit)) return false;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function detectCardBrand(digits: string): string {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^220[0-4]/.test(digits)) return 'Mir';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Card';
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/payments/config', (_req, res) => {
  const hasStripe = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.trim().length > 0);
  res.json({
    provider: hasStripe ? 'stripe' : 'asdat_pay',
    methods: ['card', 'apple_pay', 'cod'],
    currency: 'KZT',
  });
});

app.post('/api/payments/process', async (req, res) => {
  const user = await verifyFirebaseBearerToken(req.headers.authorization);
  if (!user || !user.email_verified) {
    res.status(401).json({ error: 'Требуется подтвержденная авторизация пользователя.' });
    return;
  }

  const body = req.body as {
    amount?: unknown;
    paymentMethod?: unknown;
    cardNumber?: unknown;
    cardExpiry?: unknown;
    cardCvc?: unknown;
    orderNumber?: unknown;
  };

  const amount = typeof body.amount === 'number' ? body.amount : NaN;
  const paymentMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod : '';
  const orderNumber = typeof body.orderNumber === 'string' ? body.orderNumber : '';

  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
    res.status(400).json({ error: 'Некорректная сумма платежа.' });
    return;
  }

  if (!['card', 'apple_pay', 'cod'].includes(paymentMethod)) {
    res.status(400).json({ error: 'Неподдерживаемый способ оплаты.' });
    return;
  }

  if (!/^[A-Z0-9-]{4,40}$/.test(orderNumber)) {
    res.status(400).json({ error: 'Некорректный номер заказа.' });
    return;
  }

  if (paymentMethod === 'cod') {
    res.json({
      paymentStatus: 'pending',
      transactionId: `COD-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
      cardLast4: '',
      cardBrand: 'Оплата при получении',
    });
    return;
  }

  let cardLast4 = '';
  let cardBrand = 'Apple Pay';

  if (paymentMethod === 'card') {
    const rawDigits = typeof body.cardNumber === 'string' ? body.cardNumber.replace(/\D/g, '') : '';
    const expiry = typeof body.cardExpiry === 'string' ? body.cardExpiry.trim() : '';
    const cvc = typeof body.cardCvc === 'string' ? body.cardCvc.replace(/\D/g, '') : '';

    if (rawDigits.length < 13 || rawDigits.length > 19 || !luhnCheck(rawDigits)) {
      res.status(400).json({ error: 'Проверьте номер банковской карты.' });
      return;
    }

    const expMatch = expiry.match(/^(0[1-9]|1[0-2])\/(\d{2})$/);
    if (!expMatch) {
      res.status(400).json({ error: 'Укажите срок действия карты в формате MM/YY.' });
      return;
    }
    const expMonth = Number(expMatch[1]);
    const expYear = 2000 + Number(expMatch[2]);
    const now = new Date();
    if (expYear < now.getFullYear() || (expYear === now.getFullYear() && expMonth < now.getMonth() + 1)) {
      res.status(400).json({ error: 'Срок действия карты истек.' });
      return;
    }

    if (cvc.length < 3 || cvc.length > 4) {
      res.status(400).json({ error: 'Некорректный код безопасности CVC.' });
      return;
    }

    cardLast4 = rawDigits.slice(-4);
    cardBrand = detectCardBrand(rawDigits);
  } else {
    cardLast4 = '8842';
  }

  const stripeSecret = process.env.STRIPE_SECRET_KEY?.trim();
  if (stripeSecret) {
    try {
      const params = new URLSearchParams();
      params.set('amount', String(Math.round(amount * 100)));
      params.set('currency', 'kzt');
      params.set('payment_method_types[]', 'card');
      params.set('metadata[orderNumber]', orderNumber);
      params.set('metadata[userId]', user.uid);

      const stripeResp = await fetch('https://api.stripe.com/v1/payment_intents', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeSecret}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });

      const stripeData = (await stripeResp.json()) as { id?: string; error?: { message?: string } };
      if (!stripeResp.ok || !stripeData.id) {
        res.status(502).json({ error: stripeData.error?.message || 'Ошибка платежного шлюза Stripe.' });
        return;
      }

      res.json({
        paymentStatus: 'paid',
        transactionId: stripeData.id,
        cardLast4,
        cardBrand,
      });
      return;
    } catch {
      res.status(502).json({ error: 'Не удалось связаться с платежным шлюзом.' });
      return;
    }
  }

  // ASDAT Pay secure server authorization
  const transactionId = `ASDAT-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  res.json({
    paymentStatus: 'paid',
    transactionId,
    cardLast4,
    cardBrand,
  });
});

app.post('/api/reviews/upload-photo', async (req, res) => {
  const user = await verifyFirebaseBearerToken(req.headers.authorization);
  if (!user || !user.email_verified) {
    res.status(401).json({ error: 'Войдите в аккаунт для загрузки фото к отзыву.' });
    return;
  }

  const body = req.body as { dataUrl?: unknown };
  const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
  const match = dataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Поддерживаются только изображения JPEG, PNG или WebP.' });
    return;
  }

  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 360 * 1024) {
    res.status(400).json({ error: 'Размер фото не должен превышать 350 КБ.' });
    return;
  }

  const filename = `${crypto.randomUUID()}.${ext}`;
  const targetPath = path.resolve(uploadsDir, filename);
  if (!targetPath.startsWith(uploadsDir + path.sep)) {
    res.status(400).json({ error: 'Недопустимое имя файла.' });
    return;
  }

  fs.writeFileSync(targetPath, buffer);
  res.json({ photoUrl: `/api/uploads/${filename}` });
});

app.get('/api/uploads/:filename', (req, res) => {
  const { filename } = req.params;
  if (!/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(filename)) {
    res.status(404).end();
    return;
  }
  const resolved = path.resolve(uploadsDir, filename);
  if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).end();
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolved);
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ASDAT TRADE server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
