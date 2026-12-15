import type { ActorContext } from '../../types/models'
import type { VeriMintService } from '../verimint.service'
import type { IAuthMeResponse, ISystemMetadataResponse, ISystemSummaryResponse } from './system.schema'

export class SystemService {
  constructor(private readonly core: VeriMintService) {}

  async getMe(ctx?: ActorContext): Promise<IAuthMeResponse> {
    const meta = await this.core.getSystemMetadata()
    const actor = ctx?.actor ?? 'anonymous'
    const role = ctx?.role ?? 'VIEWER'
    const roleDef = meta.roles.find((r) => r.role === role)
    return {
      actor,
      role,
      canWrite: Boolean(roleDef?.canWrite),
      permissions: roleDef?.permissions ?? [],
    }
  }

  async getMetadata(): Promise<ISystemMetadataResponse> {
    return this.core.getSystemMetadata()
  }

  async getRoles() {
    const meta = await this.core.getSystemMetadata()
    return {
      roles: meta.roles,
      permissions: meta.permissions,
      scopes: meta.scopes,
    }
  }

  async getSummary(): Promise<ISystemSummaryResponse> {
    const [apps, releases, rules, audit] = await Promise.all([
      this.core.listApps(),
      this.core.listReleases(),
      this.core.listCompatibilityRules(),
      this.core.getAuditLedger(),
    ])
    const missingHotfixAlerts = releases.filter(
      (r) => r.status !== 'PUBLISHED' && r.status !== 'YANKED' && r.missingHotfixIds.length > 0,
    )
    return {
      issuerDid: this.core.getPublicKeyInfo().issuerDid,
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
    }
  }
}
