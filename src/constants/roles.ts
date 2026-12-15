import type { ApiKeyScope, Application, ReleaseStatus, ReleaseType, Stage, UserRole } from '../types/models'

export type Permission =
  | 'apps:read'
  | 'apps:create'
  | 'apps:about-urls'
  | 'freeze:manage'
  | 'releases:read'
  | 'releases:mint'
  | 'builds:push'
  | 'releases:approve'
  | 'releases:promote:nonprod'
  | 'releases:promote:prod'
  | 'releases:merge-hotfix'
  | 'releases:yank'
  | 'compatibility:read'
  | 'compatibility:write'
  | 'about:audit'
  | 'audit:read'
  | 'apikeys:read'
  | 'apikeys:manage'

export interface PermissionDefinition {
  id: Permission
  label: string
}

export interface RoleDefinition {
  role: UserRole
  label: string
  description: string
  canWrite: boolean
  permissions: Permission[]
  defaultApiScopes: ApiKeyScope[]
}

export interface ApiScopeDefinition {
  scope: ApiKeyScope
  description: string
}

export interface ApiCatalogRecipe {
  id: string
  format: 'curl' | 'powershell' | 'gha'
  title: string
  scope: string
  template: string
}

export interface ApiTesterEndpoint {
  id: string
  method: string
  path: string
  label: string
  requiresApp: boolean
  requiresVersion: boolean
}

export interface SystemMetadata {
  roles: RoleDefinition[]
  permissions: PermissionDefinition[]
  scopes: ApiScopeDefinition[]
  stages: Stage[]
  releaseTypes: Array<{ id: ReleaseType; label: string }>
  appKinds: Array<Application['kind']>
  releaseStatuses: ReleaseStatus[]
  testerEndpoints: ApiTesterEndpoint[]
  apiRecipes: ApiCatalogRecipe[]
}

export const INITIAL_PERMISSION_DEFINITIONS: PermissionDefinition[] = [
  { id: 'apps:create', label: 'Register Applications' },
  { id: 'releases:mint', label: 'Mint Pure-Numeric Versions' },
  { id: 'builds:push', label: 'Push DEV Build Snapshots' },
  { id: 'releases:approve', label: 'Approve Releases (Two-Key)' },
  { id: 'releases:promote:nonprod', label: 'Promote DEV → TEST → STAGING' },
  { id: 'releases:promote:prod', label: 'Publish to PROD & Sign Passport' },
  { id: 'releases:merge-hotfix', label: 'Verify Hotfix Carry-Forward' },
  { id: 'releases:yank', label: 'Yank Published Releases' },
  { id: 'compatibility:write', label: 'Manage Compatibility Rules' },
  { id: 'freeze:manage', label: 'Toggle Production Freeze Windows' },
  { id: 'apikeys:manage', label: 'Provision & Revoke CI/CD API Keys' },
]

export const ROLE_DEFINITIONS: RoleDefinition[] = [
  {
    role: 'VIEWER',
    label: 'Viewer',
    description: 'Read-only visibility into applications, release lineage, compatibility matrix, and audit ledger.',
    canWrite: false,
    permissions: ['apps:read', 'releases:read', 'compatibility:read', 'about:audit', 'audit:read'],
    defaultApiScopes: ['release:validate', 'about:audit'],
  },
  {
    role: 'DEVELOPER',
    label: 'Developer',
    description: 'Mints pure-numeric versions, pushes immutable DEV snapshots, verifies hotfix merges, and manages compatibility rules.',
    canWrite: true,
    permissions: [
      'apps:read',
      'apps:about-urls',
      'releases:read',
      'releases:mint',
      'builds:push',
      'releases:merge-hotfix',
      'compatibility:read',
      'compatibility:write',
      'about:audit',
      'audit:read',
    ],
    defaultApiScopes: ['release:mint', 'build:push', 'release:validate', 'about:audit'],
  },
  {
    role: 'QA',
    label: 'QA Engineer',
    description: 'Approves releases, promotes snapshots through DEV → TEST → STAGING, and audits /about payloads.',
    canWrite: true,
    permissions: [
      'apps:read',
      'releases:read',
      'releases:mint',
      'builds:push',
      'releases:approve',
      'releases:promote:nonprod',
      'releases:merge-hotfix',
      'compatibility:read',
      'about:audit',
      'audit:read',
    ],
    defaultApiScopes: ['build:push', 'release:promote', 'release:validate', 'about:audit'],
  },
  {
    role: 'RELEASE_MANAGER',
    label: 'Release Manager',
    description: 'Registers apps, governs freeze windows, approves & publishes releases to PROD, yanks faulty builds, and audits CI keys.',
    canWrite: true,
    permissions: [
      'apps:read',
      'apps:create',
      'apps:about-urls',
      'freeze:manage',
      'releases:read',
      'releases:mint',
      'builds:push',
      'releases:approve',
      'releases:promote:nonprod',
      'releases:promote:prod',
      'releases:merge-hotfix',
      'releases:yank',
      'compatibility:read',
      'compatibility:write',
      'about:audit',
      'audit:read',
      'apikeys:read',
    ],
    defaultApiScopes: ['release:mint', 'build:push', 'release:promote', 'release:validate', 'about:audit'],
  },
  {
    role: 'ADMIN',
    label: 'Administrator',
    description: 'Full control plane administration including scoped CI/CD API key provisioning, revocation, and emergency break-glass.',
    canWrite: true,
    permissions: [
      'apps:read',
      'apps:create',
      'apps:about-urls',
      'freeze:manage',
      'releases:read',
      'releases:mint',
      'builds:push',
      'releases:approve',
      'releases:promote:nonprod',
      'releases:promote:prod',
      'releases:merge-hotfix',
      'releases:yank',
      'compatibility:read',
      'compatibility:write',
      'about:audit',
      'audit:read',
      'apikeys:read',
      'apikeys:manage',
    ],
    defaultApiScopes: ['admin:*'],
  },
]

export const ALL_API_KEY_SCOPES: ApiScopeDefinition[] = [
  { scope: 'release:mint', description: 'Mint new pure-numeric release versions via CI/API' },
  { scope: 'build:push', description: 'Push immutable DEV build snapshots & mark hotfix merges' },
  { scope: 'release:promote', description: 'Approve, promote across stages, and yank releases' },
  { scope: 'release:validate', description: 'Manage compatibility rules & run blast-radius checks' },
  { scope: 'about:audit', description: 'Run /about drift radar audits and live endpoint scans' },
  { scope: 'admin:*', description: 'Full administrative API access (apps, freeze windows, keys)' },
]

export const INITIAL_SYSTEM_METADATA: SystemMetadata = {
  roles: ROLE_DEFINITIONS,
  permissions: INITIAL_PERMISSION_DEFINITIONS,
  scopes: ALL_API_KEY_SCOPES,
  stages: ['DEV', 'TEST', 'STAGING', 'PROD'],
  releaseTypes: [
    { id: 'GENERAL', label: 'GENERAL (X.0.0.0)' },
    { id: 'FIXPACK', label: 'FIXPACK (x.X.0.0)' },
    { id: 'PATCH', label: 'PATCH (x.x.X.0)' },
    { id: 'HOTFIX', label: 'HOTFIX (x.x.x.X)' },
  ],
  appKinds: ['API', 'UI', 'MOBILE', 'WORKER', 'LIBRARY'],
  releaseStatuses: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED', 'YANKED'],
  testerEndpoints: [
    {
      id: 'latest',
      method: 'GET',
      path: '/api/v1/apps/:slug/latest',
      label: 'GET /api/v1/apps/:slug/latest',
      requiresApp: true,
      requiresVersion: false,
    },
    {
      id: 'check-update',
      method: 'GET',
      path: '/api/v1/apps/:slug/check-update',
      label: 'GET /api/v1/apps/:slug/check-update',
      requiresApp: true,
      requiresVersion: true,
    },
    {
      id: 'about',
      method: 'GET',
      path: '/about',
      label: 'GET /about',
      requiresApp: false,
      requiresVersion: false,
    },
  ],
  apiRecipes: [
    {
      id: 'mint-curl',
      format: 'curl',
      title: '1. Mint Next Pure-Numeric Version (Idempotent CI Step)',
      scope: 'Scope: release:mint · Role: DEVELOPER+',
      template:
        'curl -sS -X POST "{{BASE}}/api/v1/apps/{{APP}}/releases/mint" \\\n  -H "Content-Type: application/json" \\\n  -H "x-api-key: $VERIMINT_API_KEY" \\\n  -H "Idempotency-Key: ci-run-$GITHUB_RUN_ID" \\\n  -d \'{"releaseType":"PATCH","changelog":"Automated CI release","initialBuild":{"gitCommit":"$GITHUB_SHA"}}\'',
    },
    {
      id: 'promote-curl',
      format: 'curl',
      title: '2. Approve & Promote Exact Build Snapshot to PROD',
      scope: 'Scope: release:promote · Role: RELEASE_MANAGER+',
      template:
        'curl -sS -X POST "{{BASE}}/api/v1/releases/<RELEASE_ID>/approve" \\\n  -H "Content-Type: application/json" \\\n  -H "x-api-key: $VERIMINT_API_KEY" \\\n  -d \'{"comment":"CI checks green"}\'\n\ncurl -sS -X POST "{{BASE}}/api/v1/releases/<RELEASE_ID>/promote" \\\n  -H "Content-Type: application/json" \\\n  -H "x-api-key: $VERIMINT_API_KEY" \\\n  -d \'{"buildNumber":1,"targetStage":"PROD"}\'',
    },
    {
      id: 'latest-curl',
      format: 'curl',
      title: '3. Query Latest Versions by Stage & Client Update Policy',
      scope: 'Public Read-Only — No API Key Required',
      template:
        'curl -sS "{{BASE}}/api/v1/apps/{{APP}}/latest"\n\ncurl -sS "{{BASE}}/api/v1/apps/{{APP}}/check-update?current={{VERSION}}&stage={{STAGE}}"',
    },
    {
      id: 'about-curl',
      format: 'curl',
      title: '4. Audit /about Payload & Fetch DID Document',
      scope: 'Scope: about:audit / Public DID',
      template:
        'curl -sS -X POST "{{BASE}}/api/v1/about/audit" \\\n  -H "Content-Type: application/json" \\\n  -H "x-api-key: $VERIMINT_API_KEY" \\\n  -d \'{"appSlug":"{{APP}}","stage":"{{STAGE}}","reportedVersion":"{{VERSION}}"}\'\n\ncurl -sS "{{BASE}}/.well-known/did.json"',
    },
    {
      id: 'mint-ps',
      format: 'powershell',
      title: '1. Mint Next Pure-Numeric Version (PowerShell)',
      scope: 'Scope: release:mint · Role: DEVELOPER+',
      template:
        '$headers = @{ "x-api-key" = $env:VERIMINT_API_KEY; "Idempotency-Key" = "ci-$((Get-Date).Ticks)" }\n$body = @{ releaseType = "PATCH"; changelog = "CI build"; initialBuild = @{ gitCommit = $env:GITHUB_SHA } } | ConvertTo-Json -Depth 4\nInvoke-RestMethod -Method Post -Uri "{{BASE}}/api/v1/apps/{{APP}}/releases/mint" -Headers $headers -ContentType "application/json" -Body $body',
    },
    {
      id: 'latest-ps',
      format: 'powershell',
      title: '2. Query Latest Versions & Check-Update (PowerShell)',
      scope: 'Public Read-Only',
      template:
        'Invoke-RestMethod "{{BASE}}/api/v1/apps/{{APP}}/latest"\nInvoke-RestMethod "{{BASE}}/api/v1/apps/{{APP}}/check-update?current={{VERSION}}&stage={{STAGE}}"',
    },
    {
      id: 'gha-flow',
      format: 'gha',
      title: 'GitHub Actions — Zero-UI Automated Pure-Numeric Versioning',
      scope: 'Requires VERIMINT_URL & VERIMINT_API_KEY secrets',
      template:
        'name: VeriMint Release Pipeline\non:\n  push:\n    branches: [main]\n\njobs:\n  mint-and-verify:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - name: Mint Pure-Numeric Version\n        id: mint\n        run: |\n          RES=$(curl -sSf -X POST "${{ secrets.VERIMINT_URL }}/api/v1/apps/{{APP}}/releases/mint" \\\n            -H "Content-Type: application/json" \\\n            -H "x-api-key: ${{ secrets.VERIMINT_API_KEY }}" \\\n            -H "Idempotency-Key: gha-${{ github.run_id }}" \\\n            -d \'{"releaseType":"PATCH","initialBuild":{"gitCommit":"\'${{ github.sha }}\'"}}\')\n          echo "version=$(echo $RES | jq -r .version)" >> $GITHUB_OUTPUT\n      - name: Blast-Radius Dry-Run Gate\n        run: |\n          curl -sSf -X POST "${{ secrets.VERIMINT_URL }}/api/v1/compatibility/simulate" \\\n            -H "Content-Type: application/json" \\\n            -H "x-api-key: ${{ secrets.VERIMINT_API_KEY }}" \\\n            -d \'{"appSlug":"{{APP}}","candidateVersion":"\'${{ steps.mint.outputs.version }}\'","stage":"{{STAGE}}"}\' | jq -e \'.safeToDeploy == true\'',
    },
  ],
}
