import type { Config } from 'jest'

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.test.json' }],
  },
  testMatch: ['<rootDir>/test/**/*.test.ts'],
  collectCoverage: false,
  coverageDirectory: 'coverage',
  collectCoverageFrom: [
    '<rootDir>/src/**/*.ts',
    '!<rootDir>/test/**',
    '!<rootDir>/src/database/seed/**',
    '!<rootDir>/src/index.ts',
    '!<rootDir>/src/types/**',
  ],
  coverageReporters: ['text-summary', 'lcov', 'html'],
  forceExit: true,
  detectOpenHandles: true,
}

export default config
