'use strict';

/**
 * Minimal, dependency-free TOTP (RFC 6238) / HOTP (RFC 4226) implementation
 * with backup-code helpers. Self-contained so the 2FA behaviour can be
 * verified against the RFC test vectors (see tests/totp-2fa.test.ts).
 */

const crypto = require('crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BACKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I look-alikes

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(input) {
  const clean = String(input || '').toUpperCase().replace(/[\s=-]+/g, '');
  const bytes = [];
  let bits = 0;
  let value = 0;
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) throw Error('Invalid base32 character');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateSecret(byteLength = 20) {
  return base32Encode(crypto.randomBytes(byteLength));
}

function hotp(secretBase32, counter, digits = 6) {
  const key = base32Decode(secretBase32);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac('sha1', key).update(counterBuffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = ((digest[offset] & 0x7f) << 24) | ((digest[offset + 1] & 0xff) << 16) | ((digest[offset + 2] & 0xff) << 8) | (digest[offset + 3] & 0xff);
  return String(binary % (10 ** digits)).padStart(digits, '0');
}

function totp(secretBase32, timeMs = Date.now(), digits = 6, periodSeconds = 30) {
  return hotp(secretBase32, Math.floor(timeMs / 1000 / periodSeconds), digits);
}

function timingSafeEqualString(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function verifyTotp(secretBase32, code, timeMs = Date.now(), windowSteps = 1) {
  const clean = String(code || '').replace(/\s/g, '');
  if (!secretBase32 || !/^\d{6}$/.test(clean)) return false;
  const counter = Math.floor(timeMs / 1000 / 30);
  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    if (counter + delta < 0) continue;
    if (timingSafeEqualString(hotp(secretBase32, counter + delta, 6), clean)) return true;
  }
  return false;
}

function otpauthUrl({ issuer = 'SARI ERP', account, secret } = {}) {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account || '')}`;
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

function normalizeBackupCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function backupCodeHash(code) {
  return crypto.createHash('sha256').update(normalizeBackupCode(code)).digest('hex');
}

function formatBackupCode(raw) {
  const clean = normalizeBackupCode(raw).slice(0, 8);
  return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

function generateBackupCodes(count = 10, length = 8) {
  const codes = [];
  for (let i = 0; i < count; i += 1) {
    let raw = '';
    while (raw.length < length) raw += BACKUP_ALPHABET[crypto.randomInt(BACKUP_ALPHABET.length)];
    codes.push(formatBackupCode(raw));
  }
  return codes;
}

module.exports = { base32Encode, base32Decode, generateSecret, hotp, totp, verifyTotp, otpauthUrl, normalizeBackupCode, backupCodeHash, formatBackupCode, generateBackupCodes };
