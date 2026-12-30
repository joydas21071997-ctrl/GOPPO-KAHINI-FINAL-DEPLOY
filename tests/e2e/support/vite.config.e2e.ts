import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import baseConfigFactory from '../../../vite.config.ts';

const supportDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(supportDir, '../../..');

/**
 * Test-only config swap: the E2E browser build must never initialize the real
 * production Firebase project. Returning a non-configured placeholder makes
 * `isFirebaseConfigured === false`, so the app uses its built-in local mock
 * authentication (/api/auth/login) and makes zero Firebase network calls.
 */
function firebaseConfigOverride(): Plugin {
  const virtualId = '\0e2e-firebase-applet-config';
  return {
    name: 'e2e-firebase-config-override',
    enforce: 'pre',
    resolveId(source) {
      if (source.endsWith('firebase-applet-config.json')) return virtualId;
      return null;
    },
    load(id) {
      if (id === virtualId) {
        return `export default ${JSON.stringify({ projectId: 'remixed-project-id' })};`;
      }
      return null;
    },
  };
}

export default defineConfig(async (env) => {
  const base =
    typeof baseConfigFactory === 'function' ? await baseConfigFactory(env) : baseConfigFactory;
  return {
    ...base,
    root: projectRoot,
    // Do not load project .env files into the E2E browser build.
    envDir: false as const,
    plugins: [firebaseConfigOverride(), ...(base.plugins ?? [])],
    build: {
      ...(base.build ?? {}),
      outDir: path.resolve(supportDir, '../.dist'),
      emptyOutDir: true,
    },
  };
});
