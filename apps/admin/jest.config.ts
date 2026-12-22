import type { Config } from 'jest';
import nextJest from 'next/jest.js';

const createJestConfig = nextJest({ dir: './' });

const config: Config = {
  testEnvironment: 'jest-environment-jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
    '^@tamiym/ui$': '<rootDir>/../../packages/ui/src/index.ts',
  },
  testMatch: ['<rootDir>/__tests__/**/*.{ts,tsx}'],
  // Hang detector, not a performance check (same reasoning as apps/app, TTW-182).
  testTimeout: 30_000,
};

export default createJestConfig(config);
