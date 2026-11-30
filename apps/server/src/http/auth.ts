import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Yonetim paneli kimlik dogrulamasi.
 * - Sifre .env icindeki ADMIN_PASSWORD'dan okunur.
 * - Tanimli degilse ilk calismada rastgele sifre uretilip data/admin-password.txt dosyasina yazilir.
 * - Basarili giriste HMAC imzali, sureli bir belirtec (token) verilir.
 */
export class AdminAuth {
  private readonly secret: Buffer;
  private readonly password: string;
  readonly generatedPasswordFile: string | null = null;
  private attempts = new Map<string, number[]>();

  constructor(dataDir: string, envPassword: string | undefined) {
    const secretFile = path.join(dataDir, 'secret.key');
    if (existsSync(secretFile)) {
      this.secret = Buffer.from(readFileSync(secretFile, 'utf8').trim(), 'hex');
    } else {
      this.secret = randomBytes(32);
      writeFileSync(secretFile, this.secret.toString('hex'), { mode: 0o600 });
    }
    if (envPassword) {
      this.password = envPassword;
    } else {
      const pwFile = path.join(dataDir, 'admin-password.txt');
      if (existsSync(pwFile)) {
        this.password = readFileSync(pwFile, 'utf8').trim();
      } else {
        this.password = randomBytes(6).toString('base64url');
        writeFileSync(pwFile, this.password, { mode: 0o600 });
      }
      this.generatedPasswordFile = pwFile;
    }
  }

  /** Kaba kuvvet denemelerine karsi IP basina dakikada 10 deneme */
  allowAttempt(ip: string, now = Date.now()): boolean {
    const list = (this.attempts.get(ip) ?? []).filter((t) => now - t < 60_000);
    list.push(now);
    this.attempts.set(ip, list);
    return list.length <= 10;
  }

  checkPassword(input: string): boolean {
    const a = createHmac('sha256', this.secret).update(input).digest();
    const b = createHmac('sha256', this.secret).update(this.password).digest();
    return timingSafeEqual(a, b);
  }

  issueToken(ttlHours = 24): string {
    const payload = Buffer.from(JSON.stringify({ exp: Date.now() + ttlHours * 3600_000, n: randomBytes(6).toString('hex') })).toString('base64url');
    const sig = createHmac('sha256', this.secret).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  verifyToken(token: string | undefined | null): boolean {
    if (!token || typeof token !== 'string') return false;
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return false;
    const expected = createHmac('sha256', this.secret).update(payload).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
    try {
      const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      return typeof exp === 'number' && exp > Date.now();
    } catch {
      return false;
    }
  }

  get passwordForTests(): string {
    return this.password;
  }
}
