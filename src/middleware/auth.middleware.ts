import type { NextFunction, Request, Response } from 'express'
import { hashApiKey } from '../utilities/security'
import {
  extractAuthToken,
  matchesConfiguredClientCredentials,
  OdeAuthError,
  verifyOdeRequestToken,
} from '../utilities/odeAuth'
import type { VeriMintService } from '../services/verimint.service'
import type { ApiKeyScope, UserRole } from '../types/models'

const VALID_ROLES: UserRole[] = ['VIEWER', 'DEVELOPER', 'QA', 'RELEASE_MANAGER', 'ADMIN']

export function createAuthMiddleware(service: VeriMintService) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (req.actorContext) {
      next()
      return
    }

    // 1. Scoped CI/CD API Key authentication
    const apiKeyHeader = req.header('x-api-key')
    if (apiKeyHeader) {
      const record = await service.authenticateApiKey(hashApiKey(apiKeyHeader))
      if (!record) {
        res.status(401).json({
          message: 'Invalid, expired, or revoked API key',
          code: 'UNAUTHORIZED',
        })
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

    // 2. Service-to-service ODE Client Credentials authentication (x-client-id + x-client-secret)
    const clientIdHeader = req.header('x-client-id')
    const clientSecretHeader = req.header('x-client-secret')
    if (clientIdHeader || clientSecretHeader) {
      if (!matchesConfiguredClientCredentials(clientIdHeader, clientSecretHeader)) {
        res.status(401).json({
          message: 'Invalid client credentials',
          code: 'UNAUTHORIZED',
        })
        return
      }
      req.actorContext = {
        actor: `client:${clientIdHeader?.trim()}`,
        role: 'ADMIN',
      }
      next()
      return
    }

    // 3. ODE Access Token (+ PoP) authentication (matches dwellentix-api)
    const token = extractAuthToken(req)
    if (!token) {
      res.status(401).json({
        message: 'Authentication token is missing',
        code: 'UNAUTHORIZED',
      })
      return
    }

    try {
      const verifiedUser = await verifyOdeRequestToken(token, req)
      if (verifiedUser.role !== 'admin') {
        res.status(403).json({
          message: 'Access denied. Admin role required.',
          code: 'FORBIDDEN',
        })
        return
      }

      // Verified ODE admin may optionally preview VeriMint RBAC roles via x-role
      const requestedRole = (req.header('x-role')?.trim().toUpperCase() || 'ADMIN') as UserRole
      const role: UserRole = VALID_ROLES.includes(requestedRole) ? requestedRole : 'ADMIN'

      req.actorContext = {
        actor: verifiedUser.name || verifiedUser.id,
        role,
      }
      next()
    } catch (err) {
      if (err instanceof OdeAuthError) {
        res.status(err.statusCode).json({
          message: err.message,
          code: err.code,
        })
        return
      }
      res.status(401).json({
        message: 'Invalid or expired token',
        code: 'UNAUTHORIZED',
      })
    }
  }
}

export function requireRoles(allowed: UserRole[], requiredScope?: ApiKeyScope) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const role = req.actorContext?.role ?? 'VIEWER'
    if (!allowed.includes(role)) {
      res.status(403).json({
        message: `Role "${role}" is not permitted for this action. Required: ${allowed.join(', ')}.`,
        code: 'FORBIDDEN',
      })
      return
    }
    if (requiredScope && req.apiKeyScopes) {
      const hasScope =
        req.apiKeyScopes.includes('admin:*') || req.apiKeyScopes.includes(requiredScope)
      if (!hasScope) {
        res.status(403).json({
          message: `API key is missing required scope "${requiredScope}".`,
          code: 'INSUFFICIENT_SCOPE',
        })
        return
      }
    }
    next()
  }
}
