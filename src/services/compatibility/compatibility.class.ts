import type { ActorContext, Stage } from '../../types/models'
import { serializeRule } from '../../utilities/serializers'
import type { VeriMintService } from '../verimint.service'
import type {
  IAuditAboutInput,
  ICreateCompatibilityRuleInput,
  ISimulateBlastRadiusInput,
  IValidatePairInput,
} from './compatibility.schema'

export class CompatibilityService {
  constructor(private readonly core: VeriMintService) {}

  async findAll() {
    const rules = await this.core.listCompatibilityRules()
    return rules.map(serializeRule)
  }

  async create(input: ICreateCompatibilityRuleInput, ctx: ActorContext) {
    const rule = await this.core.createCompatibilityRule(input, ctx)
    return serializeRule(rule)
  }

  async remove(id: string, ctx: ActorContext) {
    await this.core.deleteCompatibilityRule(id, ctx)
  }

  async validatePair(input: IValidatePairInput) {
    return this.core.validatePairCompatibility(
      input.sourceAppSlug,
      input.sourceVersion,
      input.targetAppSlug,
      input.targetVersion,
    )
  }

  async simulate(input: ISimulateBlastRadiusInput) {
    return this.core.simulateBlastRadius(
      input.appSlug,
      input.candidateVersion,
      input.stage || 'PROD',
    )
  }

  async auditAbout(input: IAuditAboutInput) {
    return this.core.auditAboutPayload(input)
  }

  async scanAbout(stage: Stage = 'PROD') {
    return this.core.scanLiveAboutEndpoints(stage)
  }
}
