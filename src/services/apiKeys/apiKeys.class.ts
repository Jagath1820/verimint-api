import type { ActorContext } from '../../types/models'
import { serializeApiKey } from '../../utilities/serializers'
import type { VeriMintService } from '../verimint.service'
import type { ICreateApiKeyInput, IPublicKeyMetadataResponse } from './apiKeys.schema'

export class ApiKeysService {
  constructor(private readonly core: VeriMintService) {}

  getPublicKeyMetadata(): IPublicKeyMetadataResponse {
    const info = this.core.getPublicKeyInfo()
    return {
      issuerDid: info.issuerDid,
      keyId: info.keyId,
      algorithm: 'Ed25519',
      createdAt: info.createdAt,
    }
  }

  async findAll() {
    const keys = await this.core.listApiKeys()
    return keys.map(serializeApiKey)
  }

  async create(input: ICreateApiKeyInput, ctx: ActorContext) {
    const created = await this.core.createApiKey(input, ctx)
    return {
      record: serializeApiKey(created.record),
      rawKey: created.rawKey,
    }
  }

  async revoke(id: string, ctx: ActorContext) {
    await this.core.revokeApiKey(id, ctx)
    return { revoked: true }
  }
}
