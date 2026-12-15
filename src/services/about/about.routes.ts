import { Router } from 'express'
import { config } from '../../config/config'
import type { VeriMintService } from '../verimint.service'

export function createAboutRouter(service: VeriMintService): Router {
  const router = Router()

  router.get('/.well-known/did.json', (_req, res) => {
    res.json(service.getDidDocument())
  })

  router.get('/about', (_req, res) => {
    res.json({
      service: 'verimint-api',
      name: 'VeriMint',
      version: '1.0.0.0',
      versionCode: 1_000_000_000,
      stage: config.get('stage') === 'production' ? 'PROD' : 'DEV',
      issuerDid: service.getPublicKeyInfo().issuerDid,
      keyId: service.getPublicKeyInfo().keyId,
    })
  })

  router.get('/health', (_req, res) => {
    res.status(200).json({
      ok: true,
      service: 'verimint-api',
    })
  })

  return router
}
