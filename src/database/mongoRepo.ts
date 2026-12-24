import { MongoClient, type Db } from 'mongodb'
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

export class MongoRepository implements VeriMintRepository {
  readonly mode = 'mongodb' as const
  private db: Db

  private constructor(
    private readonly client: MongoClient,
    dbName?: string,
  ) {
    this.db = dbName ? client.db(dbName) : client.db()
  }

  static async connect(uri: string): Promise<MongoRepository> {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 2500 })
    await client.connect()
    const parsedPath = (() => {
      try {
        return new URL(uri).pathname.replace(/^\/+/, '').trim()
      } catch {
        return ''
      }
    })()
    const dbName = parsedPath || 'verimint'
    await client.db(dbName).command({ ping: 1 })
    const repo = new MongoRepository(client, dbName)
    await repo.ensureIndexes()
    return repo
  }

  private async ensureIndexes(): Promise<void> {
    await this.db.collection('applications').createIndex({ id: 1 }, { unique: true })
    await this.db.collection('applications').createIndex({ slug: 1 }, { unique: true })
    await this.db.collection('releases').createIndex({ id: 1 }, { unique: true })
    await this.db
      .collection('releases')
      .createIndex({ appId: 1, versionCode: 1 }, { unique: true })
    const releasesCol = this.db.collection('releases')
    const existingIndexes = await releasesCol.indexes().catch(() => [])
    const legacyIdemIdx = existingIndexes.find(
      (idx) => idx.name === 'appId_1_idempotencyKey_1' && !idx.partialFilterExpression,
    )
    if (legacyIdemIdx) {
      await releasesCol.dropIndex('appId_1_idempotencyKey_1').catch(() => {})
    }
    await releasesCol.createIndex(
      { appId: 1, idempotencyKey: 1 },
      { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
    )
    await this.db.collection('compatibility_rules').createIndex({ id: 1 }, { unique: true })
    await this.db.collection('audit_logs').createIndex({ sequence: 1 }, { unique: true })
    await this.db.collection('api_keys').createIndex({ keyHash: 1 }, { unique: true })
  }

  private stripMongoId<T>(doc: (T & { _id?: unknown }) | null): T | null {
    if (!doc) return null
    const { _id: _, ...rest } = doc
    return rest as T
  }

  async getSystemMetadata(): Promise<SystemMetadata | null> {
    const doc = await this.db
      .collection<SystemMetadata & { _configSlot?: string }>('system_metadata')
      .findOne({ _configSlot: 'primary' })
    if (!doc) return null
    const { _id: _, _configSlot: __, ...rest } = doc as SystemMetadata & {
      _id?: unknown
      _configSlot?: string
    }
    return rest
  }

  async saveSystemMetadata(meta: SystemMetadata): Promise<void> {
    await this.db
      .collection('system_metadata')
      .replaceOne({ _configSlot: 'primary' }, { ...meta, _configSlot: 'primary' }, { upsert: true })
  }

  async getSigningKeys(): Promise<SigningKeyMaterial | null> {
    const doc = await this.db
      .collection<SigningKeyMaterial & { _keySlot?: string }>('signing_keys')
      .findOne({ _keySlot: 'primary' })
    if (!doc) return null
    const { _id: _, _keySlot: __, ...rest } = doc as SigningKeyMaterial & {
      _id?: unknown
      _keySlot?: string
    }
    return rest
  }

  async saveSigningKeys(keys: SigningKeyMaterial): Promise<void> {
    await this.db
      .collection('signing_keys')
      .replaceOne({ _keySlot: 'primary' }, { ...keys, _keySlot: 'primary' }, { upsert: true })
  }

  async listApps(): Promise<Application[]> {
    const docs = await this.db.collection<Application>('applications').find().toArray()
    return docs.map((d) => this.stripMongoId(d)!)
  }

  async getAppById(id: string): Promise<Application | null> {
    const doc = await this.db.collection<Application>('applications').findOne({ id })
    return this.stripMongoId(doc)
  }

  async getAppBySlug(slug: string): Promise<Application | null> {
    const doc = await this.db.collection<Application>('applications').findOne({ slug })
    return this.stripMongoId(doc)
  }

  async saveApp(app: Application): Promise<void> {
    await this.db.collection('applications').replaceOne({ id: app.id }, app, { upsert: true })
  }

  async listReleases(appId?: string): Promise<Release[]> {
    const filter = appId ? { appId } : {}
    const docs = await this.db
      .collection<Release>('releases')
      .find(filter)
      .sort({ versionCode: -1 })
      .toArray()
    return docs.map((d) => this.stripMongoId(d)!)
  }

  async getReleaseById(id: string): Promise<Release | null> {
    const doc = await this.db.collection<Release>('releases').findOne({ id })
    return this.stripMongoId(doc)
  }

  async getReleaseByVersion(appId: string, version: string): Promise<Release | null> {
    const doc = await this.db
      .collection<Release>('releases')
      .findOne({ appId, version })
    return this.stripMongoId(doc)
  }

  async getReleaseByIdempotencyKey(appId: string, key: string): Promise<Release | null> {
    const doc = await this.db
      .collection<Release>('releases')
      .findOne({ appId, idempotencyKey: key })
    return this.stripMongoId(doc)
  }

  async saveRelease(release: Release): Promise<void> {
    await this.db
      .collection('releases')
      .replaceOne({ id: release.id }, release, { upsert: true })
  }

  async listRules(): Promise<CompatibilityRule[]> {
    const docs = await this.db
      .collection<CompatibilityRule>('compatibility_rules')
      .find()
      .toArray()
    return docs.map((d) => this.stripMongoId(d)!)
  }

  async saveRule(rule: CompatibilityRule): Promise<void> {
    await this.db
      .collection('compatibility_rules')
      .replaceOne({ id: rule.id }, rule, { upsert: true })
  }

  async deleteRule(id: string): Promise<boolean> {
    const res = await this.db.collection('compatibility_rules').deleteOne({ id })
    return res.deletedCount > 0
  }

  async listAuditLogs(): Promise<AuditEntry[]> {
    const docs = await this.db
      .collection<AuditEntry>('audit_logs')
      .find()
      .sort({ sequence: 1 })
      .toArray()
    return docs.map((d) => this.stripMongoId(d)!)
  }

  async getLatestAuditLog(): Promise<AuditEntry | null> {
    const doc = await this.db
      .collection<AuditEntry>('audit_logs')
      .find()
      .sort({ sequence: -1 })
      .limit(1)
      .next()
    return this.stripMongoId(doc)
  }

  async appendAuditLog(entry: AuditEntry): Promise<void> {
    await this.db.collection('audit_logs').insertOne(entry)
  }

  async listApiKeys(): Promise<ApiKeyRecord[]> {
    const docs = await this.db.collection<ApiKeyRecord>('api_keys').find().toArray()
    return docs.map((d) => this.stripMongoId(d)!)
  }

  async getApiKeyByHash(keyHash: string): Promise<ApiKeyRecord | null> {
    const doc = await this.db.collection<ApiKeyRecord>('api_keys').findOne({ keyHash })
    return this.stripMongoId(doc)
  }

  async saveApiKey(record: ApiKeyRecord): Promise<void> {
    await this.db
      .collection('api_keys')
      .replaceOne({ id: record.id }, record, { upsert: true })
  }

  async close(): Promise<void> {
    await this.client.close()
  }
}
