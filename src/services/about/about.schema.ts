export interface IAboutResponse {
  service: string
  name: string
  version: string
  versionCode: number
  stage: 'DEV' | 'PROD'
  issuerDid: string
  keyId: string
}
