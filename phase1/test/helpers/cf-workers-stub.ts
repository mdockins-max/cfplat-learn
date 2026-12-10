/** Test-only stand-in for `cloudflare:workers` so Workflow classes can run under plain Node (vitest alias). */
export class WorkflowEntrypoint<E = unknown> {
	ctx: unknown;
	env: E;
	constructor(ctx: unknown, env: E) {
		this.ctx = ctx;
		this.env = env;
	}
}
export class WorkerEntrypoint<E = unknown> extends WorkflowEntrypoint<E> {}
export class DurableObject<E = unknown> extends WorkflowEntrypoint<E> {}
