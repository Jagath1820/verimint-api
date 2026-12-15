import type { NextFunction, Request, Response } from 'express'
import type { Stage } from '../../types/models'
import { CompatibilityService } from './compatibility.class'

function param(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

export class CompatibilityController {
  constructor(private readonly service: CompatibilityService) {}

  findAll = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json(await this.service.findAll())
    } catch (err) {
      next(err)
    }
  }

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(201).json(await this.service.create(req.body, req.actorContext!))
    } catch (err) {
      next(err)
    }
  }

  remove = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await this.service.remove(param(req.params.id), req.actorContext!)
      res.status(204).send()
    } catch (err) {
      next(err)
    }
  }

  validate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json(await this.service.validatePair(req.body))
    } catch (err) {
      next(err)
    }
  }

  simulate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json(await this.service.simulate(req.body))
    } catch (err) {
      next(err)
    }
  }

  auditAbout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json(await this.service.auditAbout(req.body))
    } catch (err) {
      next(err)
    }
  }

  scanAbout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const stage = (req.body?.stage as Stage) || 'PROD'
      res.status(200).json(await this.service.scanAbout(stage))
    } catch (err) {
      next(err)
    }
  }
}
