import { Router } from 'express'
import { createAuthMiddleware } from '../../middleware/auth.middleware'
import type { VeriMintService } from '../verimint.service'
import { SystemService } from './system.class'
import { SystemController } from './system.controller'

export function createSystemRouter(core: VeriMintService): Router {
  const router = Router()
  const auth = createAuthMiddleware(core)
  const controller = new SystemController(new SystemService(core))

  router.use(auth)
  router.get('/metadata', controller.metadata)
  router.get('/system/summary', controller.summary)

  return router
}
