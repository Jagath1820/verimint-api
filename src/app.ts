import express, { type Express } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { config } from './config/config'
import { securityMiddleware } from './middleware/security.middleware'
import { responseHandlerMiddleware } from './middleware/responseHandler.middleware'
import { registerServices } from './hooks/registerServices'
import { notFound } from './notFound'
import { errorHandler } from './errorHandler'
import type { VeriMintService } from './services/verimint.service'

export function createApp(service: VeriMintService): Express {
  const app = express()

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          formAction: ["'none'"],
          baseUri: ["'none'"],
        },
      },
    })
  )

  const corsOptions: cors.CorsOptions = {
    origin: config.get('allowedCorsOrigins'),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept',
      'x-api-key',
      'x-client-id',
      'x-client-secret',
      'x-actor',
      'x-role',
      'idempotency-key',
      'X-Session-ID',
      'X-Correlation-ID',
      'X-ODE-Timestamp',
      'X-ODE-Nonce',
      'X-ODE-Signature',
    ],
    exposedHeaders: [
      'Content-Type',
      'X-Correlation-ID',
      'X-Response-Status',
      'X-Response-Code',
      'X-Response-Message',
    ],
  }
  app.use(cors(corsOptions))
  app.options('*', cors(corsOptions))

  app.use(express.json({ limit: config.get('jsonLimit') }))
  app.use(express.urlencoded({ extended: true, limit: config.get('bodyLimit') }))
  app.use(securityMiddleware)
  app.use(responseHandlerMiddleware)

  // Root endpoint for container health probes and readiness checks
  app.get('/', (_req, res) => {
    res.status(200).json({ ok: true, service: 'verimint-api' })
  })

  // Register all service routes
  registerServices(app, service)

  // 404 and global error handlers
  app.use(notFound)
  app.use(errorHandler)

  return app
}
