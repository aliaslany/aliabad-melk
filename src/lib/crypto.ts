import crypto from "node:crypto";

/**
 * Constant-time string comparison guarding against timing side-channels.
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length || bufA.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Generates a 6-digit CSPRNG numeric OTP code.
 */
export function generateOtpCode(digits = 6): string {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits;
  return String(crypto.randomInt(min, max));
}

/**
 * Computes an HMAC-SHA256 hash of a phone + OTP code using server-side pepper.
 * Never store plaintext OTP codes in PostgreSQL.
 */
export function hashOtpCode(phone: string, code: string, pepper: string): string {
  return crypto
    .createHmac("sha256", pepper)
    .update(`${phone}:${code}`)
    .digest("hex");
}

/**
 * Generates a cryptographically strong opaque session token and its SHA-256 hash.
 */
export function generateSessionToken(): { token: string; tokenHash: string } {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  return { token, tokenHash };
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function parseAesKey(hexKey: string): Buffer {
  const key = Buffer.from(hexKey, "hex");
  if (key.length !== 32) {
    throw new Error("DATA_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).");
  }
  return key;
}

/**
 * Encrypts sensitive field values (e.g., national ID, deed numbers) using AES-256-GCM.
 * Returns compact `v1:<ivHex>:<authTagHex>:<ciphertextHex>`.
 */
export function encryptSensitiveField(plaintext: string, hexKey: string): string {
  const key = parseAesKey(hexKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSensitiveField(payload: string, hexKey: string): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted field payload format.");
  }
  const [, ivHex, tagHex, ctHex] = parts;
  if (!ivHex || !tagHex || !ctHex) {
    throw new Error("Malformed encrypted field components.");
  }
  const key = parseAesKey(hexKey);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(ctHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/**
 * Signs a short-lived private file download URL token bound to fileId + userId + exp.
 */
export function signPrivateFileToken(params: {
  fileId: string;
  userId: string;
  secret: string;
  ttlSeconds?: number;
  nowEpochSec?: number;
}): { exp: number; sig: string } {
  const nowSec = params.nowEpochSec ?? Math.floor(Date.now() / 1000);
  const ttl = params.ttlSeconds ?? 300; // 5 minutes default
  const exp = nowSec + ttl;
  const sig = crypto
    .createHmac("sha256", params.secret)
    .update(`file:${params.fileId}:user:${params.userId}:exp:${exp}`)
    .digest("hex");
  return { exp, sig };
}

export function verifyPrivateFileToken(params: {
  fileId: string;
  userId: string;
  exp: number;
  sig: string;
  secret: string;
  nowEpochSec?: number;
}): boolean {
  const nowSec = params.nowEpochSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(params.exp) || params.exp < nowSec) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", params.secret)
    .update(`file:${params.fileId}:user:${params.userId}:exp:${params.exp}`)
    .digest("hex");
  return timingSafeEqualStr(expected, params.sig);
}
