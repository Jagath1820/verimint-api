import type { Application, FreezeWindow, ReleaseType, Stage } from '../../types/models'

export interface ICreateAppInput {
  slug: string
  name: string
  kind: Application['kind']
  description?: string
  aboutUrls?: Partial<Record<Stage, string>>
  requiredApprovals?: Partial<Record<ReleaseType, number>>
}

export type IUpdateAboutUrlsInput = Partial<Record<Stage, string>>

export type ICreateFreezeWindowInput = Omit<FreezeWindow, 'id'>

export interface IToggleFreezeWindowInput {
  enabled: boolean
}
