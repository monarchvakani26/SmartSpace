import crypto from 'crypto';

/** Secrets that ship in this repo, docs or compose defaults. They are public, so they are never accepted as real secrets. */
export const KNOWN_WEAK_SECRETS = new Set(['', 'secret', 'changeme', 'supersecretjwtkey_changeme_in_production']);

/**
 * Resolves the JWT signing secret.
 * - Missing or publicly-known secret in production: refuse to start.
 * - Otherwise (development): use a random per-process secret and warn, so a known default can never sign tokens.
 *   Sessions then end whenever the server restarts; set JWT_SECRET in .env to keep them.
 */
export function resolveJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const configured = (env.JWT_SECRET || '').trim();
  const weak = KNOWN_WEAK_SECRETS.has(configured) || configured.length < 16;
  if (!weak) return configured;
  if (env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET is missing or a known default. Set a random value of at least 16 characters (for example: openssl rand -hex 32).');
  }
  console.warn('[security] JWT_SECRET is missing or a known default; using a random per-process secret. Set JWT_SECRET in .env to keep sessions across restarts.');
  return crypto.randomBytes(32).toString('hex');
}

const DEFAULT_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:3000'];

/** Comma-separated CORS_ORIGINS, falling back to local dev origins. A wildcard is never allowed with credentials. */
export function allowedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const configured = (env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter((o) => o && o !== '*');
  return configured.length ? configured : DEFAULT_ORIGINS;
}

let cachedSecret: string | undefined;
/** Resolved lazily (after dotenv has loaded) and cached, so every module signs and verifies with the same secret. */
export function jwtSecret(): string {
  if (!cachedSecret) cachedSecret = resolveJwtSecret();
  return cachedSecret;
}
