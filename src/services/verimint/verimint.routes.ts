import { Router, type NextFunction, type Request, type Response } from 'express'
import { createAuthMiddleware, requireRoles } from '../../middleware/auth.middleware'
import { VeriMintError, type VeriMintService } from '../verimint.service'
import type { Stage } from '../../types/models'
import {
  serializeApiKey,
  serializeApp,
  serializeAuditEntry,
  serializeRelease,
  serializeRule,
} from '../../utilities/serializers'

function asyncHandler(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next)
  }
}

function param(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

export function createVerimintRouter(service: VeriMintService): Router {
  const router = Router()
  const auth = createAuthMiddleware(service)

  // Public read-only endpoints for clients & CI
  router.get(
    '/apps/:slug/latest',
    asyncHandler(async (req, res) => {
      const result = await service.getLatestByStage(param(req.params.slug))
      res.json(result)
    }),
  )

  router.get(
    '/apps/:slug/check-update',
    asyncHandler(async (req, res) => {
      const current = String(req.query.current ?? '')
      const stage = (String(req.query.stage ?? 'PROD').toUpperCase() as Stage) || 'PROD'
      if (!current) {
        throw new VeriMintError('Query parameter "current" is required (e.g. ?current=1.0.0.0).', 400)
      }
      const result = await service.checkUpdate(param(req.params.slug), current, stage)
      res.json(result)
    }),
  )

  router.post(
    '/passports/verify',
    asyncHandler(async (req, res) => {
      const result = service.verifyPassport(req.body)
      res.json(result)
    }),
  )

  // Safe key metadata (no raw PEM exposed here; offline verifiers use /.well-known/did.json)
  router.get('/keys/public', (_req, res) => {
    const info = service.getPublicKeyInfo()
    res.json({
      issuerDid: info.issuerDid,
      keyId: info.keyId,
      algorithm: 'Ed25519',
      createdAt: info.createdAt,
    })
  })

  // Authenticated API v1 routes
  router.use(auth)

  // Current authenticated identity resolved by server
  router.get(
    '/auth/me',
    asyncHandler(async (req, res) => {
      const meta = await service.getSystemMetadata()
      const actor = req.actorContext?.actor ?? 'anonymous'
      const role = req.actorContext?.role ?? 'VIEWER'
      const roleDef = meta.roles.find((r) => r.role === role)
      res.json({
        actor,
        role,
        canWrite: Boolean(roleDef?.canWrite),
        permissions: roleDef?.permissions ?? [],
      })
    }),
  )

  // DB-backed metadata & RBAC catalog (no hardcoded UI constants needed)
  router.get(
    '/metadata',
    asyncHandler(async (_req, res) => {
      res.json(await service.getSystemMetadata())
    }),
  )

  router.get(
    '/roles',
    asyncHandler(async (_req, res) => {
      const meta = await service.getSystemMetadata()
      res.json({
        roles: meta.roles,
        permissions: meta.permissions,
        scopes: meta.scopes,
      })
    }),
  )

  // Overview / system info (no internal storageMode or DB internals)
  router.get(
    '/system/summary',
    asyncHandler(async (_req, res) => {
      const [apps, releases, rules, audit] = await Promise.all([
        service.listApps(),
        service.listReleases(),
        service.listCompatibilityRules(),
        service.getAuditLedger(),
      ])
      const missingHotfixAlerts = releases.filter(
        (r) => r.status !== 'PUBLISHED' && r.status !== 'YANKED' && r.missingHotfixIds.length > 0,
      )
      res.json({
        issuerDid: service.getPublicKeyInfo().issuerDid,
        counts: {
          apps: apps.length,
          releases: releases.length,
          publishedProd: releases.filter((r) => r.status === 'PUBLISHED').length,
          activeSnapshots: releases.filter(
            (r) => r.status !== 'PUBLISHED' && r.status !== 'YANKED',
          ).length,
          compatibilityRules: rules.length,
          missingHotfixAlerts: missingHotfixAlerts.length,
          auditEntries: audit.entries.length,
        },
        auditIntegrity: audit.integrity,
      })
    }),
  )

  // Applications
  router.get(
    '/apps',
    asyncHandler(async (_req, res) => {
      const apps = await service.listApps()
      res.json(apps.map(serializeApp))
    }),
  )

  router.post(
    '/apps',
    requireRoles(['RELEASE_MANAGER', 'ADMIN'], 'admin:*'),
    asyncHandler(async (req, res) => {
      const app = await service.createApp(req.body, req.actorContext!)
      res.status(201).json(serializeApp(app))
    }),
  )

  router.patch(
    '/apps/:slug/about-urls',
    requireRoles(['DEVELOPER', 'RELEASE_MANAGER', 'ADMIN'], 'about:audit'),
    asyncHandler(async (req, res) => {
      const app = await service.updateAppAboutUrls(param(req.params.slug), req.body, req.actorContext!)
      res.json(serializeApp(app))
    }),
  )

  router.post(
    '/apps/:slug/freeze-windows',
    requireRoles(['RELEASE_MANAGER', 'ADMIN'], 'admin:*'),
    asyncHandler(async (req, res) => {
      const app = await service.addFreezeWindow(param(req.params.slug), req.body, req.actorContext!)
      res.status(201).json(serializeApp(app))
    }),
  )

  router.patch(
    '/apps/:slug/freeze-windows/:freezeId',
    requireRoles(['RELEASE_MANAGER', 'ADMIN'], 'admin:*'),
    asyncHandler(async (req, res) => {
      const app = await service.toggleFreezeWindow(
        param(req.params.slug),
        param(req.params.freezeId),
        Boolean(req.body.enabled),
        req.actorContext!,
      )
      res.json(serializeApp(app))
    }),
  )

  // Releases & Intent-Based Pure-Numeric Minting
  router.get(
    '/releases',
    asyncHandler(async (req, res) => {
      const appSlug = req.query.app ? String(req.query.app) : undefined
      const releases = await service.listReleases(appSlug)
      res.json(releases.map(serializeRelease))
    }),
  )

  router.post(
    '/apps/:slug/releases/mint',
    requireRoles(['DEVELOPER', 'QA', 'RELEASE_MANAGER', 'ADMIN'], 'release:mint'),
    asyncHandler(async (req, res) => {
      const idempotencyKey = req.header('idempotency-key')?.trim() || undefined
      const release = await service.mintRelease(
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
      res.status(201).json(serializeRelease(release))
    }),
  )

  router.post(
    '/releases/:id/builds',
    requireRoles(['DEVELOPER', 'QA', 'RELEASE_MANAGER', 'ADMIN'], 'build:push'),
    asyncHandler(async (req, res) => {
      const result = await service.pushBuildSnapshot(param(req.params.id), req.body, req.actorContext!)
      res.status(201).json({
        release: serializeRelease(result.release),
        numericTag: result.numericTag,
      })
    }),
  )

  router.post(
    '/releases/:id/approve',
    requireRoles(['QA', 'RELEASE_MANAGER', 'ADMIN'], 'release:promote'),
    asyncHandler(async (req, res) => {
      const release = await service.approveRelease(
        param(req.params.id),
        req.body?.comment,
        req.actorContext!,
      )
      res.json(serializeRelease(release))
    }),
  )

  router.post(
    '/releases/:id/promote',
    requireRoles(['QA', 'RELEASE_MANAGER', 'ADMIN'], 'release:promote'),
    asyncHandler(async (req, res) => {
      const release = await service.promoteBuild(
        param(req.params.id),
        {
          buildNumber: Number(req.body.buildNumber),
          targetStage: req.body.targetStage,
          breakGlassReason: req.body.breakGlassReason,
        },
        req.actorContext!,
      )
      res.json(serializeRelease(release))
    }),
  )

  router.post(
    '/releases/:id/verify-passport',
    asyncHandler(async (req, res) => {
      const result = await service.verifyReleasePassportById(param(req.params.id))
      res.json(result)
    }),
  )

  router.post(
    '/releases/:id/merge-hotfix',
    requireRoles(['DEVELOPER', 'QA', 'RELEASE_MANAGER', 'ADMIN'], 'build:push'),
    asyncHandler(async (req, res) => {
      const release = await service.markHotfixMerged(
        param(req.params.id),
        String(req.body.hotfixReleaseId),
        req.actorContext!,
      )
      res.json(serializeRelease(release))
    }),
  )

  router.post(
    '/releases/:id/yank',
    requireRoles(['RELEASE_MANAGER', 'ADMIN'], 'release:promote'),
    asyncHandler(async (req, res) => {
      const release = await service.yankRelease(
        param(req.params.id),
        {
          reason: String(req.body.reason ?? ''),
          replacementVersion: req.body.replacementVersion,
        },
        req.actorContext!,
      )
      res.json(serializeRelease(release))
    }),
  )

  // Compatibility Matrix & Blast-Radius Simulator
  router.get(
    '/compatibility/rules',
    asyncHandler(async (_req, res) => {
      const rules = await service.listCompatibilityRules()
      res.json(rules.map(serializeRule))
    }),
  )

  router.post(
    '/compatibility/rules',
    requireRoles(['DEVELOPER', 'RELEASE_MANAGER', 'ADMIN'], 'release:validate'),
    asyncHandler(async (req, res) => {
      const rule = await service.createCompatibilityRule(req.body, req.actorContext!)
      res.status(201).json(serializeRule(rule))
    }),
  )

  router.delete(
    '/compatibility/rules/:id',
    requireRoles(['RELEASE_MANAGER', 'ADMIN'], 'release:validate'),
    asyncHandler(async (req, res) => {
      await service.deleteCompatibilityRule(param(req.params.id), req.actorContext!)
      res.status(204).send()
    }),
  )

  router.post(
    '/compatibility/validate',
    asyncHandler(async (req, res) => {
      const result = await service.validatePairCompatibility(
        req.body.sourceAppSlug,
        req.body.sourceVersion,
        req.body.targetAppSlug,
        req.body.targetVersion,
      )
      res.json(result)
    }),
  )

  router.post(
    '/compatibility/simulate',
    asyncHandler(async (req, res) => {
      const result = await service.simulateBlastRadius(
        req.body.appSlug,
        req.body.candidateVersion,
        (req.body.stage as Stage) || 'PROD',
      )
      res.json(result)
    }),
  )

  // /about Drift & Ghost-Deploy Radar
  router.post(
    '/about/audit',
    asyncHandler(async (req, res) => {
      const result = await service.auditAboutPayload(req.body)
      res.json(result)
    }),
  )

  router.post(
    '/about/scan',
    asyncHandler(async (req, res) => {
      const stage = (req.body?.stage as Stage) || 'PROD'
      const results = await service.scanLiveAboutEndpoints(stage)
      res.json(results)
    }),
  )

  // Audit Ledger & Scoped API Keys
  router.get(
    '/audit',
    asyncHandler(async (_req, res) => {
      const ledger = await service.getAuditLedger()
      res.json({
        integrity: ledger.integrity,
        entries: ledger.entries.map(serializeAuditEntry),
      })
    }),
  )

  router.get(
    '/api-keys',
    requireRoles(['RELEASE_MANAGER', 'ADMIN']),
    asyncHandler(async (_req, res) => {
      const keys = await service.listApiKeys()
      res.json(keys.map(serializeApiKey))
    }),
  )

  router.post(
    '/api-keys',
    requireRoles(['ADMIN'], 'admin:*'),
    asyncHandler(async (req, res) => {
      const created = await service.createApiKey(req.body, req.actorContext!)
      res.status(201).json({
        record: serializeApiKey(created.record),
        rawKey: created.rawKey,
      })
    }),
  )

  router.post(
    '/api-keys/:id/revoke',
    requireRoles(['ADMIN'], 'admin:*'),
    asyncHandler(async (req, res) => {
      await service.revokeApiKey(param(req.params.id), req.actorContext!)
      res.json({ revoked: true })
    }),
  )

  return router
}
