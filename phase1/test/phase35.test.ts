import { describe, expect, it } from 'vitest';
import { providerFromModel, estimateCost, branchFor, isPersona, PERSONAS, ROUTE_CONFIG } from '../src/store/assistant';
import { productSvg, artMarked, resolveR2Art, MEDIA_SPEC, mediaKey } from '../src/store/media';

describe('AI Gateway assistant (mirrors AI_GW_Demo)', () => {
	it('maps routed model names to providers', () => {
		expect(providerFromModel('claude-sonnet-5')).toBe('anthropic');
		expect(providerFromModel('gpt-4o-mini-2024-07-18')).toBe('openai');
		expect(providerFromModel('@cf/meta/llama-4-scout-17b-16e-instruct')).toBe('workers-ai');
		expect(providerFromModel('something-else')).toBe('unknown');
	});
	it('prices like the AI Gateway log (OBSERVED 2026-11-03): paid per million tokens, Workers AI per neuron', () => {
		expect(estimateCost('claude-sonnet-5', 1_000_000, 0)).toBeCloseTo(2);
		expect(estimateCost('claude-sonnet-5', 740, 3)).toBeCloseTo(0.00151, 8); // gateway log cost
		expect(estimateCost('gpt-4o-mini', 0, 1_000_000)).toBeCloseTo(0.3);
		expect(estimateCost('gpt-4o-mini', 93, 8)).toBeCloseTo(0.000009375, 10); // gateway log cost
		expect(estimateCost('@cf/meta/llama-4-scout-17b-16e-instruct', 5000, 5000)).toBe(0); // no neurons reported
		expect(estimateCost('@cf/meta/llama-4-scout-17b-16e-instruct', 100, 149, 13.968181610107422)).toBeCloseTo(0.00015365, 8); // gateway log cost
	});
	it('route branches follow the dashboard config', () => {
		expect(branchFor('bob').steps.map((s) => s.provider)).toEqual(['anthropic', 'openai', 'workers-ai']);
		expect(branchFor('sarah').steps.map((s) => s.provider)).toEqual(['openai', 'anthropic', 'workers-ai']);
		expect(branchFor('alex').steps.map((s) => s.provider)).toEqual(['workers-ai']);
		expect(ROUTE_CONFIG.branches).toHaveLength(3);
	});
	it('only alex is free; unknown personas are rejected', () => {
		expect(PERSONAS.alex.paid).toBe(false);
		expect(PERSONAS.bob.paid && PERSONAS.sarah.paid).toBe(true);
		expect(isPersona('mallory')).toBe(false);
	});
});

describe('R2 media + markers', () => {
	it('product SVGs are deterministic, standalone and theme-aware', () => {
		const a = productSvg('p-mug');
		expect(a).toBe(productSvg('p-mug'));
		expect(a.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
		expect(a).toContain('var(--art,#ffffff)');
		expect(a).not.toContain('<script');
		expect(Object.keys(MEDIA_SPEC)).toHaveLength(12);
		expect(mediaKey('p-mug')).toBe('products/p-mug.svg');
	});
	it('resolver swaps marked blocks for R2 objects and falls back per object', async () => {
		const html = `<div>${artMarked('p-mug')}</div><div>${artMarked('p-tee')}</div>`;
		const events: unknown[] = [];
		const bucket = {
			get: async (k: string) => (k === 'products/p-mug.svg' ? { text: async () => '<svg data-src="r2">MUG</svg>' } : null),
		} as unknown as R2Bucket;
		const out = await resolveR2Art(html, bucket, (e) => events.push(e));
		expect(out).toContain('<svg data-src="r2">MUG</svg>');
		expect(out).toContain('aria-label="p-tee" data-src="code"');
		expect(events).toHaveLength(1);
		expect((events[0] as { name: string }).name).toBe('r2.media.partial');
	});
});
