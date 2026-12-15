import type { NextFunction, Request, Response } from 'express'
import type { Stage } from '../../types/models'
import { VeriMintError } from '../verimint.service'
import { AppsService } from './apps.class'

function param(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

export class AppsController {
  constructor(private readonly service: AppsService) {}

  findAll = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json(await this.service.findAll())
    } catch (err) {
      next(err)
    }
  }

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const app = await this.service.create(req.body, req.actorContext!)
      res.status(201).json(app)
    } catch (err) {
      next(err)
    }
  }

  latest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json(await this.service.getLatestByStage(param(req.params.slug)))
    } catch (err) {
      next(err)
    }
  }

  checkUpdate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const current = String(req.query.current ?? '')
      const stage = (String(req.query.stage ?? 'PROD').toUpperCase() as Stage) || 'PROD'
      if (!current) {
        throw new VeriMintError('Query parameter "current" is required (e.g. ?current=1.0.0.0).', 400)
      }
      res.status(200).json(await this.service.checkUpdate(param(req.params.slug), current, stage))
    } catch (err) {
      next(err)
    }
  }

  updateAboutUrls = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const app = await this.service.updateAboutUrls(param(req.params.slug), req.body, req.actorContext!)
      res.status(200).json(app)
    } catch (err) {
      next(err)
    }
  }

  addFreezeWindow = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const app = await this.service.addFreezeWindow(param(req.params.slug), req.body, req.actorContext!)
      res.status(201).json(app)
    } catch (err) {
      next(err)
    }
  }

  toggleFreezeWindow = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const app = await this.service.toggleFreezeWindow(
        param(req.params.slug),
        param(req.params.freezeId),
        Boolean(req.body.enabled),
        req.actorContext!,
      )
      res.status(200).json(app)
    } catch (err) {
      next(err)
    }
  }
}
