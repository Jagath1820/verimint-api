import { Router } from 'express'
import { createAuthMiddleware, requireRoles } from '../../middleware/auth.middleware'
import type { VeriMintService } from '../verimint.service'
import { ReleasesService } from './releases.class'
import { ReleasesController } from './releases.controller'

export function createReleasesRouter(core: VeriMintService): Router {
  const router = Router()
  const auth = createAuthMiddleware(core)
  const controller = new ReleasesController(new ReleasesService(core))

  // Public passport verifier
  router.post('/passports/verify', controller.verifyPassport)

  // Authenticated release lifecycle endpoints
  router.get('/releases', auth, controller.findAll)
  router.post(
    '/apps/:slug/releases/mint',
    auth,
    requireRoles(['DEVELOPER', 'QA', 'RELEASE_MANAGER', 'ADMIN'], 'release:mint'),
    controller.mint,
  )
  router.post(
    '/releases/:id/builds',
    auth,
    requireRoles(['DEVELOPER', 'QA', 'RELEASE_MANAGER', 'ADMIN'], 'build:push'),
    controller.pushBuild,
  )
  router.post(
    '/releases/:id/approve',
    auth,
    requireRoles(['QA', 'RELEASE_MANAGER', 'ADMIN'], 'release:promote'),
    controller.approve,
  )
  router.post(
    '/releases/:id/promote',
    auth,
    requireRoles(['QA', 'RELEASE_MANAGER', 'ADMIN'], 'release:promote'),
    controller.promote,
  )
  router.post('/releases/:id/verify-passport', auth, controller.verifyReleasePassport)
  router.post(
    '/releases/:id/merge-hotfix',
    auth,
    requireRoles(['DEVELOPER', 'QA', 'RELEASE_MANAGER', 'ADMIN'], 'build:push'),
    controller.mergeHotfix,
  )
  router.post(
    '/releases/:id/yank',
    auth,
    requireRoles(['RELEASE_MANAGER', 'ADMIN'], 'release:promote'),
    controller.yank,
  )

  return router
}
