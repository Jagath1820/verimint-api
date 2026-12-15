import type { Request, Response } from 'express'
import { HealthService } from './health.class'

export class HealthController {
  constructor(private readonly service: HealthService) {}

  find = (_req: Request, res: Response): void => {
    res.status(200).json(this.service.check())
  }
}
