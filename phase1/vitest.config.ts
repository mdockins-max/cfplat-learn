import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Only effect: lets plain-Node tests import modules that use `cloudflare:workers` (test stub, never deployed).
export default defineConfig({
	resolve: { alias: { 'cloudflare:workers': fileURLToPath(new URL('./test/helpers/cf-workers-stub.ts', import.meta.url)) } },
});
