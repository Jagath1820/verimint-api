import {
  createHash,
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  createPublicKey,
  createPrivateKey,
} from 'node:crypto'
import type { AuditEntry, ReleasePassport, SigningKeyMaterial } from '../types/models'

/**
 * Zero-dependency Ed25519 Release Passport signer, offline verifier,
 * did:web document builder, and tamper-evident SHA-256 hash-chained audit ledger.
 */

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`
  }
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex')
}

export function generateSigningKeyMaterial(domain: string): SigningKeyMaterial {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString()
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()

  // Extract raw 32-byte Ed25519 public key from SPKI DER (last 32 bytes)
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' }) as Buffer
  const rawPub = spkiDer.subarray(spkiDer.length - 32)
  const publicKeyMultibase = `z${rawPub.toString('base64url')}`

  const encodedDomain = domain.replace(/:/g, '%3A')
  const issuerDid = `did:web:${encodedDomain}`
  const keyFingerprint = sha256Hex(publicKeyPem).slice(0, 12)
  const keyId = `${issuerDid}#key-${keyFingerprint}`

  return {
    keyId,
    issuerDid,
    publicKeyPem,
    privateKeyPem,
    publicKeyMultibase,
    createdAt: new Date().toISOString(),
  }
}

export function buildDidDocument(keys: SigningKeyMaterial) {
  return {
    '@context': [
      'https://www.w3.org/ns/did/v1',
      'https://w3id.org/security/suites/ed25519-2020/v1',
    ],
    id: keys.issuerDid,
    verificationMethod: [
      {
        id: keys.keyId,
        type: 'Ed25519VerificationKey2020',
        controller: keys.issuerDid,
        publicKeyMultibase: keys.publicKeyMultibase,
        publicKeyPem: keys.publicKeyPem,
      },
    ],
    authentication: [keys.keyId],
    assertionMethod: [keys.keyId],
  }
}

type UnsignedPassport = Omit<ReleasePassport, 'signature'>

export function signReleasePassport(
  payload: UnsignedPassport,
  keys: SigningKeyMaterial,
): ReleasePassport {
  const canonical = canonicalJson(payload)
  const privateKeyObj = createPrivateKey(keys.privateKeyPem)
  const sig = cryptoSign(null, Buffer.from(canonical, 'utf8'), privateKeyObj).toString(
    'base64url',
  )
  return {
    ...payload,
    signature: sig,
  }
}

export function verifyReleasePassport(
  passport: ReleasePassport,
  publicKeyPem: string,
): { valid: boolean; reason?: string } {
  try {
    const { signature, ...unsigned } = passport
    if (!signature) {
      return { valid: false, reason: 'Missing Ed25519 signature.' }
    }
    const canonical = canonicalJson(unsigned)
    const pubKeyObj = createPublicKey(publicKeyPem)
    const ok = cryptoVerify(
      null,
      Buffer.from(canonical, 'utf8'),
      pubKeyObj,
      Buffer.from(signature, 'base64url'),
    )
    return ok ? { valid: true } : { valid: false, reason: 'Invalid Ed25519 signature.' }
  } catch (err) {
    return {
      valid: false,
      reason: err instanceof Error ? err.message : 'Verification error.',
    }
  }
}

export function computeAuditHash(
  entry: Omit<AuditEntry, 'hash'>,
): string {
  return sha256Hex(canonicalJson(entry))
}

export function verifyAuditChain(entries: AuditEntry[]): {
  valid: boolean
  checkedCount: number
  brokenAtSequence?: number
  reason?: string
} {
  const sorted = [...entries].sort((a, b) => a.sequence - b.sequence)
  let expectedPrevHash = 'GENESIS'

  for (let i = 0; i < sorted.length; i += 1) {
    const entry = sorted[i]
    if (entry.sequence !== i + 1) {
      return {
        valid: false,
        checkedCount: i,
        brokenAtSequence: entry.sequence,
        reason: `Sequence gap detected: expected ${i + 1}, found ${entry.sequence}.`,
      }
    }
    if (entry.prevHash !== expectedPrevHash) {
      return {
        valid: false,
        checkedCount: i,
        brokenAtSequence: entry.sequence,
        reason: `Broken prevHash link at sequence ${entry.sequence}.`,
      }
    }
    const { hash, ...withoutHash } = entry
    const recomputed = computeAuditHash(withoutHash)
    if (hash !== recomputed) {
      return {
        valid: false,
        checkedCount: i,
        brokenAtSequence: entry.sequence,
        reason: `Tampered payload detected at sequence ${entry.sequence}.`,
      }
    }
    expectedPrevHash = hash
  }

  return {
    valid: true,
    checkedCount: sorted.length,
  }
}
