import type { ReleasePassport, ReleaseType, Stage } from '../../types/models'

export interface IMintReleaseInput {
  appSlug: string
  releaseType: ReleaseType
  baseVersion?: string | null
  changelog?: string
  incidentId?: string
  isSecurityFloor?: boolean
  initialBuild?: {
    artifactSha256?: string
    gitCommit?: string
    notes?: string
  }
  idempotencyKey?: string
}

export interface IPushBuildInput {
  artifactSha256?: string
  gitCommit?: string
  notes?: string
}

export interface IPromoteBuildInput {
  buildNumber: number
  targetStage?: Stage
  breakGlassReason?: string
}

export interface IYankReleaseInput {
  reason: string
  replacementVersion?: string
}

export type IVerifyPassportInput = ReleasePassport
