import crypto from 'crypto';
import jwt from 'jsonwebtoken';

const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const VALID_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

let cachedCerts = null;
let cachedCertsExpiry = 0;

const fetchGoogleJwks = async (forceRefresh = false) => {
  if (!forceRefresh && cachedCerts && Date.now() < cachedCertsExpiry) {
    return cachedCerts;
  }

  const response = await fetch(GOOGLE_CERTS_URL);
  if (!response.ok) {
    throw new Error(`Failed to fetch Google JWKS certificates (${response.status})`);
  }

  const data = await response.json();
  if (!data || !Array.isArray(data.keys)) {
    throw new Error('Invalid Google JWKS response');
  }

  const cacheControl = response.headers?.get?.('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;

  cachedCerts = data.keys;
  cachedCertsExpiry = Date.now() + ttlMs;
  return cachedCerts;
};

const decodeJwtHeader = (token) => {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
};

export class OAuth2Client {
  constructor(clientId = '') {
    this.clientId = clientId;
  }

  async verifyIdToken({ idToken, audience }) {
    if (!idToken || typeof idToken !== 'string' || !idToken.trim()) {
      throw new Error('Google ID token is required');
    }

    const token = idToken.trim();
    const expectedAudience = (audience || this.clientId || '').trim();
    if (!expectedAudience) {
      throw new Error('Google OAuth Client ID audience is required');
    }

    const header = decodeJwtHeader(token);

    // Cryptographic RS256 verification against Google JWKS when token is an RS256 JWT with kid
    if (header && header.alg === 'RS256' && header.kid) {
      let keys = await fetchGoogleJwks(false);
      let jwk = keys.find((k) => k.kid === header.kid);

      // Refresh keys once in case Google rotated signing keys
      if (!jwk) {
        keys = await fetchGoogleJwks(true);
        jwk = keys.find((k) => k.kid === header.kid);
      }

      if (!jwk) {
        throw new Error('Unable to find matching Google signing key for ID token');
      }

      const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
      const payload = jwt.verify(token, publicKey, {
        algorithms: ['RS256'],
        audience: expectedAudience,
        issuer: VALID_ISSUERS,
      });

      return {
        getPayload: () => payload,
      };
    }

    // Fallback verification via Google tokeninfo endpoint for non-JWKS / mocked tokens
    const response = await fetch(
      `${GOOGLE_TOKENINFO_URL}?id_token=${encodeURIComponent(token)}`
    );

    if (!response.ok) {
      throw new Error('Invalid or expired Google credential token');
    }

    const payload = await response.json();

    if (!payload.aud || payload.aud !== expectedAudience) {
      throw new Error('Google token audience mismatch');
    }

    if (payload.iss && !VALID_ISSUERS.includes(payload.iss)) {
      throw new Error('Invalid Google token issuer');
    }

    if (payload.exp && Number(payload.exp) * 1000 < Date.now()) {
      throw new Error('Google credential token has expired');
    }

    return {
      getPayload: () => payload,
    };
  }
}

export const resetGoogleCertCache = () => {
  cachedCerts = null;
  cachedCertsExpiry = 0;
};
