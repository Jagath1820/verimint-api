import { connectDB } from '../db'
import { VeriMintService } from '../../services/verimint.service'

/**
 * Seeds realistic demo applications (journey-badging-api & journey-ui)
 * on first empty boot so you can immediately explore:
 * - Pure numeric General, Fixpack, Patch, and Hotfix releases
 * - Build-once promote-everywhere Dev/Test snapshots
 * - Hotfix Carry-Forward Guard blocking an unmerged Fixpack
 * - UI <-> API Compatibility Matrix & Blast-Radius Simulator
 * - Signed Ed25519 Release Passports & Hash-Chained Audit Ledger
 */
export async function seedDemoIfEmpty(service: VeriMintService): Promise<void> {
  const existingApps = await service.listApps()
  if (existingApps.length > 0) return

  const admin = { actor: 'verimint-seed', role: 'ADMIN' as const }
  const qa = { actor: 'qa-lead', role: 'QA' as const }
  const relMgr = { actor: 'release-manager', role: 'RELEASE_MANAGER' as const }

  // 1. Register API and UI apps
  await service.createApp(
    {
      slug: 'journey-badging-api',
      name: 'Journey Badging API',
      kind: 'API',
      description: 'Core credential & badging microservice',
      requiredApprovals: { GENERAL: 2, FIXPACK: 2, PATCH: 1, HOTFIX: 1 },
    },
    admin,
  )

  await service.createApp(
    {
      slug: 'journey-ui',
      name: 'Journey Web UI',
      kind: 'UI',
      description: 'Customer-facing React web application',
      requiredApprovals: { GENERAL: 2, FIXPACK: 1, PATCH: 1, HOTFIX: 1 },
    },
    admin,
  )

  // Add a sample Friday freeze window (disabled by default so you can toggle it in UI)
  await service.addFreezeWindow(
    'journey-badging-api',
    {
      name: 'Friday Production Freeze',
      daysOfWeek: [5],
      startHourUtc: 14,
      endHourUtc: 23,
      blockedTypes: ['GENERAL', 'FIXPACK'],
      allowEmergencyHotfix: true,
      enabled: false,
    },
    admin,
  )

  // 2. Mint & publish journey-badging-api 1.0.0.0 (GENERAL)
  const apiGa = await service.mintRelease(
    {
      appSlug: 'journey-badging-api',
      releaseType: 'GENERAL',
      changelog: 'Initial General Release for Journey Badging API',
      initialBuild: { gitCommit: 'a1b2c3d', notes: 'Initial GA candidate' },
    },
    admin,
  )
  await service.approveRelease(apiGa.id, 'QA regression green', qa)
  await service.approveRelease(apiGa.id, 'Approved for PROD GA', relMgr)
  await service.promoteBuild(apiGa.id, { buildNumber: 1, targetStage: 'PROD' }, relMgr)

  // 3. Start next Fixpack 1.1.0.0 in DEV/TEST (with 2 snapshots)
  const apiFixpack = await service.mintRelease(
    {
      appSlug: 'journey-badging-api',
      releaseType: 'FIXPACK',
      baseVersion: '1.0.0.0',
      changelog: 'Q4 Credential bundle improvements and performance rollup',
      initialBuild: { gitCommit: 'd4e5f60', notes: 'DEV snapshot #1' },
    },
    admin,
  )
  await service.pushBuildSnapshot(
    apiFixpack.id,
    { gitCommit: 'e7f8091', notes: 'Fixed catalog pagination in DEV snapshot #2' },
    admin,
  )
  await service.promoteBuild(apiFixpack.id, { buildNumber: 2, targetStage: 'TEST' }, qa)

  // 4. Urgent Production Hotfix 1.0.0.1 (Security Floor!) -> automatically flags 1.1.0.0!
  const apiHotfix = await service.mintRelease(
    {
      appSlug: 'journey-badging-api',
      releaseType: 'HOTFIX',
      baseVersion: '1.0.0.0',
      incidentId: 'INC-8842',
      isSecurityFloor: true,
      changelog: 'Emergency token signature validation hardening',
      initialBuild: { gitCommit: '99ff01a', notes: 'Hotfix build #1' },
    },
    admin,
  )
  await service.approveRelease(apiHotfix.id, 'Emergency security sign-off', relMgr)
  await service.promoteBuild(apiHotfix.id, { buildNumber: 1, targetStage: 'PROD' }, relMgr)

  // 5. Mint & publish journey-ui 1.0.0.0 (GENERAL)
  const uiGa = await service.mintRelease(
    {
      appSlug: 'journey-ui',
      releaseType: 'GENERAL',
      changelog: 'Initial General Release for Journey Web UI',
      initialBuild: { gitCommit: '77cc12b', notes: 'UI GA build #1' },
    },
    admin,
  )
  await service.approveRelease(uiGa.id, 'UI E2E tests passed', qa)
  await service.approveRelease(uiGa.id, 'Ready for PROD', relMgr)
  await service.promoteBuild(uiGa.id, { buildNumber: 1, targetStage: 'PROD' }, relMgr)

  // 6. Compatibility rule: journey-ui 1.0.0.0–1.999.999.999 requires journey-badging-api 1.0.0.0–1.999.999.999
  await service.createCompatibilityRule(
    {
      sourceAppSlug: 'journey-ui',
      sourceMinVersion: '1.0.0.0',
      sourceMaxVersion: '1.999.999.999',
      targetAppSlug: 'journey-badging-api',
      targetMinVersion: '1.0.0.0',
      targetMaxVersion: '1.999.999.999',
      description: 'Journey UI 1.x requires Journey Badging API 1.x (breaking change on API 2.0.0.0)',
    },
    admin,
  )

  console.log('[VeriMint] Seeded demo apps: journey-badging-api & journey-ui')
}

if (require.main === module) {
  ;(async () => {
    const repo = await connectDB()
    const service = new VeriMintService(repo)
    await service.init()
    await seedDemoIfEmpty(service)
    await repo.close()
  })().catch((err) => {
    console.error('[VeriMint] Seed failed:', err)
    process.exit(1)
  })
}
