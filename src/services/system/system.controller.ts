import type { NextFunction, Request, Response } from 'express'
import { SystemService } from './system.class'

export class SystemController {
  constructor(private readonly service: SystemService) {}

  metadata = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json(await this.service.getMetadata())
    } catch (err) {
      next(err)
    }
  }

  summary = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json(await this.service.getSummary())
    } catch (err) {
      next(err)
    }
  }
}
