// Server-only helper. Do not import from Client Components.

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";

// Stable app-specific salt — not a secret; prevents key reuse if the same
// NEXTAUTH_SECRET value is ever shared across multiple applications.
const KEY_SALT = "second-mind-mvp-token-enc-v1";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

function getEncryptionKey(): Buffer {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    throw new Error(
      "NEXTAUTH_SECRET is not set. Add it to .env before using token encryption.",
    );
  }
  return scryptSync(secret, KEY_SALT, KEY_BYTES) as Buffer;
}

/**
 * Encrypts a plaintext string (e.g. an OAuth access or refresh token) and
 * returns a single opaque string in the format:
 *   base64url(iv):base64url(authTag):base64url(ciphertext)
 *
 * The output is safe to store in the `encryptedAccessToken` /
 * `encryptedRefreshToken` columns of the `Integration` model.
 */
export function encryptToken(plaintext: string): string {
  if (!plaintext) {
    throw new Error("encryptToken: plaintext must not be empty.");
  }

  const key = getEncryptionKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    iv.toString("base64url"),
    authTag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(":");
}

/**
 * Decrypts a value produced by `encryptToken` and returns the original
 * plaintext. Throws on any of: wrong format, tampered ciphertext, bad auth
 * tag, or a changed `NEXTAUTH_SECRET`.
 */
export function decryptToken(encryptedValue: string): string {
  const parts = encryptedValue.split(":");
  if (parts.length !== 3) {
    throw new Error(
      "decryptToken: invalid format — expected iv:authTag:ciphertext.",
    );
  }

  const [ivB64, tagB64, cipherB64] = parts;

  let iv: Buffer;
  let authTag: Buffer;
  let ciphertext: Buffer;

  try {
    iv = Buffer.from(ivB64, "base64url");
    authTag = Buffer.from(tagB64, "base64url");
    ciphertext = Buffer.from(cipherB64, "base64url");
  } catch {
    throw new Error(
      "decryptToken: failed to decode base64url components.",
    );
  }

  if (iv.length !== IV_BYTES) {
    throw new Error(
      `decryptToken: invalid IV length (got ${iv.length}, expected ${IV_BYTES}).`,
    );
  }
  if (authTag.length !== TAG_BYTES) {
    throw new Error(
      `decryptToken: invalid auth tag length (got ${authTag.length}, expected ${TAG_BYTES}).`,
    );
  }

  const key = getEncryptionKey();
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  try {
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return plaintext.toString("utf8");
  } catch {
    throw new Error(
      "decryptToken: decryption failed — value may be tampered or the encryption key may have changed.",
    );
  }
}
