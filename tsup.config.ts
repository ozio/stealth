import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  dts: true,
  // Keep the published tarball lean; consumers rarely need bundled source maps.
  sourcemap: false,
  clean: true,
  target: 'es2022'
})
