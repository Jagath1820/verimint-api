import { createHash, createPublicKey, timingSafeEqual, verify, type JsonWebKey } from 'node:crypto'
import type { Request } from 'express'
import { config } from '../config/config'

export interface VerifiedOdeUser {
  id: string
  name: string
  role: string
  permissions: string[]
}

interface OdeTokenPayload {
  suite?: string
  root: {
    sub: string
    iss?: string
    aud?: string
    iat?: number
    exp: number
    jti?: string
    popPublicKey?: string | JsonWebKey
    userInfo?: {
      name?: string
      role?: string
      permissions?: string[]
    }
  }
}

export class OdeAuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 401,
    public readonly code: string = 'UNAUTHORIZED',
  ) {
    super(message)
    this.name = 'OdeAuthError'
  }
}

const seenNonces = new Map<string, number>()

function verifyAndRecordNonce(nonce: string): boolean {
  const now = Date.now()
  if (seenNonces.size > 2000) {
    for (const [n, exp] of seenNonces.entries()) {
      if (exp <= now) seenNonces.delete(n)
    }
  }
  if (seenNonces.has(nonce)) return false
  seenNonces.set(nonce, now + 300_000)
  return true
}

function parsePopPublicKey(publicKeyInput: string | JsonWebKey) {
  if (typeof publicKeyInput === 'object' && publicKeyInput !== null) {
    return createPublicKey({ key: publicKeyInput, format: 'jwk' })
  }
  const trimmed = publicKeyInput.trim()
  if (trimmed.startsWith('{')) {
    return createPublicKey({ key: JSON.parse(trimmed) as JsonWebKey, format: 'jwk' })
  }
  return createPublicKey(trimmed)
}

function verifyPoPSignature(
  publicKeyInput: string | JsonWebKey,
  signature: string,
  method: string,
  paths: string[],
  timestamp: string,
  nonce: string,
): boolean {
  try {
    const sigBuffer = Buffer.from(signature, 'base64url')
    const key = parsePopPublicKey(publicKeyInput)

    const check = (candidatePath: string) => {
      const message = Buffer.from(`${method.toUpperCase()}:${candidatePath}:${timestamp}:${nonce}`, 'utf8')
      if (key.asymmetricKeyType === 'ed25519') {
        return verify(null, message, key, sigBuffer)
      }
      if (sigBuffer.length === 64) {
        return verify('sha256', message, { key, dsaEncoding: 'ieee-p1363' }, sigBuffer)
      }
      return verify('sha256', message, key, sigBuffer)
    }

    for (const rawPath of paths) {
      if (!rawPath) continue
      if (check(rawPath)) return true
      if (rawPath.endsWith('/') && check(rawPath.slice(0, -1))) return true
      if (!rawPath.endsWith('/') && check(`${rawPath}/`)) return true
    }
    return false
  } catch {
    return false
  }
}

function validatePoPHeaders(req: Request, popPublicKey: string | JsonWebKey): void {
  const popSignature = req.headers['x-ode-signature'] as string | undefined
  const popTimestamp = req.headers['x-ode-timestamp'] as string | undefined
  const popNonce = req.headers['x-ode-nonce'] as string | undefined

  if (!popSignature || !popTimestamp || !popNonce) {
    throw new OdeAuthError('Missing required Proof-of-Possession (PoP) signature headers', 401, 'UNAUTHORIZED')
  }

  const ts = parseInt(popTimestamp, 10)
  if (Number.isNaN(ts) || Math.abs(Date.now() - ts * 1000) > 300_000) {
    throw new OdeAuthError('PoP signature timestamp expired', 401, 'UNAUTHORIZED')
  }

  if (!verifyAndRecordNonce(popNonce)) {
    throw new OdeAuthError('PoP replay attack detected: nonce already used', 401, 'UNAUTHORIZED')
  }

  const fullPath = (req.originalUrl || req.url || req.path).split('?')[0]
  const validSig = verifyPoPSignature(
    popPublicKey,
    popSignature,
    req.method,
    [fullPath, req.path],
    popTimestamp,
    popNonce,
  )

  if (!validSig) {
    throw new OdeAuthError('Cryptographic Proof-of-Possession verification failed', 401, 'UNAUTHORIZED')
  }
}

// JWKS cache for standard ODE-signed JWTs
let jwksCache: { keys: Map<string, string>; fetchedAt: number } | null = null
const JWKS_TTL_MS = 5 * 60_000

async function getJwksKeys(forceRefresh = false): Promise<Map<string, string>> {
  if (!forceRefresh && jwksCache && Date.now() - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache.keys
  }

  const jwksUrl = config.get('jwksUrl')
  if (!jwksUrl) {
    throw new OdeAuthError('ODE JWKS verification endpoint is not configured', 500, 'AUTH_MISCONFIGURED')
  }

  const res = await fetch(jwksUrl, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) {
    throw new OdeAuthError('Unable to load ODE verification keys', 503, 'AUTH_UNAVAILABLE')
  }
  const payload = (await res.json()) as { keys?: Array<Record<string, unknown>> }
  if (!Array.isArray(payload.keys)) {
    throw new OdeAuthError('Invalid JWKS response from ODE', 502, 'AUTH_UNAVAILABLE')
  }

  const map = new Map<string, string>()
  for (const key of payload.keys) {
    if (typeof key.kid === 'string') {
      const pem = createPublicKey({ key: key as JsonWebKey, format: 'jwk' })
        .export({ type: 'spki', format: 'pem' })
        .toString()
      map.set(key.kid, pem)
    }
  }
  jwksCache = { keys: map, fetchedAt: Date.now() }
  return map
}

async function verifyStandardJwt(token: string, req: Request): Promise<VerifiedOdeUser> {
  const parts = token.split('.')
  if (parts.length !== 3) {
    throw new OdeAuthError('Invalid or expired token', 401, 'UNAUTHORIZED')
  }

  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
    alg?: string
    kid?: string
  }
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<string, unknown>
  const signature = Buffer.from(parts[2], 'base64url')
  const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8')

  let keys = await getJwksKeys(false)
  let pem = (header.kid && keys.get(header.kid)) || keys.values().next().value
  if (!pem) {
    keys = await getJwksKeys(true)
    pem = (header.kid && keys.get(header.kid)) || keys.values().next().value
  }
  if (!pem) {
    throw new OdeAuthError('Invalid or expired token', 401, 'UNAUTHORIZED')
  }

  const pubKey = createPublicKey(pem)
  const alg = header.alg || 'RS256'
  const verified =
    alg === 'EdDSA'
      ? verify(null, signingInput, pubKey, signature)
      : verify('sha256', signingInput, pubKey, signature)

  if (!verified) {
    throw new OdeAuthError('Invalid or expired token', 401, 'UNAUTHORIZED')
  }

  const now = Math.floor(Date.now() / 1000)
  if (typeof payload.exp === 'number' && now > payload.exp) {
    throw new OdeAuthError('Invalid or expired token', 401, 'UNAUTHORIZED')
  }

  const expectedIssuer = config.get('jwtIssuer')
  if (expectedIssuer && payload.iss && payload.iss !== expectedIssuer) {
    throw new OdeAuthError('Invalid or expired token', 401, 'UNAUTHORIZED')
  }

  const expectedAudience = config.get('jwtAudience')
  if (expectedAudience && payload.aud && payload.aud !== expectedAudience) {
    throw new OdeAuthError('Invalid or expired token', 401, 'UNAUTHORIZED')
  }

  const popPublicKey =
    (payload.popPublicKey as string | JsonWebKey | undefined) ||
    (payload.pop_public_key as string | JsonWebKey | undefined)
  if (popPublicKey) {
    validatePoPHeaders(req, popPublicKey)
  }

  const userInfo = (payload.userInfo && typeof payload.userInfo === 'object'
    ? payload.userInfo
    : {}) as Record<string, unknown>

  return {
    id: String(payload.sub || payload.id || ''),
    name: String(userInfo.name || payload.name || payload.sub || 'admin'),
    role: String(userInfo.role || payload.role || 'tenant').toLowerCase(),
    permissions: Array.isArray(userInfo.permissions)
      ? (userInfo.permissions as string[])
      : Array.isArray(payload.permissions)
        ? (payload.permissions as string[])
        : [],
  }
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

export function matchesConfiguredClientCredentials(
  clientId?: string,
  clientSecret?: string,
): boolean {
  const expectedId = config.get('odeClientId')
  const expectedSecret = config.get('odeClientSecret')
  if (!expectedId || !expectedSecret || !clientId || !clientSecret) return false
  return safeEqual(clientId.trim(), expectedId) && safeEqual(clientSecret.trim(), expectedSecret)
}

/**
 * Verifies CLIENT_ID and CLIENT_SECRET against ODE's /token endpoint at startup.
 * Required in production; warns in local/dev if ODE is unreachable.
 */
export async function verifyOdeClientCredentials(): Promise<void> {
  const stage = config.get('stage')
  const tokenUrl = config.get('odeTokenUrl')
  const clientId = config.get('odeClientId')
  const clientSecret = config.get('odeClientSecret')

  if (!clientId || !clientSecret) {
    if (stage === 'production') {
      throw new Error('CLIENT_ID and CLIENT_SECRET are required for ODE authentication in production')
    }
    console.warn('[VeriMint] CLIENT_ID / CLIENT_SECRET not set — skipping ODE client credential check in local mode')
    return
  }

  if (!tokenUrl) {
    if (stage === 'production') {
      throw new Error('ODE_API_URL or TOKEN_URL is required in production')
    }
    return
  }

  try {
    const res = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:grant-type:ode_request',
        client_id: clientId,
        client_secret: clientSecret,
        correlation_id: `verimint-boot-${Date.now()}`,
      }),
      signal: AbortSignal.timeout(8000),
    })

    if (!res.ok) {
      const msg = `ODE client credential verification failed with status ${res.status}`
      if (stage === 'production') throw new Error(msg)
      console.warn(`[VeriMint] ${msg}`)
      return
    }
    console.log('[VeriMint] ODE client credentials verified')
  } catch (err) {
    if (stage === 'production') throw err
    console.warn(
      `[VeriMint] ODE startup verification skipped (${err instanceof Error ? err.message : 'unreachable'})`,
    )
  }
}

// Short-lived cache for ODE /ode/verify integrity checks
const verifiedOdeTokens = new Map<string, number>()

async function verifyNativeOdeWithServer(token: string): Promise<void> {
  const verifyUrl = config.get('odeVerifyUrl')
  if (!verifyUrl) return

  const tokenHash = createHash('sha256').update(token).digest('hex')
  const cachedUntil = verifiedOdeTokens.get(tokenHash)
  if (cachedUntil && Date.now() < cachedUntil) return

  try {
    const res = await fetch(verifyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) {
      throw new OdeAuthError('Invalid or expired token', 401, 'UNAUTHORIZED')
    }
    const result = (await res.json()) as { valid?: boolean; reason?: string }
    if (result.valid === false) {
      throw new OdeAuthError(result.reason || 'Invalid or expired token', 401, 'UNAUTHORIZED')
    }
    if (verifiedOdeTokens.size > 1000) verifiedOdeTokens.clear()
    verifiedOdeTokens.set(tokenHash, Date.now() + 60_000)
  } catch (err) {
    if (err instanceof OdeAuthError) throw err
    // If ODE server is temporarily unreachable, fail closed in production
    if (config.get('stage') === 'production') {
      throw new OdeAuthError('Unable to verify ODE token with identity server', 503, 'AUTH_UNAVAILABLE')
    }
  }
}

export function extractAuthToken(req: Request): string | null {
  const authHeader = req.headers.authorization
  if (typeof authHeader === 'string') {
    const trimmed = authHeader.trim()
    if (trimmed.startsWith('ODE ')) return trimmed.slice(4).trim()
    if (trimmed.startsWith('Bearer ')) return trimmed.slice(7).trim()
  }
  return null
}

export async function verifyOdeRequestToken(token: string, req: Request): Promise<VerifiedOdeUser> {
  if (token.startsWith('ode_v1_')) {
    let odePayload: OdeTokenPayload
    try {
      const json = Buffer.from(token.slice(7), 'base64url').toString('utf8')
      odePayload = JSON.parse(json) as OdeTokenPayload
    } catch {
      throw new OdeAuthError('Invalid or expired token', 401, 'UNAUTHORIZED')
    }

    const now = Math.floor(Date.now() / 1000)
    if (!odePayload?.root || typeof odePayload.root.exp !== 'number' || now > odePayload.root.exp) {
      throw new OdeAuthError('Invalid or expired token', 401, 'UNAUTHORIZED')
    }

    await verifyNativeOdeWithServer(token)

    if (odePayload.root.popPublicKey) {
      validatePoPHeaders(req, odePayload.root.popPublicKey)
    }

    const userInfo = odePayload.root.userInfo || {}
    return {
      id: String(odePayload.root.sub),
      name: String(userInfo.name || odePayload.root.sub || 'admin'),
      role: String(userInfo.role || 'tenant').toLowerCase(),
      permissions: Array.isArray(userInfo.permissions) ? userInfo.permissions : [],
    }
  }

  return verifyStandardJwt(token, req)
}
