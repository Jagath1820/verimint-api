import type { NextFunction, Request, Response } from 'express'
import { ApiKeysService } from './apiKeys.class'

function param(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

export class ApiKeysController {
  constructor(private readonly service: ApiKeysService) {}

  publicKey = (_req: Request, res: Response): void => {
    res.status(200).json(this.service.getPublicKeyMetadata())
  }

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

  revoke = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json(await this.service.revoke(param(req.params.id), req.actorContext!))
    } catch (err) {
      next(err)
    }
  }
}
