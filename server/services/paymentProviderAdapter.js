import crypto from 'crypto';
import QRCode from 'qrcode';

export const SUPPORTED_QR_PROVIDERS = ['razorpay', 'cashfree'];

const FORBIDDEN_CREDENTIAL_KEYS = [
  'cardnumber',
  'card_number',
  'cvv',
  'cvc',
  'expiry',
  'cardexpiry',
  'upipin',
  'upi_pin',
  'mpin',
  'vpa',
  'customerupiid',
  'upiid',
  'upi_id',
  'bankaccount',
  'accountnumber',
  'ifsc',
];

export const getPaymentProviderConfig = () => {
  const configuredProvider = String(process.env.CANTEEN_PAYMENT_PROVIDER || 'razorpay')
    .trim()
    .toLowerCase();
  const provider = SUPPORTED_QR_PROVIDERS.includes(configuredProvider)
    ? configuredProvider
    : 'razorpay';
  const mode = String(process.env.CANTEEN_PAYMENT_MODE || 'sandbox').trim().toLowerCase() === 'live'
    ? 'live'
    : 'sandbox';

  return {
    provider,
    mode,
    merchantUpiVpa: process.env.CANTEEN_SANDBOX_UPI_VPA || 'canteen.sandbox@razorpay',
    merchantName: process.env.CANTEEN_SANDBOX_MERCHANT_NAME || 'Can Cafe',
    sandboxSecret:
      process.env.CANTEEN_SANDBOX_SECRET ||
      process.env.RAZORPAY_KEY_SECRET ||
      process.env.CASHFREE_SECRET_KEY ||
      'peerpulse_canteen_sandbox_secret',
    razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
    razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
    razorpayUseLiveApi: process.env.RAZORPAY_API_LIVE === 'true',
    cashfreeAppId: process.env.CASHFREE_APP_ID || '',
    cashfreeSecretKey: process.env.CASHFREE_SECRET_KEY || '',
    cashfreeEnv: process.env.CASHFREE_ENV || 'SANDBOX',
    cashfreeUseLiveApi: process.env.CASHFREE_API_LIVE === 'true',
  };
};

/**
 * Security Guard: Refuse any request payload attempting to send raw card numbers, CVVs, or customer UPI IDs/PINs.
 * We never store or accept customer card/UPI credentials in our database.
 */
export const assertNoSensitivePaymentCredentials = (body = {}) => {
  if (!body || typeof body !== 'object') return;
  for (const key of Object.keys(body)) {
    const normalized = key.toLowerCase().replace(/[^a-z_]/g, '');
    if (FORBIDDEN_CREDENTIAL_KEYS.includes(normalized)) {
      const err = new Error(
        `Sensitive payment credential '${key}' is not accepted. Card and UPI credentials must never be sent or stored.`
      );
      err.statusCode = 400;
      throw err;
    }
  }

  // Also reject raw 13-19 digit PAN-like card numbers or email-like UPI handles in transactionId/notes
  const txnStr = String(body.transactionId || '').trim();
  if (/^\d{13,19}$/.test(txnStr.replace(/[\s-]/g, ''))) {
    const err = new Error('Card numbers must never be entered as a transaction reference.');
    err.statusCode = 400;
    throw err;
  }
  if (/@[a-z0-9.-]{2,}$/i.test(txnStr)) {
    const err = new Error('Customer UPI IDs/VPAs must never be stored as a transaction reference.');
    err.statusCode = 400;
    throw err;
  }
};

export const signSandboxIntent = ({ providerOrderId, amount, provider, secret }) =>
  crypto
    .createHmac('sha256', secret)
    .update(`${provider}|${providerOrderId}|${Number(amount).toFixed(2)}`)
    .digest('hex');

const createRemoteSandboxIntent = async ({ provider, order, amountPaise, config }) => {
  if (
    provider === 'razorpay' &&
    config.razorpayUseLiveApi &&
    config.razorpayKeyId &&
    config.razorpayKeySecret
  ) {
    const auth = Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString('base64');
    const resp = await fetch('https://api.razorpay.com/v1/payments/qr_codes', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'upi_qr',
        name: `Order ${order.token}`,
        usage: 'single_use',
        fixed_amount: true,
        payment_amount: amountPaise,
        description: `Campus Canteen Order ${order.token}`,
        notes: { token: order.token },
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      return {
        providerOrderId: data.id,
        qrDataUrl: data.image_url || '',
        qrPayload: data.image_content || '',
      };
    }
  }

  if (
    provider === 'cashfree' &&
    config.cashfreeUseLiveApi &&
    config.cashfreeAppId &&
    config.cashfreeSecretKey
  ) {
    const baseUrl =
      config.cashfreeEnv === 'PRODUCTION'
        ? 'https://api.cashfree.com/pg/orders'
        : 'https://sandbox.cashfree.com/pg/orders';
    const orderRef = `CF_${order.token}_${Date.now()}`;
    const resp = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        'x-client-id': config.cashfreeAppId,
        'x-client-secret': config.cashfreeSecretKey,
        'x-api-version': '2023-08-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        order_id: orderRef,
        order_amount: Number(order.total),
        order_currency: 'INR',
        customer_details: {
          customer_id: order.user?.toString() || 'campus_user',
          customer_phone: '9999999999',
        },
        order_note: `Campus Canteen ${order.token}`,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      return {
        providerOrderId: data.cf_order_id ? String(data.cf_order_id) : orderRef,
        qrPayload: '',
        qrDataUrl: '',
      };
    }
  }

  return null;
};

/**
 * Generates an order-specific or pre-order checkout QR/payment intent for the exact amount branded as Can Cafe.
 */
export const createQrPaymentIntent = async ({
  order = null,
  amount = null,
  referenceTag = 'CART',
  requestedProvider,
}) => {
  const config = getPaymentProviderConfig();
  const chosenProvider = SUPPORTED_QR_PROVIDERS.includes(String(requestedProvider || '').toLowerCase())
    ? String(requestedProvider).toLowerCase()
    : config.provider;

  const exactAmount = Number(order?.total ?? amount ?? 0);
  if (!(exactAmount > 0)) {
    const err = new Error('Order amount must be greater than zero for QR payment.');
    err.statusCode = 400;
    throw err;
  }

  const labelToken = order?.token || referenceTag || 'CART';
  const amountPaise = Math.round(exactAmount * 100);
  const remoteResult = order
    ? await createRemoteSandboxIntent({
        provider: chosenProvider,
        order,
        amountPaise,
        config,
      }).catch(() => null)
    : null;

  const prefix = chosenProvider === 'cashfree' ? 'cf_qr' : 'qr_rzp';
  const providerOrderId =
    remoteResult?.providerOrderId ||
    `${prefix}_${String(labelToken).replace(/[^A-Z0-9]/gi, '')}_${crypto.randomBytes(4).toString('hex')}`;

  const qrPayload =
    remoteResult?.qrPayload ||
    `upi://pay?pa=${encodeURIComponent(config.merchantUpiVpa)}&pn=${encodeURIComponent(
      config.merchantName
    )}&am=${exactAmount.toFixed(2)}&cu=INR&tr=${encodeURIComponent(
      providerOrderId
    )}&tn=${encodeURIComponent(`${config.merchantName} ${labelToken}`)}`;

  const qrDataUrl =
    remoteResult?.qrDataUrl ||
    (await QRCode.toDataURL(qrPayload, { width: 240, margin: 1 }));

  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  const intentSignature = signSandboxIntent({
    providerOrderId,
    amount: exactAmount,
    provider: chosenProvider,
    secret: config.sandboxSecret,
  });

  return {
    merchantName: config.merchantName,
    provider: chosenProvider,
    mode: config.mode,
    providerOrderId,
    amount: exactAmount,
    currency: 'INR',
    qrPayload,
    qrDataUrl,
    expiresAt,
    ...(config.mode === 'sandbox' ? { sandboxSignature: intentSignature } : {}),
  };
};

/**
 * Verifies a pre-placement sandbox checkout QR confirmation cleanly using HMAC-SHA256.
 */
export const verifyCheckoutQrConfirmation = ({
  provider,
  providerOrderId,
  amount,
  signature = '',
  providerPaymentId = '',
}) => {
  const config = getPaymentProviderConfig();
  const chosenProvider = SUPPORTED_QR_PROVIDERS.includes(String(provider || '').toLowerCase())
    ? String(provider).toLowerCase()
    : config.provider;

  if (!providerOrderId) {
    const err = new Error('providerOrderId is required to confirm sandbox QR payment.');
    err.statusCode = 400;
    throw err;
  }

  const exactAmount = Number(amount || 0);
  if (!(exactAmount > 0)) {
    const err = new Error('Invalid checkout payment amount.');
    err.statusCode = 400;
    throw err;
  }

  if (signature) {
    const expectedSig = signSandboxIntent({
      providerOrderId,
      amount: exactAmount,
      provider: chosenProvider,
      secret: config.sandboxSecret,
    });
    const isValidSig =
      signature.length === expectedSig.length &&
      crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSig));
    if (!isValidSig) {
      const err = new Error('Invalid sandbox QR payment signature.');
      err.statusCode = 400;
      throw err;
    }
  } else if (config.mode !== 'sandbox') {
    const err = new Error('Sandbox signature required.');
    err.statusCode = 400;
    throw err;
  }

  const settledPaymentId =
    String(providerPaymentId || '').trim() ||
    `${chosenProvider === 'cashfree' ? 'cfpay' : 'pay'}_${crypto.randomBytes(5).toString('hex')}`;

  return {
    verified: true,
    merchantName: config.merchantName,
    method: 'online',
    provider: chosenProvider,
    providerOrderId,
    providerPaymentId: settledPaymentId,
    transactionId: settledPaymentId,
    confirmationSource: 'qr_sandbox',
  };
};

/**
 * Verifies a sandbox QR payment callback OR Counter Staff manual transaction-ID confirmation fallback.
 */
export const verifySandboxPayment = ({
  payment,
  order,
  providerPaymentId = '',
  transactionId = '',
  signature = '',
  manualFallback = false,
  isStaff = false,
}) => {
  const config = getPaymentProviderConfig();
  const exactAmount = Number(order.total || payment.amount || 0);

  if (manualFallback) {
    if (!isStaff) {
      const err = new Error('Only Counter or Canteen Staff can perform manual transaction-ID confirmation.');
      err.statusCode = 403;
      throw err;
    }
    const cleanRef = String(transactionId || '').trim();
    if (!cleanRef || cleanRef.length < 4) {
      const err = new Error('A valid counter/receipt transaction ID (min 4 characters) is required for manual confirmation.');
      err.statusCode = 400;
      throw err;
    }
    return {
      verified: true,
      method: payment.method || 'online',
      provider: 'manual',
      providerOrderId: payment.providerOrderId || '',
      providerPaymentId: cleanRef,
      transactionId: cleanRef,
      confirmationSource: 'manual_counter',
    };
  }

  if (!payment.providerOrderId) {
    const err = new Error('No active QR payment intent found for this order. Generate a QR intent first.');
    err.statusCode = 400;
    throw err;
  }

  if (payment.qrExpiresAt && new Date(payment.qrExpiresAt).getTime() < Date.now()) {
    const err = new Error('QR payment intent has expired. Please generate a fresh QR code.');
    err.statusCode = 400;
    throw err;
  }

  if (signature) {
    const expectedSig = signSandboxIntent({
      providerOrderId: payment.providerOrderId,
      amount: exactAmount,
      provider: payment.provider || config.provider,
      secret: config.sandboxSecret,
    });
    const isValidSig =
      signature.length === expectedSig.length &&
      crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSig));
    if (!isValidSig) {
      const err = new Error('Invalid sandbox payment signature.');
      err.statusCode = 400;
      throw err;
    }
  } else if (config.mode !== 'sandbox') {
    const err = new Error('Provider signature is required outside sandbox mode.');
    err.statusCode = 400;
    throw err;
  }

  const settledPaymentId =
    String(providerPaymentId || transactionId || '').trim() ||
    `${payment.provider === 'cashfree' ? 'cfpay' : 'pay'}_${crypto.randomBytes(5).toString('hex')}`;

  return {
    verified: true,
    method: 'online',
    provider: payment.provider || config.provider,
    providerOrderId: payment.providerOrderId,
    providerPaymentId: settledPaymentId,
    transactionId: settledPaymentId,
    confirmationSource: 'qr_sandbox',
  };
};
