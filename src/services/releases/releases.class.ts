import type { ActorContext } from '../../types/models'
import { serializeRelease } from '../../utilities/serializers'
import type { VeriMintService } from '../verimint.service'
import type {
  IMintReleaseInput,
  IPromoteBuildInput,
  IPushBuildInput,
  IVerifyPassportInput,
  IYankReleaseInput,
} from './releases.schema'

export class ReleasesService {
  constructor(private readonly core: VeriMintService) {}

  async findAll(appSlug?: string) {
    const releases = await this.core.listReleases(appSlug)
    return releases.map(serializeRelease)
  }

  async mint(input: IMintReleaseInput, ctx: ActorContext) {
    const release = await this.core.mintRelease(input, ctx)
    return serializeRelease(release)
  }

  async pushBuild(releaseId: string, input: IPushBuildInput, ctx: ActorContext) {
    const result = await this.core.pushBuildSnapshot(releaseId, input, ctx)
    return {
      release: serializeRelease(result.release),
      numericTag: result.numericTag,
    }
  }

  async approve(releaseId: string, comment: string | undefined, ctx: ActorContext) {
    const release = await this.core.approveRelease(releaseId, comment, ctx)
    return serializeRelease(release)
  }

  async promote(releaseId: string, input: IPromoteBuildInput, ctx: ActorContext) {
    const release = await this.core.promoteBuild(releaseId, input, ctx)
    return serializeRelease(release)
  }

  async mergeHotfix(releaseId: string, hotfixReleaseId: string, ctx: ActorContext) {
    const release = await this.core.markHotfixMerged(releaseId, hotfixReleaseId, ctx)
    return serializeRelease(release)
  }

  async yank(releaseId: string, input: IYankReleaseInput, ctx: ActorContext) {
    const release = await this.core.yankRelease(releaseId, input, ctx)
    return serializeRelease(release)
  }

  verifyPassport(passport: IVerifyPassportInput) {
    return this.core.verifyPassport(passport)
  }

  async verifyPassportByReleaseId(releaseId: string) {
    return this.core.verifyReleasePassportById(releaseId)
  }
}
