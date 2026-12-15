import { randomBytes, timingSafeEqual } from 'node:crypto'
import { sha256Hex } from './cryptoPassport'

/**
 * Zero-dependency security utilities:
 * - Scoped API key generation & SHA-256 hashing
 * - Timing-safe comparison
 * - NoSQL operator sanitization
 * - Lightweight sliding-window rate limiter
 */

export function generateApiKeyToken(): { rawKey: string; prefix: string; keyHash: string } {
  const secret = randomBytes(24).toString('base64url')
  const rawKey = `vm_live_${secret}`
  const prefix = rawKey.slice(0, 14)
  const keyHash = sha256Hex(rawKey)
  return { rawKey, prefix, keyHash }
}

export function hashApiKey(rawKey: string): string {
  return sha256Hex(rawKey)
}

export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'))
}

export function sanitizeSlug(input: string): string {
  const cleaned = input.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-')
  if (!cleaned || cleaned.length < 2 || cleaned.length > 64) {
    throw new Error('App slug must be 2-64 alphanumeric/hyphen characters.')
  }
  return cleaned
}

/**
 * Strips MongoDB operator keys ($..., keys with dots) from untrusted JSON payloads.
 */
export function sanitizePayload<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizePayload(item)) as unknown as T
  }
  const clean: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k.startsWith('$') || k.includes('.')) continue
    clean[k] = sanitizePayload(v)
  }
  return clean as T
}

export class SlidingWindowRateLimiter {
  private hits = new Map<string, number[]>()

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
  ) {}

  allow(key: string): { allowed: boolean; remaining: number } {
    const now = Date.now()
    const cutoff = now - this.windowMs
    const recent = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff)
    if (recent.length >= this.maxRequests) {
      this.hits.set(key, recent)
      return { allowed: false, remaining: 0 }
    }
    recent.push(now)
    this.hits.set(key, recent)
    return { allowed: true, remaining: this.maxRequests - recent.length }
  }
}
