import { INITIAL_SYSTEM_METADATA, type SystemMetadata } from '../constants/roles';
import {
  buildDidDocument,
  computeAuditHash,
  generateSigningKeyMaterial,
  sha256Hex,
  signReleasePassport,
  verifyAuditChain,
  verifyReleasePassport,
} from '../utilities/cryptoPassport';
import { generateOpaqueId } from '../utilities/opaqueId';
import { generateApiKeyToken, sanitizeSlug } from '../utilities/security';
import {
  compareVersions,
  formatNumericBuildTag,
  isVersionInRange,
  mintNextVersion,
  NEXT_STAGE,
  parseVersion,
  STAGE_ORDER,
} from '../utilities/versionEngine';
import type { VeriMintRepository } from '../database/repository';
import type {
  ActorContext,
  ApiKeyRecord,
  ApiKeyScope,
  Application,
  AuditEntry,
  BuildSnapshot,
  CompatibilityRule,
  FreezeWindow,
  Release,
  ReleasePassport,
  ReleaseType,
  ServiceHealthResult,
  SigningKeyMaterial,
  Stage,
  UserRole,
} from '../types/models';

export type { ActorContext };

export class VeriMintError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
    public readonly code: string = 'VERIMINT_ERROR',
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'VeriMintError';
  }
}

export class VeriMintService {
  private signingKeys!: SigningKeyMaterial;
  private domain: string;

  constructor(
    private readonly repo: VeriMintRepository,
    domain = 'verimint.local',
  ) {
    this.domain = domain;
  }

  async init(): Promise<void> {
    const existing = await this.repo.getSigningKeys();
    if (existing) {
      this.signingKeys = existing;
    } else {
      this.signingKeys = generateSigningKeyMaterial(this.domain);
      await this.repo.saveSigningKeys(this.signingKeys);
    }

    const existingMeta = await this.repo.getSystemMetadata();
    const expectedIds = INITIAL_SYSTEM_METADATA.releaseTypes.map((rt) => rt.id).join(',');
    const existingIds = (existingMeta?.releaseTypes ?? []).map((rt) => rt.id).join(',');
    if (
      !existingMeta ||
      !existingMeta.apiRecipes ||
      !existingMeta.testerEndpoints ||
      existingIds !== expectedIds
    ) {
      await this.repo.saveSystemMetadata({
        ...INITIAL_SYSTEM_METADATA,
        ...(existingMeta ?? {}),
        releaseTypes: INITIAL_SYSTEM_METADATA.releaseTypes,
        testerEndpoints: existingMeta?.testerEndpoints ?? INITIAL_SYSTEM_METADATA.testerEndpoints,
        apiRecipes: INITIAL_SYSTEM_METADATA.apiRecipes,
      });
    }
  }

  async getSystemMetadata(): Promise<SystemMetadata> {
    const meta = await this.repo.getSystemMetadata();
    return meta ?? INITIAL_SYSTEM_METADATA;
  }

  async verifyReleasePassportById(releaseId: string) {
    const release = await this.getReleaseByIdOrThrow(releaseId);
    if (!release.passport) {
      return { valid: false, reason: 'Release does not have a signed passport yet.' };
    }
    return this.verifyPassport(release.passport);
  }

  getRepositoryMode(): 'mongodb' | 'local' {
    return this.repo.mode;
  }

  getDidDocument() {
    return buildDidDocument(this.signingKeys);
  }

  getPublicKeyInfo() {
    return {
      issuerDid: this.signingKeys.issuerDid,
      keyId: this.signingKeys.keyId,
      publicKeyMultibase: this.signingKeys.publicKeyMultibase,
      publicKeyPem: this.signingKeys.publicKeyPem,
      createdAt: this.signingKeys.createdAt,
    };
  }

  private async appendAudit(
    ctx: ActorContext,
    action: string,
    details: Record<string, unknown>,
    refs?: { appId?: string; releaseId?: string },
  ): Promise<AuditEntry> {
    const latest = await this.repo.getLatestAuditLog();
    const sequence = latest ? latest.sequence + 1 : 1;
    const prevHash = latest ? latest.hash : 'GENESIS';
    const base: Omit<AuditEntry, 'hash'> = {
      id: generateOpaqueId('aud'),
      sequence,
      timestamp: new Date().toISOString(),
      actor: ctx.actor,
      role: ctx.role,
      action,
      ...(refs?.appId ? { appId: refs.appId } : {}),
      ...(refs?.releaseId ? { releaseId: refs.releaseId } : {}),
      details,
      prevHash,
    };
    const entry: AuditEntry = {
      ...base,
      hash: computeAuditHash(base),
    };
    await this.repo.appendAuditLog(entry);
    return entry;
  }

  // ---------------------------------------------------------------------------
  // Applications & Freeze Windows
  // ---------------------------------------------------------------------------

  async listApps(): Promise<Application[]> {
    return this.repo.listApps();
  }

  async getAppBySlugOrThrow(slug: string): Promise<Application> {
    const app = await this.repo.getAppBySlug(sanitizeSlug(slug));
    if (!app) {
      throw new VeriMintError(`Application "${slug}" not found.`, 404, 'APP_NOT_FOUND');
    }
    return app;
  }

  private normalizeHealthUrl(raw?: string | null): string | undefined {
    const trimmed = (raw || '').trim();
    if (!trimmed) return undefined;
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new VeriMintError('Health URL must be a valid http:// or https:// URL.', 400, 'INVALID_HEALTH_URL');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new VeriMintError('Health URL must use http:// or https://.', 400, 'INVALID_HEALTH_URL');
    }
    return parsed.toString();
  }

  async createApp(
    input: {
      slug: string;
      name: string;
      kind: Application['kind'];
      description?: string;
      healthUrl?: string;
      aboutUrls?: Partial<Record<Stage, string>>;
      requiredApprovals?: Partial<Record<ReleaseType, number>>;
    },
    ctx: ActorContext,
  ): Promise<Application> {
    const slug = sanitizeSlug(input.slug);
    const existing = await this.repo.getAppBySlug(slug);
    if (existing) {
      throw new VeriMintError(`Application "${slug}" already exists.`, 409, 'APP_EXISTS');
    }

    const healthUrl = input.kind === 'API' ? this.normalizeHealthUrl(input.healthUrl) : undefined;
    const now = new Date().toISOString();
    const app: Application = {
      id: generateOpaqueId('app'),
      slug,
      name: input.name.trim(),
      kind: input.kind,
      description: input.description?.trim() ?? '',
      aboutUrls: input.aboutUrls ?? {},
      ...(healthUrl ? { healthUrl } : {}),
      minSafeVersionCode: 0,
      minSafeVersion: '0.0.0',
      requiredApprovals: {
        GENERAL: input.requiredApprovals?.GENERAL ?? 1,
        HOTFIX: input.requiredApprovals?.HOTFIX ?? 1,
        SECURITY: input.requiredApprovals?.SECURITY ?? 1,
      },
      freezeWindows: [],
      createdAt: now,
      updatedAt: now,
    };

    await this.repo.saveApp(app);
    await this.appendAudit(ctx, 'APP_CREATED', { slug: app.slug, kind: app.kind }, { appId: app.id });
    return app;
  }

  async updateAppHealthUrl(
    slug: string,
    healthUrl: string | null,
    ctx: ActorContext,
  ): Promise<Application> {
    const app = await this.getAppBySlugOrThrow(slug);
    if (app.kind !== 'API') {
      throw new VeriMintError(
        `Health endpoint monitoring is only supported for API services (not ${app.kind}).`,
        400,
        'HEALTH_NOT_SUPPORTED',
      );
    }
    const normalized = this.normalizeHealthUrl(healthUrl);
    if (normalized) {
      app.healthUrl = normalized;
    } else {
      delete app.healthUrl;
    }
    app.updatedAt = new Date().toISOString();
    await this.repo.saveApp(app);
    await this.appendAudit(
      ctx,
      'APP_HEALTH_URL_UPDATED',
      { slug: app.slug, configured: Boolean(normalized) },
      { appId: app.id },
    );
    return app;
  }

  async checkApiServicesHealth(): Promise<ServiceHealthResult[]> {
    const apps = (await this.repo.listApps()).filter((a) => a.kind === 'API');
    return Promise.all(
      apps.map(async (app): Promise<ServiceHealthResult> => {
        const checkedAt = new Date().toISOString();
        if (!app.healthUrl) {
          return {
            slug: app.slug,
            name: app.name,
            healthStatus: 'UNCONFIGURED',
            httpStatus: null,
            latencyMs: null,
            uptime: null,
            checkedAt,
          };
        }

        const started = Date.now();
        try {
          const res = await fetch(app.healthUrl, {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(2500),
          });
          const latencyMs = Date.now() - started;
          let body: { status?: string; uptime?: number } | null = null;
          try {
            body = (await res.json()) as { status?: string; uptime?: number };
          } catch {
            body = null;
          }

          const rawStatus = String(body?.status || '').toLowerCase();
          const healthStatus: ServiceHealthResult['healthStatus'] =
            rawStatus === 'degraded'
              ? 'DEGRADED'
              : res.ok
                ? 'UP'
                : res.status === 503
                  ? 'DEGRADED'
                  : 'DOWN';

          return {
            slug: app.slug,
            name: app.name,
            healthStatus,
            httpStatus: res.status,
            latencyMs,
            uptime: typeof body?.uptime === 'number' ? body.uptime : null,
            checkedAt,
          };
        } catch {
          return {
            slug: app.slug,
            name: app.name,
            healthStatus: 'DOWN',
            httpStatus: null,
            latencyMs: Date.now() - started,
            uptime: null,
            checkedAt,
          };
        }
      }),
    );
  }

  async updateAppAboutUrls(
    slug: string,
    aboutUrls: Partial<Record<Stage, string>>,
    ctx: ActorContext,
  ): Promise<Application> {
    const app = await this.getAppBySlugOrThrow(slug);
    app.aboutUrls = { ...app.aboutUrls, ...aboutUrls };
    app.updatedAt = new Date().toISOString();
    await this.repo.saveApp(app);
    await this.appendAudit(ctx, 'APP_ABOUT_URLS_UPDATED', { aboutUrls: app.aboutUrls }, { appId: app.id });
    return app;
  }

  async addFreezeWindow(
    slug: string,
    windowInput: Omit<FreezeWindow, 'id'>,
    ctx: ActorContext,
  ): Promise<Application> {
    const app = await this.getAppBySlugOrThrow(slug);
    const fw: FreezeWindow = {
      ...windowInput,
      id: generateOpaqueId('frz'),
    };
    app.freezeWindows.push(fw);
    app.updatedAt = new Date().toISOString();
    await this.repo.saveApp(app);
    await this.appendAudit(ctx, 'FREEZE_WINDOW_ADDED', { freezeWindow: fw }, { appId: app.id });
    return app;
  }

  async toggleFreezeWindow(
    slug: string,
    freezeId: string,
    enabled: boolean,
    ctx: ActorContext,
  ): Promise<Application> {
    const app = await this.getAppBySlugOrThrow(slug);
    const target = app.freezeWindows.find((f) => f.id === freezeId);
    if (!target) {
      throw new VeriMintError(`Freeze window "${freezeId}" not found.`, 404, 'FREEZE_NOT_FOUND');
    }
    target.enabled = enabled;
    app.updatedAt = new Date().toISOString();
    await this.repo.saveApp(app);
    await this.appendAudit(
      ctx,
      'FREEZE_WINDOW_TOGGLED',
      { freezeId, enabled },
      { appId: app.id },
    );
    return app;
  }

  private checkActiveFreezeWindow(
    app: Application,
    releaseType: ReleaseType,
    now: Date = new Date(),
  ): FreezeWindow | null {
    const day = now.getUTCDay();
    const hour = now.getUTCHours();

    for (const fw of app.freezeWindows) {
      if (!fw.enabled) continue;
      if (!fw.daysOfWeek.includes(day)) continue;
      const inHours =
        fw.startHourUtc <= fw.endHourUtc
          ? hour >= fw.startHourUtc && hour < fw.endHourUtc
          : hour >= fw.startHourUtc || hour < fw.endHourUtc;
      if (!inHours) continue;

      if (releaseType === 'SECURITY' && fw.allowEmergencyHotfix) {
        continue;
      }
      if (fw.blockedTypes.includes(releaseType)) {
        return fw;
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Intent-Based Pure-Numeric Minting + Dev/Test Build Snapshots
  // ---------------------------------------------------------------------------

  async listReleases(appSlug?: string): Promise<Release[]> {
    if (!appSlug) {
      return this.repo.listReleases();
    }
    const app = await this.getAppBySlugOrThrow(appSlug);
    return this.repo.listReleases(app.id);
  }

  async getReleaseByIdOrThrow(releaseId: string): Promise<Release> {
    const rel = await this.repo.getReleaseById(releaseId);
    if (!rel) {
      throw new VeriMintError(`Release "${releaseId}" not found.`, 404, 'RELEASE_NOT_FOUND');
    }
    return rel;
  }

  /**
   * Prevents older unreleased versions from advancing once a newer version exists for the app.
   * Emergency SECURITY branches remain allowed for live PROD patching unless superseded by a newer security patch.
   */
  private async assertNotSuperseded(release: Release): Promise<void> {
    const allReleases = await this.repo.listReleases(release.appId);
    const newer = allReleases.find((r) => {
      if (r.id === release.id || r.status === 'YANKED') return false;
      if (release.releaseType === 'SECURITY') {
        return r.releaseType === 'SECURITY' && r.versionCode > release.versionCode;
      }
      return r.versionCode > release.versionCode;
    });
    if (newer) {
      throw new VeriMintError(
        `Version ${release.version} is superseded by newer version ${newer.version}. Older versions cannot proceed once a newer version is generated.`,
        409,
        'VERSION_SUPERSEDED',
        { supersededBy: newer.version },
      );
    }
  }

  async mintRelease(
    input: {
      appSlug: string;
      releaseType: ReleaseType;
      baseVersion?: string | null;
      changelog?: string;
      incidentId?: string;
      isSecurityFloor?: boolean;
      initialBuild?: {
        artifactSha256?: string;
        gitCommit?: string;
        notes?: string;
      };
      idempotencyKey?: string;
    },
    ctx: ActorContext,
  ): Promise<Release> {
    const app = await this.getAppBySlugOrThrow(input.appSlug);

    if (input.idempotencyKey) {
      const existing = await this.repo.getReleaseByIdempotencyKey(app.id, input.idempotencyKey);
      if (existing) {
        return existing;
      }
    }

    if (input.releaseType === 'SECURITY' && !input.incidentId?.trim()) {
      throw new VeriMintError(
        'SECURITY releases require an incidentId (e.g. INC-4021) for emergency audit compliance.',
        400,
        'INCIDENT_ID_REQUIRED',
      );
    }

    const existingReleases = await this.repo.listReleases(app.id);
    const existingVersions = existingReleases.map((r) => r.version);

    let parentRelease: Release | null = null;
    let resolvedBaseVersion: string | null = input.baseVersion ?? null;

    if (resolvedBaseVersion) {
      const parsedBase = parseVersion(resolvedBaseVersion);
      parentRelease = existingReleases.find((r) => r.versionCode === parsedBase.versionCode) ?? null;
      if (!parentRelease) {
        throw new VeriMintError(
          `Base version "${resolvedBaseVersion}" does not exist for app "${app.slug}".`,
          404,
          'BASE_VERSION_NOT_FOUND',
        );
      }
      resolvedBaseVersion = parentRelease.version;
    } else if (existingReleases.length > 0) {
      // Default to latest non-yanked release as base
      const latest = existingReleases.find((r) => r.status !== 'YANKED') ?? existingReleases[0];
      parentRelease = latest;
      resolvedBaseVersion = latest.version;
    }

    const minted = mintNextVersion(resolvedBaseVersion, input.releaseType, existingVersions);

    // Security Carry-Forward Guard: check if any published PROD security patches exist on older branches
    // that are not ancestors of this new release
    const publishedHotfixes = existingReleases.filter(
      (r) =>
        r.releaseType === 'SECURITY' &&
        r.status === 'PUBLISHED' &&
        r.versionCode < minted.versionCode &&
        r.id !== parentRelease?.id &&
        !(parentRelease?.mergedHotfixIds.includes(r.id) ?? false),
    );

    const now = new Date().toISOString();
    const builds: BuildSnapshot[] = [];

    builds.push({
      id: generateOpaqueId('bld'),
      buildNumber: 1,
      stage: 'DEV',
      artifactSha256:
        input.initialBuild?.artifactSha256?.trim() ||
        sha256Hex(`${app.slug}:${minted.version}:1:${now}`),
      gitCommit: input.initialBuild?.gitCommit?.trim(),
      notes: input.initialBuild?.notes?.trim() || 'Initial build snapshot',
      createdBy: ctx.actor,
      createdAt: now,
      promotedHistory: [],
      status: 'ACTIVE',
    });

    const release: Release = {
      id: generateOpaqueId('rel'),
      appId: app.id,
      appSlug: app.slug,
      version: minted.version,
      versionCode: minted.versionCode,
      segments: minted.segments,
      releaseType: input.releaseType,
      status: 'DRAFT',
      currentStage: 'DEV',
      parentReleaseId: parentRelease?.id ?? null,
      parentVersion: parentRelease?.version ?? null,
      incidentId: input.incidentId?.trim(),
      isSecurityFloor: Boolean(input.isSecurityFloor),
      changelog: input.changelog?.trim() || '',
      mergedHotfixIds: parentRelease ? [...parentRelease.mergedHotfixIds] : [],
      missingHotfixIds: publishedHotfixes.map((h) => h.id),
      approvals: [],
      builds,
      promotedBuildNumber: null,
      passport: null,
      idempotencyKey: input.idempotencyKey,
      createdBy: ctx.actor,
      createdAt: now,
      updatedAt: now,
    };

    await this.repo.saveRelease(release);

    // Supersede active builds on older unreleased versions so back-version builds cannot proceed
    if (input.releaseType !== 'SECURITY') {
      for (const older of existingReleases) {
        if (
          older.versionCode < release.versionCode &&
          older.status !== 'PUBLISHED' &&
          older.status !== 'YANKED'
        ) {
          let changed = false;
          for (const b of older.builds) {
            if (b.status === 'ACTIVE') {
              b.status = 'SUPERSEDED';
              changed = true;
            }
          }
          if (changed) {
            older.updatedAt = now;
            await this.repo.saveRelease(older);
          }
        }
      }
    }

    await this.appendAudit(
      ctx,
      'RELEASE_MINTED',
      {
        version: release.version,
        versionCode: release.versionCode,
        releaseType: release.releaseType,
        parentVersion: release.parentVersion,
        missingHotfixCount: release.missingHotfixIds.length,
      },
      { appId: app.id, releaseId: release.id },
    );

    return release;
  }

  /**
   * Pushes a new pure-numeric Dev/Test snapshot build under an unreleased target version.
   */
  async pushBuildSnapshot(
    releaseId: string,
    input: {
      artifactSha256?: string;
      gitCommit?: string;
      notes?: string;
    },
    ctx: ActorContext,
  ): Promise<{ release: Release; build: BuildSnapshot; numericTag: string }> {
    const release = await this.getReleaseByIdOrThrow(releaseId);
    if (release.status === 'PUBLISHED' || release.status === 'YANKED') {
      throw new VeriMintError(
        `Release ${release.version} is immutable (${release.status}). Mint a new HOTFIX or SECURITY release instead.`,
        409,
        'RELEASE_IMMUTABLE',
      );
    }
    await this.assertNotSuperseded(release);

    const nextBuildNumber =
      release.builds.length > 0
        ? Math.max(...release.builds.map((b) => b.buildNumber)) + 1
        : 1;
    const now = new Date().toISOString();

    const build: BuildSnapshot = {
      id: generateOpaqueId('bld'),
      buildNumber: nextBuildNumber,
      stage: 'DEV',
      artifactSha256:
        input.artifactSha256?.trim() ||
        sha256Hex(`${release.appSlug}:${release.version}:${nextBuildNumber}:${now}`),
      gitCommit: input.gitCommit?.trim(),
      notes: input.notes?.trim() || `DEV snapshot build #${nextBuildNumber}`,
      createdBy: ctx.actor,
      createdAt: now,
      promotedHistory: [],
      status: 'ACTIVE',
    };

    release.builds.push(build);
    release.updatedAt = now;
    await this.repo.saveRelease(release);

    const numericTag = formatNumericBuildTag(release.version, build.buildNumber);
    await this.appendAudit(
      ctx,
      'BUILD_SNAPSHOT_PUSHED',
      {
        version: release.version,
        buildNumber: build.buildNumber,
        numericTag,
        artifactSha256: build.artifactSha256,
      },
      { appId: release.appId, releaseId: release.id },
    );

    return { release, build, numericTag };
  }

  async approveRelease(
    releaseId: string,
    comment: string | undefined,
    ctx: ActorContext,
  ): Promise<Release> {
    const release = await this.getReleaseByIdOrThrow(releaseId);
    if (release.status === 'PUBLISHED' || release.status === 'YANKED') {
      throw new VeriMintError(
        `Cannot approve release in status ${release.status}.`,
        409,
        'RELEASE_IMMUTABLE',
      );
    }
    await this.assertNotSuperseded(release);

    const app = await this.getAppBySlugOrThrow(release.appSlug);
    const alreadyApproved = release.approvals.some((a) => a.actor === ctx.actor);
    if (alreadyApproved) {
      throw new VeriMintError(
        `Actor "${ctx.actor}" has already approved release ${release.version}. Two-key approval requires distinct reviewers.`,
        409,
        'DUPLICATE_APPROVER',
      );
    }

    const now = new Date().toISOString();
    release.approvals.push({
      actor: ctx.actor,
      role: ctx.role,
      at: now,
      comment: comment?.trim(),
    });

    const required = app.requiredApprovals[release.releaseType] ?? 1;
    release.status = release.approvals.length >= required ? 'APPROVED' : 'IN_REVIEW';
    release.updatedAt = now;

    await this.repo.saveRelease(release);
    await this.appendAudit(
      ctx,
      'RELEASE_APPROVED',
      {
        version: release.version,
        approvalCount: release.approvals.length,
        requiredApprovals: required,
        newStatus: release.status,
      },
      { appId: release.appId, releaseId: release.id },
    );

    return release;
  }

  async markHotfixMerged(
    releaseId: string,
    hotfixReleaseId: string,
    ctx: ActorContext,
  ): Promise<Release> {
    const release = await this.getReleaseByIdOrThrow(releaseId);
    if (!release.mergedHotfixIds.includes(hotfixReleaseId)) {
      release.mergedHotfixIds.push(hotfixReleaseId);
    }
    release.missingHotfixIds = release.missingHotfixIds.filter((id) => id !== hotfixReleaseId);
    release.updatedAt = new Date().toISOString();
    await this.repo.saveRelease(release);

    await this.appendAudit(
      ctx,
      'HOTFIX_CARRY_FORWARD_VERIFIED',
      { version: release.version, mergedHotfixId: hotfixReleaseId },
      { appId: release.appId, releaseId: release.id },
    );
    return release;
  }

  /**
   * "Build Once, Promote Everywhere":
   * Promotes an exact immutable build snapshot through DEV -> TEST -> STAGING -> PROD.
   * Promoting to PROD enforces:
   *   1. Hotfix Carry-Forward Guard
   *   2. Freeze Window Guard
   *   3. Two-Key Approval Policy
   *   4. Anti-Downgrade Security Floor
   *   5. Ed25519 Release Passport signing
   */
  async promoteBuild(
    releaseId: string,
    input: {
      buildNumber: number;
      targetStage?: Stage;
      breakGlassReason?: string;
      nowOverride?: Date;
    },
    ctx: ActorContext,
  ): Promise<Release> {
    const release = await this.getReleaseByIdOrThrow(releaseId);
    if (release.status === 'PUBLISHED' || release.status === 'YANKED') {
      throw new VeriMintError(
        `Release ${release.version} is already ${release.status} and cannot be promoted.`,
        409,
        'RELEASE_IMMUTABLE',
      );
    }
    await this.assertNotSuperseded(release);

    const build = release.builds.find((b) => b.buildNumber === input.buildNumber);
    if (!build) {
      throw new VeriMintError(
        `Build #${input.buildNumber} not found on release ${release.version}.`,
        404,
        'BUILD_NOT_FOUND',
      );
    }

    const nextStage = input.targetStage ?? 'PROD';
    if (!nextStage) {
      throw new VeriMintError('Build is already in PROD.', 400, 'ALREADY_PROD');
    }

    if (STAGE_ORDER[nextStage] <= STAGE_ORDER[build.stage]) {
      throw new VeriMintError(
        `Cannot promote backward from ${build.stage} to ${nextStage}.`,
        400,
        'INVALID_STAGE_TRANSITION',
      );
    }

    const app = await this.getAppBySlugOrThrow(release.appSlug);
    const nowDate = input.nowOverride ?? new Date();
    const now = nowDate.toISOString();

    if (nextStage === 'PROD') {
      // 0. Role check: PROD promotion requires RELEASE_MANAGER or ADMIN
      if (ctx.role !== 'RELEASE_MANAGER' && ctx.role !== 'ADMIN') {
        throw new VeriMintError(
          `Role "${ctx.role}" cannot promote releases to PROD. Required: RELEASE_MANAGER or ADMIN.`,
          403,
          'PROD_PROMOTION_FORBIDDEN',
        );
      }

      // 1. Hotfix Carry-Forward Guard
      if (release.missingHotfixIds.length > 0) {
        const missingReleases = await Promise.all(
          release.missingHotfixIds.map((id) => this.repo.getReleaseById(id)),
        );
        const missingVersions = missingReleases
          .filter((r): r is Release => Boolean(r))
          .map((r) => r.version);
        throw new VeriMintError(
          `Hotfix Carry-Forward Guard blocked PROD promotion: release ${release.version} is missing live production hotfix(es): ${missingVersions.join(', ')}.`,
          409,
          'HOTFIX_CARRY_FORWARD_BLOCKED',
          { missingHotfixIds: release.missingHotfixIds, missingVersions },
        );
      }

      // 2. Freeze Window Guard
      const activeFreeze = this.checkActiveFreezeWindow(app, release.releaseType, nowDate);
      if (activeFreeze && !input.breakGlassReason) {
        throw new VeriMintError(
          `Freeze Window "${activeFreeze.name}" blocks ${release.releaseType} releases to PROD right now. Use an emergency SECURITY release or provide a breakGlassReason.`,
          423,
          'FREEZE_WINDOW_ACTIVE',
          { freezeWindow: activeFreeze },
        );
      }

      // 3. Required Approvals Guard (1 approval is sufficient for ADMIN; default policy is 1)
      const configuredRequired = app.requiredApprovals[release.releaseType] ?? 1;
      const requiredApprovals = ctx.role === 'ADMIN' ? Math.min(configuredRequired, 1) : configuredRequired;
      if (release.approvals.length < requiredApprovals) {
        throw new VeriMintError(
          `Release ${release.version} (${release.releaseType}) requires ${requiredApprovals} approval(s), but only has ${release.approvals.length}.`,
          403,
          'INSUFFICIENT_APPROVALS',
          { requiredApprovals, currentApprovals: release.approvals.length },
        );
      }

      // 4. Anti-Downgrade Security Floor Guard
      if (
        app.minSafeVersionCode > 0 &&
        release.versionCode < app.minSafeVersionCode &&
        !input.breakGlassReason
      ) {
        throw new VeriMintError(
          `Anti-Downgrade Guard: cannot publish ${release.version} below security floor ${app.minSafeVersion}.`,
          409,
          'SECURITY_FLOOR_VIOLATION',
        );
      }
    }

    const fromStage = build.stage;
    build.stage = nextStage;
    build.promotedHistory.push({
      from: fromStage,
      to: nextStage,
      by: ctx.actor,
      at: now,
    });

    if (STAGE_ORDER[nextStage] > STAGE_ORDER[release.currentStage]) {
      release.currentStage = nextStage;
    }

    if (nextStage === 'PROD') {
      build.status = 'PROMOTED';
      // Supersede all other unpromoted dev/test snapshots under this version
      for (const other of release.builds) {
        if (other.buildNumber !== build.buildNumber && other.status === 'ACTIVE') {
          other.status = 'SUPERSEDED';
        }
      }

      release.status = 'PUBLISHED';
      release.promotedBuildNumber = build.buildNumber;
      release.publishedAt = now;

      // Sign immutable Ed25519 Release Passport
      release.passport = signReleasePassport(
        {
          issuerDid: this.signingKeys.issuerDid,
          keyId: this.signingKeys.keyId,
          releaseId: release.id,
          appId: app.id,
          appSlug: app.slug,
          version: release.version,
          versionCode: release.versionCode,
          buildNumber: build.buildNumber,
          releaseType: release.releaseType,
          stage: 'PROD',
          artifactSha256: build.artifactSha256,
          issuedAt: now,
        },
        this.signingKeys,
      );

      // Update Security Floor if flagged
      if (release.isSecurityFloor && release.versionCode > app.minSafeVersionCode) {
        app.minSafeVersionCode = release.versionCode;
        app.minSafeVersion = release.version;
        app.updatedAt = now;
        await this.repo.saveApp(app);
      }

      // If this newly published release is a SECURITY patch, automatically flag any newer
      // unreleased branches on this app with missingHotfixIds!
      if (release.releaseType === 'SECURITY') {
        const allAppReleases = await this.repo.listReleases(app.id);
        for (const candidate of allAppReleases) {
          if (
            candidate.id !== release.id &&
            candidate.status !== 'PUBLISHED' &&
            candidate.status !== 'YANKED' &&
            candidate.versionCode > release.versionCode &&
            !candidate.mergedHotfixIds.includes(release.id) &&
            !candidate.missingHotfixIds.includes(release.id)
          ) {
            candidate.missingHotfixIds.push(release.id);
            candidate.updatedAt = now;
            await this.repo.saveRelease(candidate);
          }
        }
      }
    }

    release.updatedAt = now;
    await this.repo.saveRelease(release);

    await this.appendAudit(
      ctx,
      nextStage === 'PROD' ? 'RELEASE_PUBLISHED_PROD' : 'BUILD_PROMOTED',
      {
        version: release.version,
        buildNumber: build.buildNumber,
        fromStage,
        toStage: nextStage,
        breakGlassReason: input.breakGlassReason,
        passportSigned: Boolean(release.passport),
      },
      { appId: release.appId, releaseId: release.id },
    );

    return release;
  }

  async yankRelease(
    releaseId: string,
    input: { reason: string; replacementVersion?: string },
    ctx: ActorContext,
  ): Promise<Release> {
    const release = await this.getReleaseByIdOrThrow(releaseId);
    if (release.status !== 'PUBLISHED') {
      throw new VeriMintError(
        'Only PUBLISHED releases can be yanked.',
        400,
        'INVALID_YANK_STATE',
      );
    }

    if (input.replacementVersion) {
      parseVersion(input.replacementVersion);
    }

    release.status = 'YANKED';
    release.yankReason = input.reason.trim();
    release.yankedReplacementVersion = input.replacementVersion;
    release.updatedAt = new Date().toISOString();
    await this.repo.saveRelease(release);

    await this.appendAudit(
      ctx,
      'RELEASE_YANKED',
      {
        version: release.version,
        reason: release.yankReason,
        replacementVersion: release.yankedReplacementVersion,
      },
      { appId: release.appId, releaseId: release.id },
    );

    return release;
  }

  // ---------------------------------------------------------------------------
  // Client Update Policy Check (Anti-Downgrade Floor + Stage Isolation)
  // ---------------------------------------------------------------------------

  async getLatestByStage(appSlug: string) {
    const cleanSlug = sanitizeSlug(appSlug);
    const environment = (process.env.STAGE || process.env.NODE_ENV || 'local').trim().toLowerCase();
    const app = await this.repo.getAppBySlug(cleanSlug);
    if (!app) {
      return {
        registered: false,
        environment,
        appSlug: cleanSlug,
        minSafeVersion: '0.0.0',
        minSafeVersionCode: 0,
        draft: null,
        published: null,
        stages: { DEV: null, TEST: null, STAGING: null, PROD: null },
      };
    }

    const toSummary = (rel: Release | null) =>
      rel
        ? {
            releaseId: rel.id,
            version: rel.version,
            versionCode: rel.versionCode,
            releaseType: rel.releaseType,
            status: rel.status,
            promotedBuildNumber: rel.promotedBuildNumber,
            publishedAt: rel.publishedAt ?? null,
            passport: rel.passport,
          }
        : null;

    const releases = await this.repo.listReleases(app.id);
    const latestPublished = releases.find((r) => r.status === 'PUBLISHED') ?? null;
    const latestDraft =
      releases.find((r) => r.status !== 'PUBLISHED' && r.status !== 'YANKED') ?? null;

    const stages: Stage[] = ['DEV', 'TEST', 'STAGING', 'PROD'];
    const entries = await Promise.all(
      stages.map(async (stage) => {
        const rel = await this.getActiveVersionForStage(app.id, stage);
        return [stage, toSummary(rel)] as const;
      }),
    );

    return {
      registered: true,
      environment,
      appId: app.id,
      appSlug: app.slug,
      name: app.name,
      kind: app.kind,
      minSafeVersion: app.minSafeVersion,
      minSafeVersionCode: app.minSafeVersionCode,
      draft: toSummary(latestDraft),
      published: toSummary(latestPublished),
      stages: Object.fromEntries(entries),
    };
  }

  async checkUpdate(appSlug: string, currentVersion: string, stage: Stage = 'PROD') {
    const app = await this.getAppBySlugOrThrow(appSlug);
    const parsedCurrent = parseVersion(currentVersion);
    const releases = await this.repo.listReleases(app.id);

    const currentRecord = releases.find((r) => r.versionCode === parsedCurrent.versionCode);

    // Stage-isolated latest release
    const eligible = releases.filter((r) => {
      if (r.status === 'YANKED') return false;
      if (stage === 'PROD') return r.status === 'PUBLISHED';
      return STAGE_ORDER[r.currentStage] >= STAGE_ORDER[stage];
    });

    const latest = eligible[0] ?? null;
    if (!latest) {
      return {
        appSlug: app.slug,
        stage,
        currentVersion: parsedCurrent.version,
        status: 'UP_TO_DATE' as const,
        latestVersion: null,
        minSafeVersion: app.minSafeVersion,
      };
    }

    const isYanked = currentRecord?.status === 'YANKED';
    const belowSecurityFloor =
      stage === 'PROD' &&
      app.minSafeVersionCode > 0 &&
      parsedCurrent.versionCode < app.minSafeVersionCode;

    if (isYanked || belowSecurityFloor) {
      return {
        appSlug: app.slug,
        stage,
        currentVersion: parsedCurrent.version,
        status: 'FORCE_UPDATE' as const,
        reason: isYanked
          ? `Version ${parsedCurrent.version} has been yanked: ${currentRecord?.yankReason ?? 'security/stability revocation'}`
          : `Version ${parsedCurrent.version} is below the mandatory security floor (${app.minSafeVersion}).`,
        latestVersion: latest.version,
        latestVersionCode: latest.versionCode,
        minSafeVersion: app.minSafeVersion,
        passport: latest.passport,
      };
    }

    if (compareVersions(parsedCurrent.versionCode, latest.versionCode) < 0) {
      return {
        appSlug: app.slug,
        stage,
        currentVersion: parsedCurrent.version,
        status: 'OPTIONAL_UPDATE' as const,
        latestVersion: latest.version,
        latestVersionCode: latest.versionCode,
        minSafeVersion: app.minSafeVersion,
        passport: latest.passport,
      };
    }

    return {
      appSlug: app.slug,
      stage,
      currentVersion: parsedCurrent.version,
      status: 'UP_TO_DATE' as const,
      latestVersion: latest.version,
      latestVersionCode: latest.versionCode,
      minSafeVersion: app.minSafeVersion,
      passport: latest.passport,
    };
  }

  // ---------------------------------------------------------------------------
  // Compatibility Matrix + Blast-Radius "What-If" Simulator
  // ---------------------------------------------------------------------------

  async listCompatibilityRules(): Promise<CompatibilityRule[]> {
    return this.repo.listRules();
  }

  async createCompatibilityRule(
    input: {
      sourceAppSlug: string;
      sourceMinVersion: string;
      sourceMaxVersion: string;
      targetAppSlug: string;
      targetMinVersion: string;
      targetMaxVersion: string;
      description?: string;
    },
    ctx: ActorContext,
  ): Promise<CompatibilityRule> {
    const sourceApp = await this.getAppBySlugOrThrow(input.sourceAppSlug);
    const targetApp = await this.getAppBySlugOrThrow(input.targetAppSlug);

    const sMin = parseVersion(input.sourceMinVersion);
    const sMax = parseVersion(input.sourceMaxVersion);
    const tMin = parseVersion(input.targetMinVersion);
    const tMax = parseVersion(input.targetMaxVersion);

    if (sMin.versionCode > sMax.versionCode || tMin.versionCode > tMax.versionCode) {
      throw new VeriMintError(
        'minVersion must be <= maxVersion for both source and target.',
        400,
        'INVALID_RANGE',
      );
    }

    const rule: CompatibilityRule = {
      id: generateOpaqueId('rule'),
      sourceAppId: sourceApp.id,
      sourceAppSlug: sourceApp.slug,
      sourceMinVersion: sMin.version,
      sourceMinCode: sMin.versionCode,
      sourceMaxVersion: sMax.version,
      sourceMaxCode: sMax.versionCode,
      targetAppId: targetApp.id,
      targetAppSlug: targetApp.slug,
      targetMinVersion: tMin.version,
      targetMinCode: tMin.versionCode,
      targetMaxVersion: tMax.version,
      targetMaxCode: tMax.versionCode,
      description:
        input.description?.trim() ||
        `${sourceApp.slug} (${sMin.version}–${sMax.version}) requires ${targetApp.slug} (${tMin.version}–${tMax.version})`,
      createdAt: new Date().toISOString(),
    };

    await this.repo.saveRule(rule);
    await this.appendAudit(ctx, 'COMPATIBILITY_RULE_CREATED', {
      ruleId: rule.id,
      source: rule.sourceAppSlug,
      target: rule.targetAppSlug,
    });
    return rule;
  }

  async deleteCompatibilityRule(ruleId: string, ctx: ActorContext): Promise<void> {
    const deleted = await this.repo.deleteRule(ruleId);
    if (!deleted) {
      throw new VeriMintError(`Rule "${ruleId}" not found.`, 404, 'RULE_NOT_FOUND');
    }
    await this.appendAudit(ctx, 'COMPATIBILITY_RULE_DELETED', { ruleId });
  }

  private async getActiveVersionForStage(appId: string, stage: Stage): Promise<Release | null> {
    const releases = await this.repo.listReleases(appId);
    const eligible = releases.filter((r) => {
      if (r.status === 'YANKED') return false;
      if (stage === 'PROD') return r.status === 'PUBLISHED';
      return STAGE_ORDER[r.currentStage] >= STAGE_ORDER[stage];
    });
    return eligible[0] ?? null;
  }

  /**
   * Direct UI <-> API pair validation (used by /about handshakes and CI pre-deploy gates).
   */
  async validatePairCompatibility(
    sourceAppSlug: string,
    sourceVersion: string,
    targetAppSlug: string,
    targetVersion: string,
  ) {
    const sourceApp = await this.getAppBySlugOrThrow(sourceAppSlug);
    const targetApp = await this.getAppBySlugOrThrow(targetAppSlug);
    const sParsed = parseVersion(sourceVersion);
    const tParsed = parseVersion(targetVersion);

    const rules = (await this.repo.listRules()).filter(
      (r) =>
        r.sourceAppId === sourceApp.id &&
        r.targetAppId === targetApp.id &&
        isVersionInRange(sParsed.versionCode, r.sourceMinCode, r.sourceMaxCode),
    );

    if (rules.length === 0) {
      return {
        compatible: true,
        matchedRules: 0,
        message: 'No restrictive compatibility rules apply to this version pair.',
      };
    }

    const failed = rules.filter(
      (r) => !isVersionInRange(tParsed.versionCode, r.targetMinCode, r.targetMaxCode),
    );

    if (failed.length > 0) {
      return {
        compatible: false,
        matchedRules: rules.length,
        violations: failed.map((r) => ({
          ruleId: r.id,
          expectedRange: `${r.targetMinVersion} - ${r.targetMaxVersion}`,
          actualTargetVersion: tParsed.version,
          description: r.description,
        })),
        message: `Incompatible: ${sourceApp.slug} ${sParsed.version} cannot run with ${targetApp.slug} ${tParsed.version}.`,
      };
    }

    return {
      compatible: true,
      matchedRules: rules.length,
      message: `${sourceApp.slug} ${sParsed.version} is verified compatible with ${targetApp.slug} ${tParsed.version}.`,
    };
  }

  /**
   * Blast-Radius "What-If" Simulator:
   * Predicts exact breakage across all dependent apps before promoting a version to a stage.
   */
  async simulateBlastRadius(appSlug: string, candidateVersion: string, stage: Stage = 'PROD') {
    const app = await this.getAppBySlugOrThrow(appSlug);
    const candidate = parseVersion(candidateVersion);
    const rules = await this.repo.listRules();
    const impacts: Array<{
      direction: 'OUTBOUND_DEPENDENCY' | 'INBOUND_DEPENDENT';
      peerAppSlug: string;
      peerActiveVersion: string | null;
      status: 'SAFE' | 'BREAKING' | 'NO_ACTIVE_PEER';
      ruleDescription: string;
      requiredRange: string;
    }> = [];

    for (const rule of rules) {
      // Case 1: This app depends on targetApp
      if (
        rule.sourceAppId === app.id &&
        isVersionInRange(candidate.versionCode, rule.sourceMinCode, rule.sourceMaxCode)
      ) {
        const peer = await this.getActiveVersionForStage(rule.targetAppId, stage);
        if (!peer) {
          impacts.push({
            direction: 'OUTBOUND_DEPENDENCY',
            peerAppSlug: rule.targetAppSlug,
            peerActiveVersion: null,
            status: 'NO_ACTIVE_PEER',
            ruleDescription: rule.description,
            requiredRange: `${rule.targetMinVersion} – ${rule.targetMaxVersion}`,
          });
        } else {
          const ok = isVersionInRange(peer.versionCode, rule.targetMinCode, rule.targetMaxCode);
          impacts.push({
            direction: 'OUTBOUND_DEPENDENCY',
            peerAppSlug: rule.targetAppSlug,
            peerActiveVersion: peer.version,
            status: ok ? 'SAFE' : 'BREAKING',
            ruleDescription: rule.description,
            requiredRange: `${rule.targetMinVersion} – ${rule.targetMaxVersion}`,
          });
        }
      }

      // Case 2: Another app (e.g. UI) depends on this app (e.g. API)
      if (rule.targetAppId === app.id) {
        const peer = await this.getActiveVersionForStage(rule.sourceAppId, stage);
        if (peer && isVersionInRange(peer.versionCode, rule.sourceMinCode, rule.sourceMaxCode)) {
          const ok = isVersionInRange(
            candidate.versionCode,
            rule.targetMinCode,
            rule.targetMaxCode,
          );
          impacts.push({
            direction: 'INBOUND_DEPENDENT',
            peerAppSlug: rule.sourceAppSlug,
            peerActiveVersion: peer.version,
            status: ok ? 'SAFE' : 'BREAKING',
            ruleDescription: rule.description,
            requiredRange: `${rule.targetMinVersion} – ${rule.targetMaxVersion}`,
          });
        }
      }
    }

    const breakingCount = impacts.filter((i) => i.status === 'BREAKING').length;
    return {
      appSlug: app.slug,
      candidateVersion: candidate.version,
      candidateVersionCode: candidate.versionCode,
      stage,
      safeToDeploy: breakingCount === 0,
      breakingCount,
      checkedRules: impacts.length,
      impacts,
    };
  }

  // ---------------------------------------------------------------------------
  // /about Drift & Ghost-Deploy Radar + Passport Verification
  // ---------------------------------------------------------------------------

  verifyPassport(passport: ReleasePassport) {
    return verifyReleasePassport(passport, this.signingKeys.publicKeyPem);
  }

  /**
   * Verifies a live or submitted /about payload from any UI/API app against the
   * official VeriMint ledger and Ed25519 signature.
   */
  async auditAboutPayload(input: {
    appSlug: string;
    stage: Stage;
    reportedVersion: string;
    reportedBuildNumber?: number;
    passport?: ReleasePassport | null;
    useLedgerPassport?: boolean;
  }) {
    const app = await this.getAppBySlugOrThrow(input.appSlug);
    const reported = parseVersion(input.reportedVersion);
    const expected = await this.getActiveVersionForStage(app.id, input.stage);
    const allReleases = await this.repo.listReleases(app.id);
    const matchingLedgerRelease = allReleases.find(
      (r) => r.versionCode === reported.versionCode,
    );
    const resolvedPassport =
      input.passport ?? (input.useLedgerPassport ? (matchingLedgerRelease?.passport ?? null) : null);

    const findings: Array<{ severity: 'OK' | 'WARN' | 'CRITICAL'; code: string; message: string }> =
      [];

    if (!matchingLedgerRelease) {
      findings.push({
        severity: 'CRITICAL',
        code: 'GHOST_DEPLOY',
        message: `Ghost Deploy detected: version ${reported.version} was never minted in VeriMint for ${app.slug}.`,
      });
    } else if (matchingLedgerRelease.status === 'YANKED') {
      findings.push({
        severity: 'CRITICAL',
        code: 'YANKED_VERSION_LIVE',
        message: `Revoked version ${reported.version} is still running in ${input.stage} (reason: ${matchingLedgerRelease.yankReason}).`,
      });
    }

    if (expected && expected.versionCode !== reported.versionCode) {
      findings.push({
        severity: 'WARN',
        code: 'VERSION_DRIFT',
        message: `Deployment drift in ${input.stage}: expected ${expected.version}, but /about reported ${reported.version}.`,
      });
    }

    if (resolvedPassport) {
      const sigCheck = this.verifyPassport(resolvedPassport);
      if (!sigCheck.valid) {
        findings.push({
          severity: 'CRITICAL',
          code: 'TAMPERED_PASSPORT',
          message: `Release Passport Ed25519 signature failed: ${sigCheck.reason}`,
        });
      } else if (resolvedPassport.versionCode !== reported.versionCode) {
        findings.push({
          severity: 'CRITICAL',
          code: 'PASSPORT_MISMATCH',
          message: `Passport version (${resolvedPassport.version}) does not match reported /about version (${reported.version}).`,
        });
      }
    } else if (input.stage === 'PROD') {
      findings.push({
        severity: 'WARN',
        code: 'UNSIGNED_PROD_ABOUT',
        message: 'PROD /about payload does not include a signed Release Passport.',
      });
    }

    if (findings.length === 0) {
      findings.push({
        severity: 'OK',
        code: 'VERIFIED',
        message: `${app.slug} ${reported.version} in ${input.stage} matches the VeriMint ledger and passed cryptographic verification.`,
      });
    }

    const overallStatus = findings.some((f) => f.severity === 'CRITICAL')
      ? 'CRITICAL'
      : findings.some((f) => f.severity === 'WARN')
        ? 'DRIFT'
        : 'VERIFIED';

    return {
      appSlug: app.slug,
      stage: input.stage,
      reportedVersion: reported.version,
      expectedVersion: expected?.version ?? null,
      overallStatus,
      findings,
    };
  }

  /**
   * Live-polls configured /about URLs for registered apps in a stage.
   */
  async scanLiveAboutEndpoints(stage: Stage = 'PROD') {
    const apps = await this.repo.listApps();
    const results = [];

    for (const app of apps) {
      const url = app.aboutUrls[stage];
      if (!url) continue;

      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
        if (!res.ok) {
          results.push({
            appSlug: app.slug,
            stage,
            url,
            overallStatus: 'UNREACHABLE',
            findings: [
              {
                severity: 'CRITICAL',
                code: 'HTTP_ERROR',
                message: `GET ${url} returned HTTP ${res.status}`,
              },
            ],
          });
          continue;
        }
        const body = (await res.json()) as {
          version?: string;
          buildNumber?: number;
          passport?: ReleasePassport | null;
        };
        if (!body.version) {
          results.push({
            appSlug: app.slug,
            stage,
            url,
            overallStatus: 'CRITICAL',
            findings: [
              {
                severity: 'CRITICAL',
                code: 'MISSING_VERSION_FIELD',
                message: `/about response at ${url} did not contain a "version" field.`,
              },
            ],
          });
          continue;
        }
        const audit = await this.auditAboutPayload({
          appSlug: app.slug,
          stage,
          reportedVersion: body.version,
          reportedBuildNumber: body.buildNumber,
          passport: body.passport ?? null,
        });
        results.push({ ...audit, url });
      } catch (err) {
        results.push({
          appSlug: app.slug,
          stage,
          url,
          overallStatus: 'UNREACHABLE',
          findings: [
            {
              severity: 'WARN',
              code: 'FETCH_FAILED',
              message: err instanceof Error ? err.message : 'Unable to reach /about URL',
            },
          ],
        });
      }
    }

    return results;
  }

  // ---------------------------------------------------------------------------
  // Audit Ledger & Scoped API Keys
  // ---------------------------------------------------------------------------

  async getAuditLedger() {
    const entries = await this.repo.listAuditLogs();
    const integrity = verifyAuditChain(entries);
    return {
      integrity,
      entries: [...entries].reverse(),
    };
  }

  async listApiKeys(): Promise<Omit<ApiKeyRecord, 'keyHash'>[]> {
    const keys = await this.repo.listApiKeys();
    return keys.map(({ keyHash: _, ...rest }) => rest);
  }

  async createApiKey(
    input: {
      name: string;
      appSlug?: string | null;
      scopes: ApiKeyScope[];
      role: UserRole;
      expiresInDays?: number;
    },
    ctx: ActorContext,
  ): Promise<{ record: Omit<ApiKeyRecord, 'keyHash'>; rawKey: string }> {
    let appId: string | null = null;
    if (input.appSlug) {
      const app = await this.getAppBySlugOrThrow(input.appSlug);
      appId = app.id;
    }
    const { rawKey, prefix, keyHash } = generateApiKeyToken();
    const now = new Date();
    const expiresAt = input.expiresInDays
      ? new Date(now.getTime() + input.expiresInDays * 86_400_000).toISOString()
      : undefined;

    const record: ApiKeyRecord = {
      id: generateOpaqueId('key'),
      name: input.name.trim(),
      appId,
      prefix,
      keyHash,
      scopes: input.scopes,
      role: input.role,
      createdBy: ctx.actor,
      createdAt: now.toISOString(),
      expiresAt,
      revoked: false,
    };

    await this.repo.saveApiKey(record);
    await this.appendAudit(
      ctx,
      'API_KEY_CREATED',
      { keyId: record.id, name: record.name, scopes: record.scopes, role: record.role },
      appId ? { appId } : undefined,
    );

    const { keyHash: _, ...safe } = record;
    return { record: safe, rawKey };
  }

  async revokeApiKey(keyId: string, ctx: ActorContext): Promise<void> {
    const keys = await this.repo.listApiKeys();
    const target = keys.find((k) => k.id === keyId);
    if (!target) {
      throw new VeriMintError(`API key "${keyId}" not found.`, 404, 'API_KEY_NOT_FOUND');
    }
    target.revoked = true;
    await this.repo.saveApiKey(target);
    await this.appendAudit(ctx, 'API_KEY_REVOKED', { keyId: target.id, name: target.name });
  }

  async authenticateApiKey(keyHash: string): Promise<ApiKeyRecord | null> {
    const record = await this.repo.getApiKeyByHash(keyHash);
    if (!record || record.revoked) return null;
    if (record.expiresAt && new Date(record.expiresAt).getTime() < Date.now()) {
      return null;
    }
    return record;
  }
}
