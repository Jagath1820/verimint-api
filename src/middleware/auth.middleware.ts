import type { NextFunction, Request, Response } from 'express'
import { hashApiKey } from '../utilities/security'
import type { VeriMintService } from '../services/verimint.service'
import type { ApiKeyScope, UserRole } from '../types/models'

const VALID_ROLES: UserRole[] = ['VIEWER', 'DEVELOPER', 'QA', 'RELEASE_MANAGER', 'ADMIN']

export function createAuthMiddleware(service: VeriMintService) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const apiKeyHeader = req.header('x-api-key')
    if (apiKeyHeader) {
      const record = await service.authenticateApiKey(hashApiKey(apiKeyHeader))
      if (!record) {
        res.status(401).json({ error: 'Invalid, expired, or revoked API key.', code: 'UNAUTHORIZED' })
        return
      }
      req.actorContext = {
        actor: `apikey:${record.name}`,
        role: record.role,
      }
      req.apiKeyScopes = record.scopes
      next()
      return
    }

    // Dashboard / local dev actor headers (replace with SSO/OIDC JWT in enterprise prod)
    const actor = req.header('x-actor')?.trim() || 'release-admin'
    const rawRole = (req.header('x-role')?.trim().toUpperCase() || 'ADMIN') as UserRole
    const role: UserRole = VALID_ROLES.includes(rawRole) ? rawRole : 'VIEWER'

    req.actorContext = { actor, role }
    next()
  }
}

export function requireRoles(allowed: UserRole[], requiredScope?: ApiKeyScope) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const role = req.actorContext?.role ?? 'VIEWER'
    if (!allowed.includes(role)) {
      res.status(403).json({
        error: `Role "${role}" is not permitted for this action. Required: ${allowed.join(', ')}.`,
        code: 'FORBIDDEN',
      })
      return
    }
    if (requiredScope && req.apiKeyScopes) {
      const hasScope =
        req.apiKeyScopes.includes('admin:*') || req.apiKeyScopes.includes(requiredScope)
      if (!hasScope) {
        res.status(403).json({
          error: `API key is missing required scope "${requiredScope}".`,
          code: 'INSUFFICIENT_SCOPE',
        })
        return
      }
    }
    next()
  }
}
