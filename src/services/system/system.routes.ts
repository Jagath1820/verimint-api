import { Router } from 'express'
import { createAuthMiddleware } from '../../middleware/auth.middleware'
import type { VeriMintService } from '../verimint.service'
import { SystemService } from './system.class'
import { SystemController } from './system.controller'

export function createSystemRouter(core: VeriMintService): Router {
  const router = Router()
  const auth = createAuthMiddleware(core)
  const controller = new SystemController(new SystemService(core))

  router.get('/metadata', auth, controller.metadata)
  router.get('/system/summary', auth, controller.summary)

  return router
}
