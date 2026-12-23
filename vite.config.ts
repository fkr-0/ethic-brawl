import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { resolveViteBase } from './scripts/vite-base';
import { runtimeSpriteProjection } from './scripts/vite-runtime-sprite-plugin.mjs';

const arcadeRuntimeModule = resolve(__dirname, 'vendor/arcade-runtime.mjs');
const arcadeRuntimeCapabilities = [
  'core',
  'compute',
  'animation',
  'pixi',
  'testing',
  'sprites',
  'assets',
  'audio',
  'ui',
  'gameplay',
  'stages',
  'storage',
  'compat',
  'netcode',
  'tooling',
] as const;

export default defineConfig(({ command }) => ({
  base: resolveViteBase(command),
  publicDir: false,
  plugins: [runtimeSpriteProjection()],
  resolve: {
    alias: [
      ...arcadeRuntimeCapabilities.map((capability) => ({
        find: `@arcade/runtime/${capability}`,
        replacement: arcadeRuntimeModule,
      })),
      { find: '@arcade/runtime', replacement: arcadeRuntimeModule },
      { find: '@', replacement: resolve(__dirname, 'src') },
    ],
  },
  server: {
    port: 3000,
    open: false,
  },
  esbuild: {
    // Production UI exposes these states in-game; omit informational console chatter.
    // Warnings and errors stay intact for release diagnostics.
    pure: ['console.info'],
  },
  build: {
    outDir: 'dist',
    manifest: true,
    // Keep image payloads independently cacheable rather than inlining them in JS.
    assetsInlineLimit: 0,
    sourcemap: true,
    minify: 'esbuild',
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/vendor/arcade-runtime.')) return 'arcade-runtime';
          // Keep the story-only stage catalog out of the initial graph: stage
          // visual asset URLs also serve the lightweight Canvas shell.
          if (id.includes('/src/content/stages/') && !id.includes('/story-stage-assets.')) {
            return 'stage-content';
          }
          if (id.includes('/src/render/sprites/sprite-integration.')) return 'sprite-atlas-loader';
          if (id.includes('/src/game/ai/')) return 'combat-ai';
          if (
            id.includes('/src/content/characters/') ||
            id.includes('/src/render/sprites/') ||
            id.includes('/src/content/specials/') ||
            id.includes('/src/game/specials/')
          ) {
            return 'fighter-content';
          }
          if (id.includes('/src/game/campaign/')) return 'campaign-progression';
          if (id.includes('/src/content/items/') || id.includes('/src/game/items/')) return 'items';
          return undefined;
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
}));
