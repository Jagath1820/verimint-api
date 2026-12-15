import type { ReleaseType, Stage } from '../types/models'

/**
 * VeriMint Zero-Dependency Pure-Numeric Versioning Engine
 *
 * Format: RELEASE.FIXPACK.PATCH.HOTFIX  (100% numeric, zero text/words)
 * Bounds:
 *   - RELEASE: 0..9999
 *   - FIXPACK: 0..999
 *   - PATCH:   0..999
 *   - HOTFIX:  0..999
 *
 * Packed Integer (fits safely inside IEEE-754 MAX_SAFE_INTEGER = 9,007,199,254,740,991):
 *   versionCode = RELEASE * 1_000_000_000
 *               + FIXPACK * 1_000_000
 *               + PATCH   * 1_000
 *               + HOTFIX
 *
 * Example: 2.1.12.1 => 2_001_012_001
 */

export type VersionTuple = [number, number, number, number]

export interface ParsedVersion {
  version: string
  segments: VersionTuple
  versionCode: number
  inferredType: ReleaseType
}

const STRICT_NUMERIC_REGEX = /^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/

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
  const [rel, fixpack, patch, hotfix] = segments
  if (
    !Number.isInteger(rel) ||
    !Number.isInteger(fixpack) ||
    !Number.isInteger(patch) ||
    !Number.isInteger(hotfix) ||
    rel < 0 ||
    rel > MAX_RELEASE ||
    fixpack < 0 ||
    fixpack > MAX_SUB ||
    patch < 0 ||
    patch > MAX_SUB ||
    hotfix < 0 ||
    hotfix > MAX_SUB
  ) {
    throw new Error(
      `Version segments out of bounds: [${segments.join(', ')}]. Expected RELEASE(0-${MAX_RELEASE}), others(0-${MAX_SUB}).`,
    )
  }
  return rel * 1_000_000_000 + fixpack * 1_000_000 + patch * 1_000 + hotfix
}

export function unpackVersionCode(versionCode: number): VersionTuple {
  if (!Number.isInteger(versionCode) || versionCode < 0 || versionCode > 9_999_999_999_999) {
    throw new Error(`Invalid packed versionCode: ${versionCode}`)
  }
  const hotfix = versionCode % 1_000
  const patch = Math.floor(versionCode / 1_000) % 1_000
  const fixpack = Math.floor(versionCode / 1_000_000) % 1_000
  const rel = Math.floor(versionCode / 1_000_000_000)
  return [rel, fixpack, patch, hotfix]
}

export function formatVersion(segments: VersionTuple): string {
  packVersionCode(segments)
  return `${segments[0]}.${segments[1]}.${segments[2]}.${segments[3]}`
}

/**
 * Classifies a pure-numeric version strictly by its rightmost non-zero slot.
 */
export function inferReleaseType(segments: VersionTuple): ReleaseType {
  const [, fixpack, patch, hotfix] = segments
  if (hotfix > 0) return 'HOTFIX'
  if (patch > 0) return 'PATCH'
  if (fixpack > 0) return 'FIXPACK'
  return 'GENERAL'
}

/**
 * Parses and strictly validates a pure-numeric 4-segment version string.
 * Rejects any wording, suffixes, spaces, leading zeros (e.g. "01"), or invalid bounds.
 */
export function parseVersion(raw: string): ParsedVersion {
  if (typeof raw !== 'string') {
    throw new Error('Version must be a string.')
  }
  const match = STRICT_NUMERIC_REGEX.exec(raw)
  if (!match) {
    throw new Error(
      `Invalid pure-numeric version "${raw}". Must be 4 dot-separated non-negative integers with no words or leading zeros (e.g. 2.1.3.0).`,
    )
  }
  const segments: VersionTuple = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    Number(match[4]),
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
        `Cannot mint ${releaseType} without a baseVersion. Start with a GENERAL release (1.0.0.0) first.`,
      )
    }
    let rel = 1
    while (existingCodes.has(packVersionCode([rel, 0, 0, 0]))) {
      rel += 1
    }
    return parseVersion(formatVersion([rel, 0, 0, 0]))
  }

  const base = parseVersion(baseVersion)
  const [rel, fixpack, patch, hotfix] = base.segments

  let candidate: VersionTuple

  switch (releaseType) {
    case 'GENERAL': {
      let nextRel = rel + 1
      while (existingCodes.has(packVersionCode([nextRel, 0, 0, 0]))) {
        nextRel += 1
      }
      candidate = [nextRel, 0, 0, 0]
      break
    }
    case 'FIXPACK': {
      let nextFixpack = fixpack + 1
      while (existingCodes.has(packVersionCode([rel, nextFixpack, 0, 0]))) {
        nextFixpack += 1
      }
      candidate = [rel, nextFixpack, 0, 0]
      break
    }
    case 'PATCH': {
      let nextPatch = patch + 1
      while (existingCodes.has(packVersionCode([rel, fixpack, nextPatch, 0]))) {
        nextPatch += 1
      }
      candidate = [rel, fixpack, nextPatch, 0]
      break
    }
    case 'HOTFIX': {
      let nextHotfix = hotfix + 1
      while (existingCodes.has(packVersionCode([rel, fixpack, patch, nextHotfix]))) {
        nextHotfix += 1
      }
      candidate = [rel, fixpack, patch, nextHotfix]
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
 * e.g. version "2.1.0.0" + build 3 => "2.1.0.0.3"
 */
export function formatNumericBuildTag(version: string, buildNumber: number): string {
  const parsed = parseVersion(version)
  if (!Number.isInteger(buildNumber) || buildNumber < 1) {
    throw new Error(`buildNumber must be a positive integer, got ${buildNumber}`)
  }
  return `${parsed.version}.${buildNumber}`
}
