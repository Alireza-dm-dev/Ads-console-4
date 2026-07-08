// Server only. Do not import from Client Components.

import {
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const OAUTH_STATE_COOKIE_NAME = "oauth_state";

const ALLOWED_PLATFORMS = [
  "GOOGLE_ADS",
  "GOOGLE_ANALYTICS_4",
  "GOOGLE_SEARCH_CONSOLE",
] as const;

type AllowedPlatform = (typeof ALLOWED_PLATFORMS)[number];

const DEFAULT_MAX_AGE_MS = 10 * 60 * 1000; // 10 minutes

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

function getNexAuthSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    throw new Error(
      "NEXTAUTH_SECRET is not set. Add it to .env before using OAuth state.",
    );
  }
  return secret;
}

function isAllowedPlatform(value: string): value is AllowedPlatform {
  return (ALLOWED_PLATFORMS as readonly string[]).includes(value);
}

function sign(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Creates a signed OAuth state string for CSRF protection.
 *
 * Format: `base64url(JSON payload).<HMAC-SHA256 signature>`
 *
 * The payload contains `platform`, a random `nonce`, and `issuedAt` so the
 * callback route can recover the platform, detect replays, and enforce
 * expiry — all without touching a database.
 */
export function createOAuthState(platform: string): string {
  if (!isAllowedPlatform(platform)) {
    throw new Error(
      `createOAuthState: unknown platform "${platform}". ` +
        `Allowed values: ${ALLOWED_PLATFORMS.join(", ")}.`,
    );
  }

  const secret = getNexAuthSecret();
  const nonce = randomBytes(16).toString("hex");
  const issuedAt = Date.now();

  const payload = JSON.stringify({ platform, nonce, issuedAt });
  const encodedPayload = Buffer.from(payload, "utf8").toString("base64url");
  const signature = sign(encodedPayload, secret);

  return `${encodedPayload}.${signature}`;
}

/**
 * Verifies a state string produced by `createOAuthState`.
 *
 * Throws on any of: wrong format, tampered payload, unknown platform, bad
 * timestamp, or an expired state (default window: 10 minutes).
 *
 * Returns the parsed `{ platform, nonce, issuedAt }` when valid.
 */
export function verifyOAuthState(
  state: string,
  options?: { maxAgeMs?: number },
): { platform: string; nonce: string; issuedAt: number } {
  const maxAgeMs = options?.maxAgeMs ?? DEFAULT_MAX_AGE_MS;

  const parts = state.split(".");
  if (parts.length !== 2) {
    throw new Error(
      "verifyOAuthState: invalid format — expected payload.signature.",
    );
  }

  const [encodedPayload, receivedSignature] = parts;

  // Recompute and compare signatures in constant time to prevent timing attacks.
  const secret = getNexAuthSecret();
  const expectedSignature = sign(encodedPayload, secret);

  let expectedBuf: Buffer;
  let receivedBuf: Buffer;
  try {
    expectedBuf = Buffer.from(expectedSignature, "base64url");
    receivedBuf = Buffer.from(receivedSignature, "base64url");
  } catch {
    throw new Error("verifyOAuthState: failed to decode signature.");
  }

  if (
    expectedBuf.length !== receivedBuf.length ||
    !timingSafeEqual(expectedBuf, receivedBuf)
  ) {
    throw new Error("verifyOAuthState: signature mismatch — state may be tampered.");
  }

  // Decode and parse the payload only after signature is confirmed valid.
  let parsed: unknown;
  try {
    const json = Buffer.from(encodedPayload, "base64url").toString("utf8");
    parsed = JSON.parse(json);
  } catch {
    throw new Error("verifyOAuthState: failed to decode or parse payload.");
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    Array.isArray(parsed)
  ) {
    throw new Error("verifyOAuthState: payload is not a JSON object.");
  }

  const { platform, nonce, issuedAt } = parsed as Record<string, unknown>;

  if (typeof platform !== "string" || !isAllowedPlatform(platform)) {
    throw new Error(
      `verifyOAuthState: unknown or missing platform in payload.`,
    );
  }

  if (typeof nonce !== "string" || !nonce) {
    throw new Error("verifyOAuthState: missing or invalid nonce in payload.");
  }

  if (typeof issuedAt !== "number" || !Number.isFinite(issuedAt)) {
    throw new Error("verifyOAuthState: missing or invalid issuedAt in payload.");
  }

  const age = Date.now() - issuedAt;
  if (age < 0 || age > maxAgeMs) {
    throw new Error(
      `verifyOAuthState: state has expired (age ${age}ms, max ${maxAgeMs}ms).`,
    );
  }

  return { platform, nonce, issuedAt };
}
