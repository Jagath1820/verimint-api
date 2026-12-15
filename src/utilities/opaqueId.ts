import { randomBytes } from 'node:crypto'

/**
 * Zero-dependency prefixed Opaque ID generator.
 * Uses Crockford-style unambiguous base32 alphabet + cryptographic randomness
 * to prevent ID enumeration attacks while keeping IDs compact and URL-safe.
 */

const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz'

export type OpaquePrefix = 'app' | 'rel' | 'bld' | 'key' | 'aud' | 'rule' | 'frz'

export function generateOpaqueId(prefix: OpaquePrefix, length = 16): string {
  const bytes = randomBytes(length)
  let out = ''
  for (let i = 0; i < length; i += 1) {
    out += ALPHABET[bytes[i] % ALPHABET.length]
  }
  return `${prefix}_${out}`
}
