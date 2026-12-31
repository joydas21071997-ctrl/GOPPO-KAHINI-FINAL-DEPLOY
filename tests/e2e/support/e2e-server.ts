import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { build } from 'vite';
import { buildE2ESeedState } from './seed.ts';

const supportDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(supportDir, '../../..');
const dataDir = path.resolve(supportDir, '../.data');
const distDir = path.resolve(supportDir, '../.dist');
const PORT = Number(process.env.E2E_PORT || 4317);

// Safety: never load real gateway credentials, AI keys or cloud runtime flags in E2E.
const BLOCKED_ENV_KEYS = [
  'K_SERVICE',
  'CLOUD_RUN_JOB',
  'CASHFREE_APP_ID',
  'CASHFREE_SECRET_KEY',
  'CASHFREE_WEBHOOK_SECRET',
  'CASHFREE_ENV',
  'CASHFREE_API_URL',
  'PAYMENT_GATEWAY_KEY_ID',
  'PAYMENT_GATEWAY_KEY_SECRET',
  'PAYMENT_GATEWAY_WEBHOOK_SECRET',
  'PAYMENT_GATEWAY_ENABLED',
  'PAYMENT_GATEWAY_PROVIDER',
  'ALLOW_SANDBOX_PAYMENT',
  'GEMINI_API_KEY',
  'DOTENV_KEY',
  'VITE_FIREBASE_VAPID_KEY',
  'VITE_GA_MEASUREMENT_ID',
];

function stripBlockedEnv(): void {
  for (const key of BLOCKED_ENV_KEYS) {
    delete process.env[key];
  }
}

async function main() {
  stripBlockedEnv();

  // Build the browser bundle with the test-only Firebase-disabled config.
  await build({
    configFile: path.resolve(supportDir, 'vite.config.e2e.ts'),
    logLevel: 'warn',
  });

  // Now configure the isolated local server environment.
  process.env.NODE_ENV = 'test';
  process.env.GOPPO_NO_AUTOSTART = 'true';
  process.env.GOPPO_DISABLE_CLOUD_METADATA = 'true';
  process.env.GOPPO_DISABLE_AFFILIATE_FIRESTORE = 'true';

  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    path.join(dataDir, 'platform-state-v2.json'),
    JSON.stringify(buildE2ESeedState(), null, 2),
    'utf-8',
  );

  const { createGoppoApp } = await import('../../../server.ts');

  // server.ts calls dotenv.config() when imported. Clear the blocked values again
  // so a local .env file cannot restore real payment or AI credentials in E2E.
  stripBlockedEnv();

  const { app } = createGoppoApp({
    dataDir,
    isProductionOverride: false,
    allowSandboxOverride: false,
    paymentGatewayOverride: {
      enabled: false,
      provider: 'sandbox',
      keyId: '',
      keySecret: '',
      webhookSecret: '',
    },
    skipCloudHydration: true,
    disableLiveFirebaseAdmin: true,
  });

  app.use(express.static(distDir));
  app.get('*', (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });

  const httpServer = http.createServer(app);
  httpServer.listen(PORT, '127.0.0.1', () => {
    console.log(`E2E server ready at http://127.0.0.1:${PORT}`);
  });
}

main().catch((err) => {
  console.error('[e2e-server] Failed to start:', err);
  process.exit(1);
});
