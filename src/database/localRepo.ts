import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import type { SystemMetadata } from '../constants/roles'
import type {
  ApiKeyRecord,
  Application,
  AuditEntry,
  CompatibilityRule,
  Release,
  SigningKeyMaterial,
} from '../types/models'
import type { VeriMintRepository } from './repository'

interface LocalSnapshot {
  systemMetadata: SystemMetadata | null
  signingKeys: SigningKeyMaterial | null
  apps: Application[]
  releases: Release[]
  rules: CompatibilityRule[]
  auditLogs: AuditEntry[]
  apiKeys: ApiKeyRecord[]
}

export class LocalJsonRepository implements VeriMintRepository {
  readonly mode = 'local' as const
  private state: LocalSnapshot = {
    systemMetadata: null,
    signingKeys: null,
    apps: [],
    releases: [],
    rules: [],
    auditLogs: [],
    apiKeys: [],
  }

  constructor(private readonly filePath: string | null = null) {
    if (this.filePath && existsSync(this.filePath)) {
      try {
        const raw = readFileSync(this.filePath, 'utf8')
        const parsed = JSON.parse(raw) as Partial<LocalSnapshot>
        this.state = {
          systemMetadata: parsed.systemMetadata ?? null,
          signingKeys: parsed.signingKeys ?? null,
          apps: parsed.apps ?? [],
          releases: parsed.releases ?? [],
          rules: parsed.rules ?? [],
          auditLogs: parsed.auditLogs ?? [],
          apiKeys: parsed.apiKeys ?? [],
        }
      } catch {
        // Start clean if file is unreadable
      }
    }
  }

  private persist(): void {
    if (!this.filePath) return
    writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf8')
  }

  async getSystemMetadata(): Promise<SystemMetadata | null> {
    return this.state.systemMetadata ? structuredClone(this.state.systemMetadata) : null
  }

  async saveSystemMetadata(meta: SystemMetadata): Promise<void> {
    this.state.systemMetadata = structuredClone(meta)
    this.persist()
  }

  async getSigningKeys(): Promise<SigningKeyMaterial | null> {
    return this.state.signingKeys ? structuredClone(this.state.signingKeys) : null
  }

  async saveSigningKeys(keys: SigningKeyMaterial): Promise<void> {
    this.state.signingKeys = structuredClone(keys)
    this.persist()
  }

  async listApps(): Promise<Application[]> {
    return structuredClone(this.state.apps)
  }

  async getAppById(id: string): Promise<Application | null> {
    const found = this.state.apps.find((a) => a.id === id)
    return found ? structuredClone(found) : null
  }

  async getAppBySlug(slug: string): Promise<Application | null> {
    const found = this.state.apps.find((a) => a.slug === slug)
    return found ? structuredClone(found) : null
  }

  async saveApp(app: Application): Promise<void> {
    const idx = this.state.apps.findIndex((a) => a.id === app.id)
    if (idx >= 0) {
      this.state.apps[idx] = structuredClone(app)
    } else {
      this.state.apps.push(structuredClone(app))
    }
    this.persist()
  }

  async listReleases(appId?: string): Promise<Release[]> {
    const list = appId
      ? this.state.releases.filter((r) => r.appId === appId)
      : this.state.releases
    return structuredClone(list).sort((a, b) => b.versionCode - a.versionCode)
  }

  async getReleaseById(id: string): Promise<Release | null> {
    const found = this.state.releases.find((r) => r.id === id)
    return found ? structuredClone(found) : null
  }

  async getReleaseByVersion(appId: string, version: string): Promise<Release | null> {
    const found = this.state.releases.find((r) => r.appId === appId && r.version === version)
    return found ? structuredClone(found) : null
  }

  async getReleaseByIdempotencyKey(appId: string, key: string): Promise<Release | null> {
    const found = this.state.releases.find(
      (r) => r.appId === appId && r.idempotencyKey === key,
    )
    return found ? structuredClone(found) : null
  }

  async saveRelease(release: Release): Promise<void> {
    const idx = this.state.releases.findIndex((r) => r.id === release.id)
    if (idx >= 0) {
      this.state.releases[idx] = structuredClone(release)
    } else {
      const conflict = this.state.releases.find(
        (r) => r.appId === release.appId && r.versionCode === release.versionCode,
      )
      if (conflict) {
        throw new Error(`Duplicate version ${release.version} for app ${release.appSlug}.`)
      }
      this.state.releases.push(structuredClone(release))
    }
    this.persist()
  }

  async listRules(): Promise<CompatibilityRule[]> {
    return structuredClone(this.state.rules)
  }

  async saveRule(rule: CompatibilityRule): Promise<void> {
    const idx = this.state.rules.findIndex((r) => r.id === rule.id)
    if (idx >= 0) {
      this.state.rules[idx] = structuredClone(rule)
    } else {
      this.state.rules.push(structuredClone(rule))
    }
    this.persist()
  }

  async deleteRule(id: string): Promise<boolean> {
    const before = this.state.rules.length
    this.state.rules = this.state.rules.filter((r) => r.id !== id)
    const removed = this.state.rules.length < before
    if (removed) this.persist()
    return removed
  }

  async listAuditLogs(): Promise<AuditEntry[]> {
    return structuredClone(this.state.auditLogs).sort((a, b) => a.sequence - b.sequence)
  }

  async getLatestAuditLog(): Promise<AuditEntry | null> {
    if (this.state.auditLogs.length === 0) return null
    const latest = this.state.auditLogs.reduce((acc, item) =>
      item.sequence > acc.sequence ? item : acc,
    )
    return structuredClone(latest)
  }

  async appendAuditLog(entry: AuditEntry): Promise<void> {
    this.state.auditLogs.push(structuredClone(entry))
    this.persist()
  }

  async listApiKeys(): Promise<ApiKeyRecord[]> {
    return structuredClone(this.state.apiKeys)
  }

  async getApiKeyByHash(keyHash: string): Promise<ApiKeyRecord | null> {
    const found = this.state.apiKeys.find((k) => k.keyHash === keyHash)
    return found ? structuredClone(found) : null
  }

  async saveApiKey(record: ApiKeyRecord): Promise<void> {
    const idx = this.state.apiKeys.findIndex((k) => k.id === record.id)
    if (idx >= 0) {
      this.state.apiKeys[idx] = structuredClone(record)
    } else {
      this.state.apiKeys.push(structuredClone(record))
    }
    this.persist()
  }

  async close(): Promise<void> {
    this.persist()
  }
}
