import type { ApiKeyScope, UserRole } from '../../types/models'

export interface ICreateApiKeyInput {
  name: string
  appSlug?: string | null
  scopes: ApiKeyScope[]
  role: UserRole
  expiresInDays?: number
}

export interface IPublicKeyMetadataResponse {
  issuerDid: string
  keyId: string
  algorithm: string
  createdAt: string
}
