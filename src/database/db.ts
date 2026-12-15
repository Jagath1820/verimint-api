import path from 'node:path'
import { config } from '../config/config'
import { LocalJsonRepository } from './localRepo'
import { MongoRepository } from './mongoRepo'
import type { VeriMintRepository } from './repository'

export async function connectDB(): Promise<VeriMintRepository> {
  const uri = config.get('mongoUri')
  const dbName = config.get('mongoDb')

  if (uri) {
    try {
      const mongoRepo = await MongoRepository.connect(uri, dbName)
      console.log(`[VeriMint] Connected to MongoDB (${dbName})`)
      return mongoRepo
    } catch (err) {
      console.warn(
        `[VeriMint] MongoDB unavailable (${err instanceof Error ? err.message : 'connection failed'}). Falling back to local persistent storage.`,
      )
    }
  } else {
    console.log('[VeriMint] MONGODB_URI not set — using local persistent storage (.verimint-data.json).')
  }

  const dataPath = path.resolve(process.cwd(), '.verimint-data.json')
  return new LocalJsonRepository(dataPath)
}

export type { VeriMintRepository } from './repository'
export { LocalJsonRepository } from './localRepo'
export { MongoRepository } from './mongoRepo'
