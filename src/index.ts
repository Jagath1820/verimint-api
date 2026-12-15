import { createServer } from 'node:http'
import { createApp } from './app'
import { config } from './config/config'
import { connectDB } from './database/db'
import { seedDemoIfEmpty } from './database/seed/seedData'
import { VeriMintService } from './services/verimint.service'

const PORT = config.get('port')
const isLocal = config.get('stage') === 'local'
const HOST = process.env.HOST || (isLocal ? '127.0.0.1' : '0.0.0.0')

const start = async (): Promise<void> => {
  const repo = await connectDB()
  const service = new VeriMintService(repo, config.get('domain'))
  await service.init()

  if (config.get('seedDemo')) {
    await seedDemoIfEmpty(service)
  }

  const app = createApp(service)
  const server = createServer(app)

  server.listen(PORT, HOST, () => {
    console.log(`[VeriMint] API listening on http://${HOST}:${PORT} [Stage: ${config.get('stage')}]`)
    console.log(`[VeriMint] DID Document: http://${HOST}:${PORT}/.well-known/did.json`)
    console.log(`[VeriMint] Self /about:  http://${HOST}:${PORT}/about`)
  })

  server.on('error', (err: NodeJS.ErrnoException) => {
    console.error(`[VeriMint] Failed to listen on port ${PORT}:`, err)
    process.exit(1)
  })

  const handleShutdown = async (signal: string): Promise<void> => {
    console.log(`[VeriMint] Shutdown signal received: ${signal}`)
    server.close(async () => {
      await repo.close()
      process.exit(0)
    })
  }

  process.on('SIGTERM', () => {
    void handleShutdown('SIGTERM')
  })
  process.on('SIGINT', () => {
    void handleShutdown('SIGINT')
  })
}

start().catch((err) => {
  console.error('[VeriMint] Fatal startup error:', err)
  process.exit(1)
})
