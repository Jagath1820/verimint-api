import { Router } from 'express'
import { createAuthMiddleware, requireRoles } from '../../middleware/auth.middleware'
import type { VeriMintService } from '../verimint.service'
import { CompatibilityService } from './compatibility.class'
import { CompatibilityController } from './compatibility.controller'

export function createCompatibilityRouter(core: VeriMintService): Router {
  const router = Router()
  const auth = createAuthMiddleware(core)
  const controller = new CompatibilityController(new CompatibilityService(core))

  router.get('/compatibility/rules', auth, controller.findAll)
  router.post(
    '/compatibility/rules',
    auth,
    requireRoles(['DEVELOPER', 'RELEASE_MANAGER', 'ADMIN'], 'release:validate'),
    controller.create,
  )
  router.delete(
    '/compatibility/rules/:id',
    auth,
    requireRoles(['RELEASE_MANAGER', 'ADMIN'], 'release:validate'),
    controller.remove,
  )
  router.post('/compatibility/simulate', auth, controller.simulate)
  router.post('/about/audit', auth, controller.auditAbout)

  return router
}
