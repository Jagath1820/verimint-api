import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { config } from '../config/config'
import { LocalJsonRepository } from './localRepo'
import { MongoRepository } from './mongoRepo'
import type { VeriMintRepository } from './repository'

function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE)
}

function resolveLocalDataPath(): string {
  const cwd = process.cwd()
  try {
    fs.accessSync(cwd, fs.constants.W_OK)
    return path.resolve(cwd, '.verimint-data.json')
  } catch {
    return path.join(os.tmpdir(), '.verimint-data.json')
  }
}

export async function connectDB(): Promise<VeriMintRepository> {
  const uri = config.get('mongoUri')
  const isProd = isProductionRuntime()

  if (isProd && !uri) {
    throw new Error('MONGODB_URI is required in production / Cloud Run environments')
  }

  if (uri) {
    try {
      const mongoRepo = await MongoRepository.connect(uri)
      console.log('[DB] VeriMint MongoDB connected')
      return mongoRepo
    } catch (error) {
      if (isProd) {
        console.error('[DB] VeriMint MongoDB connection failed in production:', error)
        throw error
      }
      console.warn(
        `[VeriMint] MongoDB unavailable (${error instanceof Error ? error.message : 'connection failed'}). Falling back to local persistent storage.`,
      )
    }
  } else {
    console.log('[VeriMint] MONGODB_URI not set — using local persistent storage (.verimint-data.json).')
  }

  const dataPath = resolveLocalDataPath()
  return new LocalJsonRepository(dataPath)
}

export type { VeriMintRepository } from './repository'
export { LocalJsonRepository } from './localRepo'
export { MongoRepository } from './mongoRepo'
