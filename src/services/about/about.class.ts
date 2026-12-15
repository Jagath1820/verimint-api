import { config } from '../../config/config'
import type { VeriMintService } from '../verimint.service'
import type { IAboutResponse } from './about.schema'

export class AboutService {
  constructor(private readonly core: VeriMintService) {}

  getAbout(): IAboutResponse {
    const pub = this.core.getPublicKeyInfo()
    return {
      service: 'verimint-api',
      name: 'VeriMint',
      version: '1.0.0.0',
      versionCode: 1_000_000_000,
      stage: config.get('stage') === 'production' ? 'PROD' : 'DEV',
      issuerDid: pub.issuerDid,
      keyId: pub.keyId,
    }
  }

  getDidDocument() {
    return this.core.getDidDocument()
  }
}
