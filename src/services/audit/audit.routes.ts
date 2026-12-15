import { Router } from 'express'
import { createAuthMiddleware } from '../../middleware/auth.middleware'
import type { VeriMintService } from '../verimint.service'
import { AuditService } from './audit.class'
import { AuditController } from './audit.controller'

export function createAuditRouter(core: VeriMintService): Router {
  const router = Router()
  const auth = createAuthMiddleware(core)
  const controller = new AuditController(new AuditService(core))

  router.get('/audit', auth, controller.findAll)

  return router
}
