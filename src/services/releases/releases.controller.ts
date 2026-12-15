import type { NextFunction, Request, Response } from 'express'
import { ReleasesService } from './releases.class'

function param(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

export class ReleasesController {
  constructor(private readonly service: ReleasesService) {}

  findAll = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const appSlug = req.query.app ? String(req.query.app) : undefined
      res.status(200).json(await this.service.findAll(appSlug))
    } catch (err) {
      next(err)
    }
  }

  mint = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const idempotencyKey = req.header('idempotency-key')?.trim() || undefined
      const release = await this.service.mint(
        {
          appSlug: param(req.params.slug),
          releaseType: req.body.releaseType,
          baseVersion: req.body.baseVersion ?? null,
          changelog: req.body.changelog,
          incidentId: req.body.incidentId,
          isSecurityFloor: req.body.isSecurityFloor,
          initialBuild: req.body.initialBuild,
          idempotencyKey,
        },
        req.actorContext!,
      )
      res.status(201).json(release)
    } catch (err) {
      next(err)
    }
  }

  pushBuild = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.service.pushBuild(param(req.params.id), req.body, req.actorContext!)
      res.status(201).json(result)
    } catch (err) {
      next(err)
    }
  }

  approve = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const release = await this.service.approve(
        param(req.params.id),
        req.body?.comment,
        req.actorContext!,
      )
      res.status(200).json(release)
    } catch (err) {
      next(err)
    }
  }

  promote = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const release = await this.service.promote(
        param(req.params.id),
        {
          buildNumber: Number(req.body.buildNumber),
          targetStage: req.body.targetStage,
          breakGlassReason: req.body.breakGlassReason,
        },
        req.actorContext!,
      )
      res.status(200).json(release)
    } catch (err) {
      next(err)
    }
  }

  verifyReleasePassport = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json(await this.service.verifyPassportByReleaseId(param(req.params.id)))
    } catch (err) {
      next(err)
    }
  }

  verifyPassport = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json(this.service.verifyPassport(req.body))
    } catch (err) {
      next(err)
    }
  }

  mergeHotfix = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const release = await this.service.mergeHotfix(
        param(req.params.id),
        String(req.body.hotfixReleaseId),
        req.actorContext!,
      )
      res.status(200).json(release)
    } catch (err) {
      next(err)
    }
  }

  yank = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const release = await this.service.yank(
        param(req.params.id),
        {
          reason: String(req.body.reason ?? ''),
          replacementVersion: req.body.replacementVersion,
        },
        req.actorContext!,
      )
      res.status(200).json(release)
    } catch (err) {
      next(err)
    }
  }
}
