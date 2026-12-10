import { describe, expect, it } from 'vitest';
import { looksLikeCardNumber, looksLikeSSN, containsConfidentialMarker, validateSyntheticField } from '../src/store/pii';
import { cartTotal } from '../src/store/db';
import { audMatchesLike } from './aud-test-helper';

describe('PII validators (app-level, independent of Gateway DLP)', () => {
	it('detects Luhn-valid card numbers', () => {
		expect(looksLikeCardNumber('4242 4242 4242 4242')).toBe(true); // test value
		expect(looksLikeCardNumber('4111111111111111')).toBe(true);
	});
	it('ignores Luhn-invalid digit strings and normal text', () => {
		expect(looksLikeCardNumber('1234 5678 9012 3456')).toBe(false);
		expect(looksLikeCardNumber('order 4821 please')).toBe(false);
	});
	it('detects SSN patterns', () => {
		expect(looksLikeSSN('123-45-6789')).toBe(true);
		expect(looksLikeSSN('123456789')).toBe(true);
		expect(looksLikeSSN('synthetic demo')).toBe(false);
	});
	it('detects confidential markers', () => {
		expect(containsConfidentialMarker('CFPLT-DEMO-SECRET-abc')).toBe(true);
		expect(containsConfidentialMarker('please do not share')).toBe(true);
		expect(containsConfidentialMarker('happy shopping')).toBe(false);
	});
	it('rejects sensitive input via validateSyntheticField', () => {
		expect(validateSyntheticField('4242424242424242')).toEqual({ ok: false, reason: 'card_number' });
		expect(validateSyntheticField('123-45-6789')).toEqual({ ok: false, reason: 'ssn' });
		expect(validateSyntheticField('1 Cloudflare Way')).toEqual({ ok: true });
	});
});

describe('cart math', () => {
	it('totals items with qty × price', () => {
		expect(cartTotal([{ qty: 2, price_cents: 6500 }, { qty: 1, price_cents: 2400 }])).toBe(15400);
		expect(cartTotal([])).toBe(0);
	});
});

describe('multi-AUD matching (store+bank on cfplat-app)', () => {
	it('accepts any listed aud, rejects foreign apps', () => {
		const accepted = ['aud-store', 'aud-bank'];
		expect(audMatchesLike('aud-bank', accepted)).toBe(true);
		expect(audMatchesLike(['aud-store'], accepted)).toBe(true);
		expect(audMatchesLike('some-other-app', accepted)).toBe(false);
	});
});
