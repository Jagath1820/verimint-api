import 'dotenv/config'

const parseCorsOrigins = (raw?: string): string[] | true => {
  if (!raw || !raw.trim()) return true
  const list = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
  return list.length > 0 ? list : true
}

const values = {
  port: Number(process.env.PORT || 4100),
  stage: process.env.STAGE || process.env.NODE_ENV || 'local',
  mongoUri: process.env.MONGODB_URI?.trim() || '',
  mongoDb: process.env.MONGODB_DB?.trim() || 'verimint',
  domain: process.env.VERIMINT_DOMAIN?.trim() || `localhost:${process.env.PORT || 4100}`,
  seedDemo: process.env.VERIMINT_SEED_DEMO === 'true',
  allowedCorsOrigins: parseCorsOrigins(process.env.ALLOWED_CORS_ORIGINS),
  jsonLimit: process.env.JSON_LIMIT || '1mb',
  bodyLimit: process.env.BODY_LIMIT || '1mb',
} as const

export type ConfigKey = keyof typeof values

export const config = {
  get<K extends ConfigKey>(key: K): (typeof values)[K] {
    return values[key]
  },
}
