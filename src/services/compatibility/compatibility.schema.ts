import type { ReleasePassport, Stage } from '../../types/models'

export interface ICreateCompatibilityRuleInput {
  sourceAppSlug: string
  sourceMinVersion: string
  sourceMaxVersion: string
  targetAppSlug: string
  targetMinVersion: string
  targetMaxVersion: string
  description?: string
}

export interface IValidatePairInput {
  sourceAppSlug: string
  sourceVersion: string
  targetAppSlug: string
  targetVersion: string
}

export interface ISimulateBlastRadiusInput {
  appSlug: string
  candidateVersion: string
  stage?: Stage
}

export interface IAuditAboutInput {
  appSlug: string
  stage: Stage
  reportedVersion: string
  reportedBuildNumber?: number
  passport?: ReleasePassport | null
  useLedgerPassport?: boolean
}
