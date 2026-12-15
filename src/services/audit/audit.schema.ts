export interface IAuditEntryView {
  sequence: number
  timestamp: string
  actor: string
  role: string
  action: string
  summary: string
  blockFingerprint: string
}

export interface IAuditLedgerResponse {
  integrity: {
    valid: boolean
    checkedCount: number
    brokenAtSequence?: number
    reason?: string
  }
  entries: IAuditEntryView[]
}
