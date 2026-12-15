import type { Express } from 'express'
import { createAboutRouter } from '../services/about/about.routes'
import { createHealthRouter } from '../services/health/health.routes'
import { createSystemRouter } from '../services/system/system.routes'
import { createAppsRouter } from '../services/apps/apps.routes'
import { createReleasesRouter } from '../services/releases/releases.routes'
import { createCompatibilityRouter } from '../services/compatibility/compatibility.routes'
import { createAuditRouter } from '../services/audit/audit.routes'
import { createApiKeysRouter } from '../services/apiKeys/apiKeys.routes'
import type { VeriMintService } from '../services/verimint.service'

export function registerServices(app: Express, service: VeriMintService): void {
  // Root probe & identity endpoints
  app.use('/', createAboutRouter(service))
  app.use('/', createHealthRouter())

  // Domain API v1 services
  app.use('/api/v1', createAppsRouter(service))
  app.use('/api/v1', createReleasesRouter(service))
  app.use('/api/v1', createApiKeysRouter(service))
  app.use('/api/v1', createSystemRouter(service))
  app.use('/api/v1', createCompatibilityRouter(service))
  app.use('/api/v1', createAuditRouter(service))
}
