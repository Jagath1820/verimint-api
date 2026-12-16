import type {
  ApiKeyRecord,
  Application,
  AuditEntry,
  CompatibilityRule,
  Release,
  ReleasePassport,
} from '../types/models'

/**
 * Safe API projection serializers — ensures internal DB fields, hashes,
 * raw secrets/PEMs, idempotency keys, and excessive operational payloads
 * are never exposed to the UI.
 */

export function serializeApp(app: Application) {
  return {
    slug: app.slug,
    name: app.name,
    kind: app.kind,
    description: app.description,
    healthConfigured: Boolean(app.kind === 'API' && app.healthUrl),
    minSafeVersionCode: app.minSafeVersionCode,
    minSafeVersion: app.minSafeVersion,
    requiredApprovals: app.requiredApprovals,
    freezeWindows: app.freezeWindows.map((fw) => ({
      id: fw.id,
      name: fw.name,
      blockedTypes: fw.blockedTypes,
      allowEmergencyHotfix: fw.allowEmergencyHotfix,
      enabled: fw.enabled,
    })),
  }
}

export function serializePassportSummary(passport: ReleasePassport | null) {
  if (!passport) return null
  return {
    issuerDid: passport.issuerDid,
    keyId: passport.keyId,
    appSlug: passport.appSlug,
    version: passport.version,
    versionCode: passport.versionCode,
    buildNumber: passport.buildNumber,
    releaseType: passport.releaseType,
    stage: passport.stage,
    artifactFingerprint: `${passport.artifactSha256.slice(0, 12)}…`,
    issuedAt: passport.issuedAt,
    signed: Boolean(passport.signature),
  }
}

export function serializeRelease(release: Release) {
  return {
    id: release.id,
    appSlug: release.appSlug,
    version: release.version,
    versionCode: release.versionCode,
    releaseType: release.releaseType,
    status: release.status,
    currentStage: release.currentStage,
    parentVersion: release.parentVersion,
    incidentId: release.incidentId,
    isSecurityFloor: release.isSecurityFloor,
    changelog: release.changelog,
    missingHotfixIds: release.missingHotfixIds,
    approvals: release.approvals.map((a) => ({
      actor: a.actor,
      role: a.role,
      at: a.at,
    })),
    builds: release.builds.map((b) => ({
      id: b.id,
      buildNumber: b.buildNumber,
      stage: b.stage,
      artifactFingerprint: `${b.artifactSha256.slice(0, 12)}…`,
      gitCommit: b.gitCommit,
      status: b.status,
    })),
    promotedBuildNumber: release.promotedBuildNumber,
    hasPassport: Boolean(release.passport),
    passportSummary: serializePassportSummary(release.passport),
    yankReason: release.yankReason,
    publishedAt: release.publishedAt,
  }
}

export function serializeRule(rule: CompatibilityRule) {
  return {
    id: rule.id,
    sourceAppSlug: rule.sourceAppSlug,
    sourceMinVersion: rule.sourceMinVersion,
    sourceMaxVersion: rule.sourceMaxVersion,
    targetAppSlug: rule.targetAppSlug,
    targetMinVersion: rule.targetMinVersion,
    targetMaxVersion: rule.targetMaxVersion,
    description: rule.description,
  }
}

function summarizeAuditDetails(action: string, details: Record<string, unknown>): string {
  const parts: string[] = []
  if (typeof details.slug === 'string') parts.push(`app:${details.slug}`)
  if (typeof details.version === 'string') parts.push(`v${details.version}`)
  if (typeof details.releaseType === 'string') parts.push(details.releaseType)
  if (typeof details.fromStage === 'string' && typeof details.toStage === 'string') {
    parts.push(`${details.fromStage} → ${details.toStage}`)
  }
  if (typeof details.buildNumber === 'number') parts.push(`build #${details.buildNumber}`)
  if (typeof details.newStatus === 'string') parts.push(`status:${details.newStatus}`)
  if (typeof details.source === 'string' && typeof details.target === 'string') {
    parts.push(`${details.source} → ${details.target}`)
  }
  if (typeof details.name === 'string' && action.startsWith('API_KEY')) {
    parts.push(`key:${details.name}`)
  }
  if (typeof details.enabled === 'boolean') {
    parts.push(details.enabled ? 'enabled' : 'disabled')
  }
  return parts.length > 0 ? parts.join(' · ') : action.toLowerCase().replace(/_/g, ' ')
}

export function serializeAuditEntry(entry: AuditEntry) {
  return {
    sequence: entry.sequence,
    timestamp: entry.timestamp,
    actor: entry.actor,
    role: entry.role,
    action: entry.action,
    summary: summarizeAuditDetails(entry.action, entry.details),
    blockFingerprint: `${entry.hash.slice(0, 12)}…`,
  }
}

export function serializeApiKey(record: Omit<ApiKeyRecord, 'keyHash'>) {
  return {
    id: record.id,
    name: record.name,
    maskedPrefix: `${record.prefix.slice(0, 10)}••••`,
    scopes: record.scopes,
    role: record.role,
    expiresAt: record.expiresAt,
    revoked: record.revoked,
  }
}
