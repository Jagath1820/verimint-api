#!/usr/bin/env node
/**
 * Registers ode, dwellentix-api, and dwellentix-ui in VeriMint via REST API,
 * configures their /about URLs, and creates their UI <-> API <-> ODE compatibility contracts.
 *
 * Usage:
 *   npm run register:ecosystem
 */
const baseUrl = (process.env.VERIMINT_API_URL || 'http://127.0.0.1:4100').replace(/\/+$/, '')
const apiKey = process.env.VERIMINT_API_KEY || ''

const headers = {
  'Content-Type': 'application/json',
  ...(apiKey ? { 'x-api-key': apiKey } : { 'x-actor': 'ecosystem-setup', 'x-role': 'ADMIN' }),
}

async function post(path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

async function patch(path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

async function main() {
  const apps = [
    {
      slug: 'ode',
      name: 'ODE (Open Delegation Engine)',
      kind: 'API',
      description: 'Cryptographic capability & authorization engine',
      aboutUrls: { DEV: process.env.ODE_ABOUT_URL || 'http://localhost:3003/about' },
      requiredApprovals: { GENERAL: 2, FIXPACK: 2, PATCH: 1, HOTFIX: 1 },
    },
    {
      slug: 'dwellentix-api',
      name: 'Dwellentix API',
      kind: 'API',
      description: 'Dwellentix rent management backend API',
      aboutUrls: { DEV: process.env.DWELLENTIX_API_ABOUT_URL || 'http://localhost:3001/about' },
      requiredApprovals: { GENERAL: 2, FIXPACK: 2, PATCH: 1, HOTFIX: 1 },
    },
    {
      slug: 'dwellentix-ui',
      name: 'Dwellentix UI',
      kind: 'UI',
      description: 'Dwellentix web & mobile React frontend',
      aboutUrls: {},
      requiredApprovals: { GENERAL: 2, FIXPACK: 1, PATCH: 1, HOTFIX: 1 },
    },
  ]

  for (const app of apps) {
    const res = await post('/api/v1/apps', app)
    if (res.ok) {
      console.log(`Registered app: ${app.slug}`)
    } else if (res.status === 409) {
      console.log(`App already exists: ${app.slug} (updating /about URLs)`)
      if (Object.keys(app.aboutUrls).length > 0) {
        await patch(`/api/v1/apps/${encodeURIComponent(app.slug)}/about-urls`, app.aboutUrls)
      }
    } else {
      console.error(`Failed to register ${app.slug}:`, res.data)
      process.exit(1)
    }
  }

  // Register compatibility contracts (idempotently by checking existing rules)
  const existingRulesRes = await fetch(`${baseUrl}/api/v1/compatibility/rules`, { headers })
  const existingRules = existingRulesRes.ok ? await existingRulesRes.json() : []

  const desiredRules = [
    {
      sourceAppSlug: 'dwellentix-ui',
      sourceMinVersion: '4.0.0.0',
      sourceMaxVersion: '4.999.999.999',
      targetAppSlug: 'dwellentix-api',
      targetMinVersion: '4.0.0.0',
      targetMaxVersion: '4.999.999.999',
      description: 'Dwellentix UI 4.x requires Dwellentix API 4.x',
    },
    {
      sourceAppSlug: 'dwellentix-api',
      sourceMinVersion: '4.0.0.0',
      sourceMaxVersion: '4.999.999.999',
      targetAppSlug: 'ode',
      targetMinVersion: '5.0.0.0',
      targetMaxVersion: '5.999.999.999',
      description: 'Dwellentix API 4.x requires ODE 5.x',
    },
  ]

  for (const rule of desiredRules) {
    const exists = existingRules.some(
      (r) => r.sourceAppSlug === rule.sourceAppSlug && r.targetAppSlug === rule.targetAppSlug,
    )
    if (exists) {
      console.log(`Compatibility rule already exists: ${rule.sourceAppSlug} -> ${rule.targetAppSlug}`)
      continue
    }
    const res = await post('/api/v1/compatibility/rules', rule)
    if (res.ok) {
      console.log(`Created compatibility rule: ${rule.sourceAppSlug} -> ${rule.targetAppSlug}`)
    } else {
      console.error(`Failed to create rule ${rule.sourceAppSlug} -> ${rule.targetAppSlug}:`, res.data)
    }
  }

  console.log('\nEcosystem registration complete! Refresh VeriMint UI to view ode, dwellentix-api, and dwellentix-ui.')
}

main().catch((err) => {
  console.error('Could not reach VeriMint API at', baseUrl, err.message)
  process.exit(1)
})
