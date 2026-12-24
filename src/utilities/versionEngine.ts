import type { ReleaseType, Stage } from '../types/models'

/**
 * VeriMint Zero-Dependency Pure-Numeric Versioning Engine
 *
 * Format: GENERAL.HOTFIX.SECURITY  (100% numeric, zero text/words)
 *   - GENERAL  (X.0.0): Major / general release
 *   - HOTFIX   (X.Y.0): Hotfix / fixpack release
 *   - SECURITY (X.Y.Z): Emergency security patch
 *
 * Bounds:
 *   - GENERAL:  0..9999
 *   - HOTFIX:   0..999
 *   - SECURITY: 0..999
 *
 * Packed Integer (fits safely inside IEEE-754 MAX_SAFE_INTEGER = 9,007,199,254,740,991):
 *   versionCode = GENERAL  * 1_000_000
 *               + HOTFIX   * 1_000
 *               + SECURITY
 *
 * Example: 2.1.12 => 2_001_012
 */

export type VersionTuple = [number, number, number]

export interface ParsedVersion {
  version: string
  segments: VersionTuple
  versionCode: number
  inferredType: ReleaseType
}

const STRICT_NUMERIC_REGEX = /^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/

const MAX_RELEASE = 9999
const MAX_SUB = 999

export const STAGE_ORDER: Record<Stage, number> = {
  DEV: 0,
  TEST: 1,
  STAGING: 2,
  PROD: 3,
}

export const NEXT_STAGE: Record<Stage, Stage | null> = {
  DEV: 'TEST',
  TEST: 'STAGING',
  STAGING: 'PROD',
  PROD: null,
}

export function packVersionCode(segments: VersionTuple): number {
  const [general, hotfix, security] = segments
  if (
    !Number.isInteger(general) ||
    !Number.isInteger(hotfix) ||
    !Number.isInteger(security) ||
    general < 0 ||
    general > MAX_RELEASE ||
    hotfix < 0 ||
    hotfix > MAX_SUB ||
    security < 0 ||
    security > MAX_SUB
  ) {
    throw new Error(
      `Version segments out of bounds: [${segments.join(', ')}]. Expected GENERAL(0-${MAX_RELEASE}), others(0-${MAX_SUB}).`,
    )
  }
  return general * 1_000_000 + hotfix * 1_000 + security
}

export function unpackVersionCode(versionCode: number): VersionTuple {
  if (!Number.isInteger(versionCode) || versionCode < 0 || versionCode > 9_999_999_999) {
    throw new Error(`Invalid packed versionCode: ${versionCode}`)
  }
  const security = versionCode % 1_000
  const hotfix = Math.floor(versionCode / 1_000) % 1_000
  const general = Math.floor(versionCode / 1_000_000)
  return [general, hotfix, security]
}

export function formatVersion(segments: VersionTuple): string {
  packVersionCode(segments)
  return `${segments[0]}.${segments[1]}.${segments[2]}`
}

/**
 * Classifies a pure-numeric version strictly by its rightmost non-zero slot.
 */
export function inferReleaseType(segments: VersionTuple): ReleaseType {
  const [, hotfix, security] = segments
  if (security > 0) return 'SECURITY'
  if (hotfix > 0) return 'HOTFIX'
  return 'GENERAL'
}

/**
 * Parses and strictly validates a pure-numeric 3-segment version string.
 * Rejects any wording, suffixes, spaces, leading zeros (e.g. "01"), or invalid bounds.
 */
export function parseVersion(raw: string): ParsedVersion {
  if (typeof raw !== 'string') {
    throw new Error('Version must be a string.')
  }
  const match = STRICT_NUMERIC_REGEX.exec(raw)
  if (!match) {
    throw new Error(
      `Invalid pure-numeric version "${raw}". Must be 3 dot-separated non-negative integers with no words or leading zeros (e.g. 2.1.3).`,
    )
  }
  const segments: VersionTuple = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ]
  const versionCode = packVersionCode(segments)
  return {
    version: formatVersion(segments),
    segments,
    versionCode,
    inferredType: inferReleaseType(segments),
  }
}

export function isValidVersion(raw: string): boolean {
  try {
    parseVersion(raw)
    return true
  } catch {
    return false
  }
}

/**
 * Exact numeric comparison: returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareVersions(a: string | number, b: string | number): -1 | 0 | 1 {
  const codeA = typeof a === 'number' ? a : parseVersion(a).versionCode
  const codeB = typeof b === 'number' ? b : parseVersion(b).versionCode
  if (codeA < codeB) return -1
  if (codeA > codeB) return 1
  return 0
}

/**
 * Checks whether a version satisfies an inclusive [minVersion, maxVersion] range.
 */
export function isVersionInRange(
  version: string | number,
  minVersion: string | number,
  maxVersion: string | number,
): boolean {
  const code = typeof version === 'number' ? version : parseVersion(version).versionCode
  const minCode = typeof minVersion === 'number' ? minVersion : parseVersion(minVersion).versionCode
  const maxCode = typeof maxVersion === 'number' ? maxVersion : parseVersion(maxVersion).versionCode
  return code >= minCode && code <= maxCode
}

/**
 * Intent-Based Next Version Calculator (Server-Minted — Never Typed Manually)
 */
export function mintNextVersion(
  baseVersion: string | null,
  releaseType: ReleaseType,
  existingVersions: string[],
): ParsedVersion {
  const existingCodes = new Set(existingVersions.map((v) => parseVersion(v).versionCode))

  if (!baseVersion) {
    if (releaseType !== 'GENERAL') {
      throw new Error(
        `Cannot mint ${releaseType} without a baseVersion. Start with a GENERAL release (1.0.0) first.`,
      )
    }
    let gen = 1
    while (existingCodes.has(packVersionCode([gen, 0, 0]))) {
      gen += 1
    }
    return parseVersion(formatVersion([gen, 0, 0]))
  }

  const base = parseVersion(baseVersion)
  const [gen, hotfix, security] = base.segments

  let candidate: VersionTuple

  switch (releaseType) {
    case 'GENERAL': {
      let nextGen = gen + 1
      while (existingCodes.has(packVersionCode([nextGen, 0, 0]))) {
        nextGen += 1
      }
      candidate = [nextGen, 0, 0]
      break
    }
    case 'HOTFIX': {
      let nextHotfix = hotfix + 1
      while (existingCodes.has(packVersionCode([gen, nextHotfix, 0]))) {
        nextHotfix += 1
      }
      candidate = [gen, nextHotfix, 0]
      break
    }
    case 'SECURITY': {
      let nextSecurity = security + 1
      while (existingCodes.has(packVersionCode([gen, hotfix, nextSecurity]))) {
        nextSecurity += 1
      }
      candidate = [gen, hotfix, nextSecurity]
      break
    }
    default: {
      const exhaustive: never = releaseType
      throw new Error(`Unsupported releaseType: ${String(exhaustive)}`)
    }
  }

  return parseVersion(formatVersion(candidate))
}

/**
 * Formats a snapshot display string without any wording (pure numeric):
 * e.g. version "2.1.0" + build 3 => "2.1.0.3"
 */
export function formatNumericBuildTag(version: string, buildNumber: number): string {
  const parsed = parseVersion(version)
  if (!Number.isInteger(buildNumber) || buildNumber < 1) {
    throw new Error(`buildNumber must be a positive integer, got ${buildNumber}`)
  }
  return `${parsed.version}.${buildNumber}`
}
