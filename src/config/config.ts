import 'dotenv/config'

const LOCAL_DEV_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
]

const parseCorsOrigins = (raw?: string, stage?: string): string[] | true => {
  if (!raw || !raw.trim()) return true
  const list = raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean)
  if (list.length === 0) return true
  if (!stage || stage === 'local' || stage === 'development') {
    return Array.from(new Set([...list, ...LOCAL_DEV_ORIGINS]))
  }
  return list
}

const stage = process.env.STAGE || process.env.NODE_ENV || 'local'

const values = {
  port: Number(process.env.PORT || 4100),
  stage,
  mongoUri: process.env.MONGODB_URI?.trim() || '',
  mongoDb: process.env.MONGODB_DB?.trim() || 'verimint',
  domain: process.env.VERIMINT_DOMAIN?.trim() || `localhost:${process.env.PORT || 4100}`,
  seedDemo: process.env.VERIMINT_SEED_DEMO === 'true',
  allowedCorsOrigins: parseCorsOrigins(process.env.ALLOWED_CORS_ORIGINS, stage),
  jsonLimit: process.env.JSON_LIMIT || '1mb',
  bodyLimit: process.env.BODY_LIMIT || '1mb',
} as const

export type ConfigKey = keyof typeof values

export const config = {
  get<K extends ConfigKey>(key: K): (typeof values)[K] {
    return values[key]
  },
}
