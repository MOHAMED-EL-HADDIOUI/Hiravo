import crypto from 'node:crypto';

const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'hiravo-super-secret-integration-key-32chars!'; // Must be 32 bytes
const ALGORITHM = 'aes-256-gcm';

export function encryptCredentials(data: Record<string, any>): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(
    ALGORITHM,
    crypto.createHash('sha256').update(ENCRYPTION_KEY).digest(),
    iv
  );

  let encrypted = cipher.update(JSON.stringify(data), 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted}`;
}

export function decryptCredentials(encryptedData: string): Record<string, any> {
  const parts = encryptedData.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted credentials format');
  }

  const [ivHex, tagHex, encryptedHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');

  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    crypto.createHash('sha256').update(ENCRYPTION_KEY).digest(),
    iv
  );
  decipher.setAuthTag(tag);

  let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  return JSON.parse(decrypted);
}

export function hashSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

export function generateApiKey(): { key: string; prefix: string; hash: string } {
  const prefix = 'hrv_live_';
  const randomBytes = crypto.randomBytes(24).toString('hex');
  const key = `${prefix}${randomBytes}`;
  const hash = hashSecret(key);
  return { key, prefix, hash };
}
