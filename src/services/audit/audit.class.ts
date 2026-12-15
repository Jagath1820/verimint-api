import { serializeAuditEntry } from '../../utilities/serializers'
import type { VeriMintService } from '../verimint.service'
import type { IAuditLedgerResponse } from './audit.schema'

export class AuditService {
  constructor(private readonly core: VeriMintService) {}

  async findAll(): Promise<IAuditLedgerResponse> {
    const ledger = await this.core.getAuditLedger()
    return {
      integrity: ledger.integrity,
      entries: ledger.entries.map(serializeAuditEntry),
    }
  }
}
