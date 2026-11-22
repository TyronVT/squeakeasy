import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

export default function config(phase: string): NextConfig {
  return {
    reactStrictMode: true,
    transpilePackages: ['@squeakeasy/rules', '@squeakeasy/contracts'],
    // The floating dev badge covers gallery buttons in screenshots.
    devIndicators: false,
    // Separate output for `next dev`, so a dev server (gallery) and `next build` can run side by side.
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
  };
}
