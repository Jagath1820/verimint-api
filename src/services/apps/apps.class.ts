import type { ActorContext, Stage } from '../../types/models'
import { serializeApp } from '../../utilities/serializers'
import type { VeriMintService } from '../verimint.service'
import type {
  ICreateAppInput,
  ICreateFreezeWindowInput,
  IUpdateAboutUrlsInput,
  IUpdateHealthUrlInput,
} from './apps.schema'

export class AppsService {
  constructor(private readonly core: VeriMintService) {}

  async findAll() {
    const apps = await this.core.listApps()
    return apps.map(serializeApp)
  }

  async create(input: ICreateAppInput, ctx: ActorContext) {
    const app = await this.core.createApp(input, ctx)
    return serializeApp(app)
  }

  async getLatestByStage(slug: string) {
    return this.core.getLatestByStage(slug)
  }

  async checkUpdate(slug: string, currentVersion: string, stage: Stage) {
    return this.core.checkUpdate(slug, currentVersion, stage)
  }

  async updateAboutUrls(slug: string, urls: IUpdateAboutUrlsInput, ctx: ActorContext) {
    const app = await this.core.updateAppAboutUrls(slug, urls, ctx)
    return serializeApp(app)
  }

  async addFreezeWindow(slug: string, input: ICreateFreezeWindowInput, ctx: ActorContext) {
    const app = await this.core.addFreezeWindow(slug, input, ctx)
    return serializeApp(app)
  }

  async toggleFreezeWindow(slug: string, freezeId: string, enabled: boolean, ctx: ActorContext) {
    const app = await this.core.toggleFreezeWindow(slug, freezeId, enabled, ctx)
    return serializeApp(app)
  }

  async updateHealthUrl(slug: string, input: IUpdateHealthUrlInput, ctx: ActorContext) {
    const app = await this.core.updateAppHealthUrl(slug, input.healthUrl ?? null, ctx)
    return serializeApp(app)
  }

  async checkApiServicesHealth() {
    return this.core.checkApiServicesHealth()
  }
}
