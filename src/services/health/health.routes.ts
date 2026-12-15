import { Router } from 'express'
import { HealthService } from './health.class'
import { HealthController } from './health.controller'

export function createHealthRouter(): Router {
  const router = Router()
  const controller = new HealthController(new HealthService())

  router.get('/health', controller.find)

  return router
}
