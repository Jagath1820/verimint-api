import {
  compareVersions,
  formatNumericBuildTag,
  isValidVersion,
  isVersionInRange,
  mintNextVersion,
  packVersionCode,
  parseVersion,
  unpackVersionCode,
} from '../src/utilities/versionEngine'

describe('VeriMint Zero-Dependency Pure-Numeric Versioning Engine', () => {
  it('parses valid 4-segment pure-numeric versions and packs versionCode deterministically', () => {
    const parsed = parseVersion('2.1.12.1')
    expect(parsed.segments).toEqual([2, 1, 12, 1])
    expect(parsed.versionCode).toBe(2_001_012_001)
    expect(parsed.inferredType).toBe('HOTFIX')
    expect(unpackVersionCode(parsed.versionCode)).toEqual([2, 1, 12, 1])
  })

  it('rejects any wording, suffixes, leading zeros, or malformed inputs', () => {
    const invalid = [
      '1.0.0.0-hotfix.1',
      '1.0.0-SNAPSHOT',
      'v1.0.0.0',
      '1.0.0',
      '01.0.0.0',
      '1.02.0.0',
      '1.0.0.-1',
      '1.1000.0.0',
      '1.0.0.0 ',
    ]
    for (const v of invalid) {
      expect(isValidVersion(v)).toBe(false)
    }
  })

  it('compares versions mathematically without string sorting bugs', () => {
    expect(compareVersions('2.1.10.0', '2.1.2.0')).toBe(1)
    expect(compareVersions('2.1.2.0', '2.1.10.0')).toBe(-1)
    expect(compareVersions('2.1.2.0', '2.1.2.0')).toBe(0)
    expect(isVersionInRange('2.1.5.0', '2.1.0.0', '2.999.999.999')).toBe(true)
    expect(isVersionInRange('3.0.0.0', '2.1.0.0', '2.999.999.999')).toBe(false)
  })

  it('mints GENERAL, FIXPACK, PATCH, and HOTFIX with collision avoidance', () => {
    const first = mintNextVersion(null, 'GENERAL', [])
    expect(first.version).toBe('1.0.0.0')

    const fixpack = mintNextVersion('1.0.0.0', 'FIXPACK', ['1.0.0.0'])
    expect(fixpack.version).toBe('1.1.0.0')

    const patch = mintNextVersion('1.1.0.0', 'PATCH', ['1.0.0.0', '1.1.0.0'])
    expect(patch.version).toBe('1.1.1.0')

    const hotfix = mintNextVersion('1.1.1.0', 'HOTFIX', ['1.0.0.0', '1.1.0.0', '1.1.1.0'])
    expect(hotfix.version).toBe('1.1.1.1')

    // Collision avoidance: if 1.1.1.1 already exists, mints 1.1.1.2
    const hotfix2 = mintNextVersion('1.1.1.0', 'HOTFIX', [
      '1.0.0.0',
      '1.1.0.0',
      '1.1.1.0',
      '1.1.1.1',
    ])
    expect(hotfix2.version).toBe('1.1.1.2')
  })

  it('formats pure-numeric build snapshot tags', () => {
    expect(formatNumericBuildTag('2.1.0.0', 4)).toBe('2.1.0.0.4')
    expect(() => packVersionCode([10000, 0, 0, 0])).toThrow()
  })
})
