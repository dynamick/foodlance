import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  clean: true,
  splitting: false,
  // The shared engine ships TypeScript sources, so it must be bundled into the server.
  noExternal: ['@foodlance/budget-engine'],
});
