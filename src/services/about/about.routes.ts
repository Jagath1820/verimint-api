import { Router } from 'express'
import type { VeriMintService } from '../verimint.service'
import { AboutService } from './about.class'
import { AboutController } from './about.controller'

export function createAboutRouter(core: VeriMintService): Router {
  const router = Router()
  const controller = new AboutController(new AboutService(core))

  router.get('/.well-known/did.json', controller.didDocument)
  router.get('/about', controller.about)

  return router
}
