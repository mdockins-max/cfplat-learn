/**
 * Studio AI calls. Every model call goes through AI Gateway `demo-lab-gateway` (logs, cache, rate limit) with
 * metadata app=studio. Dependencies are injected so tests run the real loop with fakes.
 */
import {
	AGENT_MODEL,
	AGENT_SYSTEM,
	AGENT_TOOLS,
	EMBED_MODEL,
	GATEWAY_ID,
	GUARD_MODEL,
	LIMITS,
	isToolName,
	parseGuard,
	parseResponse,
	safeArgs,
	type GuardVerdict,
	type Parsed,
	type Usage,
} from './core';

export interface AiLike {
	run(model: string, input: unknown, opts?: unknown): Promise<unknown>;
	aiGatewayLogId?: string | null;
	gateway?(id: string): { getLog(id: string): Promise<any> };
}

/**
 * AI Gateway identity (custom metadata) for every Studio call, 5 keys (the gateway maximum). Same key names as the
 * chatbots (user / app / assistant / persona), so the dashboard groups them the same way; `mode` = playground | compare | rag | agent | guard | embed.
 */
export const STUDIO_IDENTITY = { user: 'studio', app: 'Studio', assistant: 'AI Studio', persona: 'Studio user' } as const;
export const studioMetadata = (mode: string): Record<string, string> => ({ ...STUDIO_IDENTITY, mode });
export const gatewayOpts = (mode: string) => ({ gateway: { id: GATEWAY_ID, metadata: studioMetadata(mode) } });

export interface CallResult extends Parsed {
	ok: boolean;
	error?: string;
	latencyMs: number;
	logId: string | null;
}

/** One non-streaming call. Never retried here, so a failure can never double-bill. */
export async function call(ai: AiLike, model: string, input: Record<string, unknown>, mode: string): Promise<CallResult> {
	const t0 = Date.now();
	try {
		const r = await ai.run(model, input, gatewayOpts(mode));
		return { ok: true, ...parseResponse(r), latencyMs: Date.now() - t0, logId: ai.aiGatewayLogId || null };
	} catch (e) {
		return { ok: false, error: classify(String((e as Error)?.message || e)), text: '', reasoning: '', model, usage: { tokensIn: 0, tokensOut: 0, neurons: 0 }, toolCalls: [], latencyMs: Date.now() - t0, logId: null };
	}
}

export function classify(msg: string): string {
	const m = msg.toLowerCase();
	if (m.includes('rate limit') || m.includes('429')) {
		return 'rate_limited (AI Gateway allows 50 requests per 60 s across all demos)';
	}
	if (m.includes('4006') || m.includes('free allocation')) {
		return 'daily Workers AI allocation used up (resets at 00:00 UTC)';
	}
	if (m.includes('5035')) {
		return 'this model needs the Workers Paid plan, try another model';
	}
	if (m.includes('3040') || m.includes('capacity')) {
		return 'model out of capacity, try another model';
	}
	return 'model_error: ' + msg.replace(/[\r\n]+/g, ' ').slice(0, 120);
}

export interface GuardResult {
	verdict: GuardVerdict;
	usage: Usage;
	latencyMs: number;
	ok: boolean;
}
/** Llama Guard on the user's text. Fails CLOSED: an error or unparseable verdict blocks. */
export async function guard(ai: AiLike, text: string): Promise<GuardResult> {
	const t0 = Date.now();
	try {
		const r = (await ai.run(GUARD_MODEL, { messages: [{ role: 'user', content: text }] }, gatewayOpts('guard'))) as Record<string, any>;
		const u = r?.usage || {};
		return { ok: true, verdict: parseGuard(r), usage: { tokensIn: Number(u.prompt_tokens || 0), tokensOut: Number(u.completion_tokens || 0), neurons: Number(u.neurons || 0) }, latencyMs: Date.now() - t0 };
	} catch {
		return { ok: false, verdict: { safe: false, categories: [], labels: ['guard unavailable (fails closed)'], parsed: false }, usage: { tokensIn: 0, tokensOut: 0, neurons: 0 }, latencyMs: Date.now() - t0 };
	}
}

export async function embed(ai: AiLike, texts: string[]): Promise<{ vectors: number[][]; usage: Usage; latencyMs: number }> {
	const t0 = Date.now();
	const r = (await ai.run(EMBED_MODEL, { text: texts }, gatewayOpts('embed'))) as { data?: number[][]; usage?: Record<string, number> };
	const u = r?.usage || {};
	return { vectors: r?.data || [], usage: { tokensIn: Number(u.prompt_tokens || 0), tokensOut: 0, neurons: Number(u.neurons || 0) }, latencyMs: Date.now() - t0 };
}

/* ---------------- agent ---------------- */
export interface AgentDeps {
	call(model: string, input: Record<string, unknown>): Promise<CallResult>;
	tools: Record<'search_knowledge_base' | 'get_menu' | 'get_store_products' | 'run_code', (args: Record<string, string>) => Promise<unknown>>;
}
export interface AgentTrace {
	step: number;
	tool: string;
	args: Record<string, string>;
	result: string;
	ms: number;
}
export interface AgentResult {
	answer: string;
	trace: AgentTrace[];
	calls: CallResult[];
	error?: string;
}

/** Bounded tool loop: at most LIMITS.agentSteps model turns and LIMITS.toolCallsPerStep tools per turn, read-only tools only. */
export async function runAgent(deps: AgentDeps, task: string): Promise<AgentResult> {
	const messages: Array<Record<string, unknown>> = [
		{ role: 'system', content: AGENT_SYSTEM },
		{ role: 'user', content: task },
	];
	const trace: AgentTrace[] = [];
	const calls: CallResult[] = [];
	for (let step = 1; step <= LIMITS.agentSteps; step++) {
		const last = step === LIMITS.agentSteps;
		const r = await deps.call(AGENT_MODEL, { messages, max_tokens: LIMITS.maxTokens, ...(last ? {} : { tools: AGENT_TOOLS }) });
		calls.push(r);
		if (!r.ok) {
			return { answer: '', trace, calls, error: r.error };
		}
		if (!r.toolCalls.length || last) {
			return { answer: r.text || '(no answer)', trace, calls };
		}
		const batch = r.toolCalls.slice(0, LIMITS.toolCallsPerStep);
		messages.push({ role: 'assistant', content: '', tool_calls: batch.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args } })) });
		for (const c of batch) {
			const args = safeArgs(c.args);
			const t0 = Date.now();
			let result: unknown;
			try {
				result = isToolName(c.name) ? await deps.tools[c.name](args) : { error: 'unknown tool (refused)' };
			} catch (e) {
				result = { error: 'tool failed: ' + String(e).slice(0, 80) };
			}
			const content = JSON.stringify(result).slice(0, 3000);
			trace.push({ step, tool: c.name, args, result: content.slice(0, 400), ms: Date.now() - t0 });
			messages.push({ role: 'tool', tool_call_id: c.id, content });
		}
	}
	return { answer: '(stopped: step limit)', trace, calls };
}
