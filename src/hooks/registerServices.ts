import type { Express } from 'express'
import { createAboutRouter } from '../services/about/about.routes'
import { createVerimintRouter } from '../services/verimint/verimint.routes'
import type { VeriMintService } from '../services/verimint.service'

export function registerServices(app: Express, service: VeriMintService): void {
  app.use('/', createAboutRouter(service))
  app.use('/api/v1', createVerimintRouter(service))
}
