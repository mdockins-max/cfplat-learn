/**
 * cfplat-zt deploy entry (Phase 4C). Re-exports the fetch handler from ./zt and adds the RPC entrypoint M2mBroker,
 * reachable only through a service binding (cfplat-ztc → entrypoint M2mBroker); it has no public route.
 * Kept separate from ./zt so plain-Node tests never import `cloudflare:workers`.
 */
import { WorkerEntrypoint } from 'cloudflare:workers';
import zt from './zt';
import { brokerCall, type BrokerEnv } from './zt/broker';
import { makeEmitter, safeRay } from './journey/emit';

interface BrokerWorkerEnv extends BrokerEnv {
	JOURNEY?: DurableObjectNamespace;
}

export class M2mBroker extends WorkerEntrypoint<BrokerWorkerEnv> {
	/** `ray` is the Ray ID of the /api/cli/run request that started the exec (validated; lets the journey keep one walk). */
	async m2m(path: string, ray?: string): Promise<{ status: number; body: string }> {
		const t0 = Date.now();
		const r = safeRay(ray);
		const out = await brokerCall(this.env, path);
		makeEmitter(this.env, this.ctx)({
			hop: 'access',
			name: out.status === 200 ? 'access.service_token.injected' : 'access.service_token.injection_failed',
			detail: { path: '/m2m' + path, status: out.status, via: 'cfplat-ztc container outbound handler → cfplat-zt broker' },
			blocked: out.status !== 200,
			ms: Date.now() - t0,
			ray: r,
		});
		return out;
	}
}

export default zt;
