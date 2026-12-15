import type { NextFunction, Request, Response } from 'express'
import { AuditService } from './audit.class'

export class AuditController {
  constructor(private readonly service: AuditService) {}

  findAll = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json(await this.service.findAll())
    } catch (err) {
      next(err)
    }
  }
}
