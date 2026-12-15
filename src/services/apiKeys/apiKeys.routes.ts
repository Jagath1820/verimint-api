import { Router } from 'express'
import { createAuthMiddleware, requireRoles } from '../../middleware/auth.middleware'
import type { VeriMintService } from '../verimint.service'
import { ApiKeysService } from './apiKeys.class'
import { ApiKeysController } from './apiKeys.controller'

export function createApiKeysRouter(core: VeriMintService): Router {
  const router = Router()
  const auth = createAuthMiddleware(core)
  const controller = new ApiKeysController(new ApiKeysService(core))

  // Public signing key metadata
  router.get('/keys/public', controller.publicKey)

  // Authenticated CI/CD API key management
  router.get('/api-keys', auth, requireRoles(['RELEASE_MANAGER', 'ADMIN']), controller.findAll)
  router.post('/api-keys', auth, requireRoles(['ADMIN'], 'admin:*'), controller.create)
  router.post('/api-keys/:id/revoke', auth, requireRoles(['ADMIN'], 'admin:*'), controller.revoke)

  return router
}
