import { Router } from 'express'
import { createAuthMiddleware, requireRoles } from '../../middleware/auth.middleware'
import type { VeriMintService } from '../verimint.service'
import { AppsService } from './apps.class'
import { AppsController } from './apps.controller'

export function createAppsRouter(core: VeriMintService): Router {
  const router = Router()
  const auth = createAuthMiddleware(core)
  const controller = new AppsController(new AppsService(core))

  // Public read-only endpoints for clients & CI
  router.get('/apps/:slug/latest', controller.latest)
  router.get('/apps/:slug/check-update', controller.checkUpdate)

  // Authenticated endpoints
  router.get('/apps', auth, controller.findAll)
  router.post('/apps', auth, requireRoles(['RELEASE_MANAGER', 'ADMIN'], 'admin:*'), controller.create)
  router.patch(
    '/apps/:slug/about-urls',
    auth,
    requireRoles(['DEVELOPER', 'RELEASE_MANAGER', 'ADMIN'], 'about:audit'),
    controller.updateAboutUrls,
  )
  router.post(
    '/apps/:slug/freeze-windows',
    auth,
    requireRoles(['RELEASE_MANAGER', 'ADMIN'], 'admin:*'),
    controller.addFreezeWindow,
  )
  router.patch(
    '/apps/:slug/freeze-windows/:freezeId',
    auth,
    requireRoles(['RELEASE_MANAGER', 'ADMIN'], 'admin:*'),
    controller.toggleFreezeWindow,
  )

  return router
}
