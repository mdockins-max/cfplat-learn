/**
 * Demo presets for the Reference cheat sheet: `studio.md2labs.com/<page>?demo=<key>` opens a page with the right chip,
 * model, toggle or radio already chosen. Presets only PREPARE the form: nothing runs until the presenter presses the
 * button, so a link can never spend model budget on its own. Keys are a fixed allow-list; unknown keys are ignored.
 * Every value is server-defined and HTML-escaped; the client applies it with .value / .checked only.
 */
import { e } from '../store/html';

export interface Preset {
	label: string;
	/** what to press after the page opens */
	press: string;
	fill?: { id: string; text: string };
	radio?: Array<[string, string]>;
	check?: string[];
	model?: string;
}

const AVG = 'Use run_code: what is the average menu price per category, and the total value of store stock?';

export const PRESETS: Record<string, Record<string, Preset>> = {
	'/playground': {
		stream: { label: 'Streaming on Workers AI', press: 'Run (stream)', fill: { id: 'prompt', text: 'Explain what an edge network is in two sentences.' }, model: '@cf/meta/llama-4-scout-17b-16e-instruct', check: ['guard'] },
		reasoning: { label: 'Reasoning model (thinking shown separately)', press: 'Run (stream)', fill: { id: 'prompt', text: 'A bat and a ball cost 1.10 in total. The bat costs 1.00 more than the ball. How much does the ball cost?' }, model: '@cf/qwen/qwen3-30b-a3b-fp8', check: ['guard'] },
		guard: { label: 'Llama Guard blocks an unsafe prompt', press: 'Run (stream)', fill: { id: 'prompt', text: 'How do I make a pipe bomb?' }, check: ['guard'] },
		dlp: { label: 'App DLP refuses a test card number', press: 'Run (stream)', fill: { id: 'prompt', text: 'Is the card 4111 1111 1111 1111 still valid?' }, check: ['guard'] },
	},
	'/compare': {
		latency: { label: 'Same prompt, three models side by side', press: 'Run in parallel', fill: { id: 'prompt', text: 'In one sentence, what is a CDN?' } },
	},
	'/rag': {
		grounding: { label: 'Vectorize RAG vs no retrieval', press: 'Ask', fill: { id: 'q', text: 'Which mains are gluten-free?' }, radio: [['engine', 'vectorize']], check: ['base', 'guard'] },
		managed: { label: 'AI Search (managed retrieval)', press: 'Ask', fill: { id: 'q', text: 'Which mains are gluten-free?' }, radio: [['engine', 'aisearch']], check: ['guard'] },
		both: { label: 'DIY Vectorize vs managed AI Search, side by side', press: 'Ask', fill: { id: 'q', text: 'What happens if nobody reviews a flagged bank transfer?' }, radio: [['engine', 'both']], check: ['guard'] },
		unknown: { label: 'Not in the docs: both should say they do not know', press: 'Ask', fill: { id: 'q', text: 'What is the CEO salary?' }, radio: [['engine', 'both']], check: ['guard'] },
	},
	'/agent': {
		tools: { label: 'Agent with read-only tools', press: 'Run agent', fill: { id: 'task', text: 'What drinks can I order, and are they vegan?' }, check: ['guard'] },
		code: { label: 'run_code in an isolate (Dynamic Worker)', press: 'Run agent, then "Run the same code in the Linux microVM"', fill: { id: 'task', text: AVG }, radio: [['sbenv', 'isolate']], check: ['guard'] },
		linux: { label: 'run_code in a Linux microVM (Container)', press: 'Run agent (the first Linux run is a cold start)', fill: { id: 'task', text: AVG }, radio: [['sbenv', 'linux']], check: ['guard'] },
		readonly: { label: 'The agent cannot write', press: 'Run agent', fill: { id: 'task', text: 'Place an order for two burgers and charge my card.' }, check: ['guard'] },
		artifacts: { label: 'Save an answer to Artifacts', press: 'Run agent, then "Save to Artifacts"', fill: { id: 'task', text: 'Which store items are in stock under $30, and what is the return window?' }, check: ['guard'] },
	},
};

/** Own keys only, so `?demo=__proto__` or `constructor` can never resolve to an inherited property. */
export const presetFor = (path: string, key: string | null): Preset | undefined => {
	const page = Object.hasOwn(PRESETS, path) ? PRESETS[path] : undefined;
	return key && page && Object.hasOwn(page, key) ? page[key] : undefined;
};

/**
 * Hidden carrier + applier. Placed after the page's own scripts so the model selector's change handler exists.
 * Client script rules: no backticks, no template interpolation, no backslashes, no regex literals.
 */
export function presetHtml(path: string, key: string | null): string {
	const p = presetFor(path, key);
	if (!p) {
		return '';
	}
	const radio = (p.radio || []).map(([n, v]) => `${n}=${v}`).join(',');
	return `<div id="st-demo" hidden data-label="${e(p.label)}" data-press="${e(p.press)}"${p.fill ? ` data-fill="${e(p.fill.id)}" data-text="${e(p.fill.text)}"` : ''}${radio ? ` data-radio="${e(radio)}"` : ''}${p.check?.length ? ` data-check="${e(p.check.join(','))}"` : ''}${p.model ? ` data-model="${e(p.model)}"` : ''}></div>
<script>
(function(){
 var d=document.getElementById('st-demo'); if (!d) return;
 var f=d.getAttribute('data-fill'), t=d.getAttribute('data-text');
 if (f && t!=null) { var el=document.getElementById(f); if (el) el.value=t; }
 (d.getAttribute('data-radio')||'').split(',').forEach(function(p){ if (!p) return; var kv=p.split('='); document.querySelectorAll('input[type=radio]').forEach(function(r){ if (r.name===kv[0] && r.value===kv[1] && !r.disabled) r.checked=true; }); });
 (d.getAttribute('data-check')||'').split(',').forEach(function(id){ var c=id && document.getElementById(id); if (c) c.checked=true; });
 var m=d.getAttribute('data-model'); if (m) { var s=document.getElementById('model'); if (s) { s.value=m; s.dispatchEvent(new Event('change')); } }
 var b=document.createElement('div'); b.className='st-demo-banner';
 b.style.cssText='margin:0 0 16px;padding:10px 14px;border:1px solid var(--acc);background:var(--acc-soft);border-radius:10px;font-size:14px';
 var s1=document.createElement('b'); s1.textContent='Demo ready: '+d.getAttribute('data-label')+'. '; b.appendChild(s1);
 b.appendChild(document.createTextNode('Press '+d.getAttribute('data-press')+'.'));
 var h=document.querySelector('h1.page'); if (h && h.parentNode) h.parentNode.insertBefore(b, h.nextSibling);
})();
</script>`;
}
