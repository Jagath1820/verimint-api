import { LocalJsonRepository } from '../src/database/localRepo'
import { VeriMintError, VeriMintService } from '../src/services/verimint.service'

describe('VeriMint Service Security & Release Guarantees', () => {
  const admin = { actor: 'admin-1', role: 'ADMIN' as const }
  const qa = { actor: 'qa-1', role: 'QA' as const }
  const relMgr = { actor: 'rm-1', role: 'RELEASE_MANAGER' as const }

  it('enforces Hotfix Carry-Forward Guard, Ed25519 Passports, Anti-Downgrade Floor, Blast Radius, and /about Drift Radar', async () => {
    const repo = new LocalJsonRepository(null)
    const service = new VeriMintService(repo, 'verimint.test')
    await service.init()

    // 1. Register API and UI apps
    await service.createApp({ slug: 'core-api', name: 'Core API', kind: 'API' }, admin)
    await service.createApp({ slug: 'web-ui', name: 'Web UI', kind: 'UI' }, admin)

    // 2. Mint & publish core-api 1.0.0.0
    const ga = await service.mintRelease(
      {
        appSlug: 'core-api',
        releaseType: 'GENERAL',
        initialBuild: { gitCommit: 'aaa111' },
      },
      admin,
    )
    expect(ga.version).toBe('1.0.0.0')

    // Requires 2 distinct approvals for GENERAL
    await service.approveRelease(ga.id, 'QA ok', qa)
    await expect(service.approveRelease(ga.id, 'Duplicate', qa)).rejects.toMatchObject({
      code: 'DUPLICATE_APPROVER',
    })
    await service.approveRelease(ga.id, 'RM ok', relMgr)

    const publishedGa = await service.promoteBuild(
      ga.id,
      { buildNumber: 1, targetStage: 'PROD' },
      relMgr,
    )
    expect(publishedGa.status).toBe('PUBLISHED')
    expect(publishedGa.passport).toBeTruthy()
    expect(service.verifyPassport(publishedGa.passport!).valid).toBe(true)

    // 3. Start Fixpack 1.1.0.0 in DEV/TEST (with 2 snapshots)
    const fp = await service.mintRelease(
      {
        appSlug: 'core-api',
        releaseType: 'FIXPACK',
        baseVersion: '1.0.0.0',
        initialBuild: { gitCommit: 'bbb222' },
      },
      admin,
    )
    expect(fp.version).toBe('1.1.0.0')
    await service.pushBuildSnapshot(fp.id, { gitCommit: 'bbb333' }, admin)
    await service.approveRelease(fp.id, 'QA ok', qa)
    await service.approveRelease(fp.id, 'RM ok', relMgr)

    // 4. Publish emergency Hotfix 1.0.0.1 with Security Floor -> should auto-block 1.1.0.0!
    await expect(
      service.mintRelease(
        { appSlug: 'core-api', releaseType: 'HOTFIX', baseVersion: '1.0.0.0' },
        admin,
      ),
    ).rejects.toThrow(VeriMintError)

    const hf = await service.mintRelease(
      {
        appSlug: 'core-api',
        releaseType: 'HOTFIX',
        baseVersion: '1.0.0.0',
        incidentId: 'INC-9001',
        isSecurityFloor: true,
        initialBuild: { gitCommit: 'ccc444' },
      },
      admin,
    )
    expect(hf.version).toBe('1.0.0.1')
    await service.approveRelease(hf.id, 'Emergency signoff', relMgr)
    const publishedHf = await service.promoteBuild(
      hf.id,
      { buildNumber: 1, targetStage: 'PROD' },
      relMgr,
    )

    // Hotfix Carry-Forward Guard must block 1.1.0.0 from PROD until merged
    await expect(
      service.promoteBuild(fp.id, { buildNumber: 2, targetStage: 'PROD' }, relMgr),
    ).rejects.toMatchObject({
      code: 'HOTFIX_CARRY_FORWARD_BLOCKED',
    })

    // Mark hotfix merged -> promotion now succeeds!
    await service.markHotfixMerged(fp.id, publishedHf.id, admin)
    const publishedFp = await service.promoteBuild(
      fp.id,
      { buildNumber: 2, targetStage: 'PROD' },
      relMgr,
    )
    expect(publishedFp.status).toBe('PUBLISHED')
    expect(publishedFp.promotedBuildNumber).toBe(2)

    // 5. Anti-downgrade checkUpdate: 1.0.0.0 is below security floor 1.0.0.1 => FORCE_UPDATE
    const updateCheck = await service.checkUpdate('core-api', '1.0.0.0', 'PROD')
    expect(updateCheck.status).toBe('FORCE_UPDATE')
    expect(updateCheck.latestVersion).toBe('1.1.0.0')

    // 6. Compatibility Matrix & Blast-Radius Simulator
    const uiGa = await service.mintRelease(
      { appSlug: 'web-ui', releaseType: 'GENERAL', initialBuild: { gitCommit: 'ui111' } },
      admin,
    )
    await service.approveRelease(uiGa.id, 'QA', qa)
    await service.approveRelease(uiGa.id, 'RM', relMgr)
    await service.promoteBuild(uiGa.id, { buildNumber: 1, targetStage: 'PROD' }, relMgr)

    await service.createCompatibilityRule(
      {
        sourceAppSlug: 'web-ui',
        sourceMinVersion: '1.0.0.0',
        sourceMaxVersion: '1.999.999.999',
        targetAppSlug: 'core-api',
        targetMinVersion: '1.0.0.0',
        targetMaxVersion: '1.999.999.999',
      },
      admin,
    )

    const safeSim = await service.simulateBlastRadius('core-api', '1.2.0.0', 'PROD')
    expect(safeSim.safeToDeploy).toBe(true)

    const breakingSim = await service.simulateBlastRadius('core-api', '2.0.0.0', 'PROD')
    expect(breakingSim.safeToDeploy).toBe(false)
    expect(breakingSim.breakingCount).toBe(1)

    // 7. /about Drift & Tamper Detection
    const cleanAudit = await service.auditAboutPayload({
      appSlug: 'core-api',
      stage: 'PROD',
      reportedVersion: '1.1.0.0',
      passport: publishedFp.passport,
    })
    expect(cleanAudit.overallStatus).toBe('VERIFIED')

    const ghostAudit = await service.auditAboutPayload({
      appSlug: 'core-api',
      stage: 'PROD',
      reportedVersion: '9.9.9.9',
    })
    expect(ghostAudit.overallStatus).toBe('CRITICAL')
    expect(ghostAudit.findings.some((f) => f.code === 'GHOST_DEPLOY')).toBe(true)

    // Tampered passport must fail Ed25519 verification
    const tamperedPassport = { ...publishedFp.passport!, version: '9.9.9.9' }
    const tamperAudit = await service.auditAboutPayload({
      appSlug: 'core-api',
      stage: 'PROD',
      reportedVersion: '1.1.0.0',
      passport: tamperedPassport,
    })
    expect(tamperAudit.overallStatus).toBe('CRITICAL')
    expect(tamperAudit.findings.some((f) => f.code === 'TAMPERED_PASSPORT')).toBe(true)

    // 8. Hash-chained audit ledger integrity
    const ledger = await service.getAuditLedger()
    expect(ledger.integrity.valid).toBe(true)
    expect(ledger.entries.length).toBeGreaterThanOrEqual(10)
  })
})
