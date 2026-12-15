import { Router } from 'express'
import { createAuthMiddleware, requireRoles } from '../../middleware/auth.middleware'
import type { VeriMintService } from '../verimint.service'
import { CompatibilityService } from './compatibility.class'
import { CompatibilityController } from './compatibility.controller'

export function createCompatibilityRouter(core: VeriMintService): Router {
  const router = Router()
  const auth = createAuthMiddleware(core)
  const controller = new CompatibilityController(new CompatibilityService(core))

  router.use(auth)
  router.get('/compatibility/rules', controller.findAll)
  router.post(
    '/compatibility/rules',
    requireRoles(['DEVELOPER', 'RELEASE_MANAGER', 'ADMIN'], 'release:validate'),
    controller.create,
  )
  router.delete(
    '/compatibility/rules/:id',
    requireRoles(['RELEASE_MANAGER', 'ADMIN'], 'release:validate'),
    controller.remove,
  )
  router.post('/compatibility/validate', controller.validate)
  router.post('/compatibility/simulate', controller.simulate)
  router.post('/about/audit', controller.auditAbout)
  router.post('/about/scan', controller.scanAbout)

  return router
}
