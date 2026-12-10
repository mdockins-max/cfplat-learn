/** Application-level PII validators — independent of Gateway DLP (defense in depth). */

/** Luhn check for card-like digit strings. */
export function looksLikeCardNumber(text: string): boolean {
	const digits = text.replace(/[^0-9]/g, '');
	if (digits.length < 13 || digits.length > 19) {
		return false;
	}
	if (!/^[0-9]+$/.test(digits)) {
		return false;
	}
	let sum = 0;
	let dbl = false;
	for (let i = digits.length - 1; i >= 0; i--) {
		let d = digits.charCodeAt(i) - 48;
		if (dbl) {
			d *= 2;
			if (d > 9) {
				d -= 9;
			}
		}
		sum += d;
		dbl = !dbl;
	}
	return sum % 10 === 0;
}

export function looksLikeSSN(text: string): boolean {
	return /\b\d{3}-\d{2}-\d{4}\b/.test(text) || /\b\d{9}\b/.test(text);
}

export function containsConfidentialMarker(text: string): boolean {
	return /CFPLT-DEMO-SECRET/i.test(text) || /confidential|do not share/i.test(text);
}

export interface PiiVerdict {
	ok: boolean;
	reason?: 'card_number' | 'ssn' | 'confidential_marker';
}

/** Validate demo free-text fields; reject likely-real sensitive data with a synthetic-safe 422. */
export function validateSyntheticField(value: string): PiiVerdict {
	if (looksLikeCardNumber(value)) {
		return { ok: false, reason: 'card_number' };
	}
	if (looksLikeSSN(value)) {
		return { ok: false, reason: 'ssn' };
	}
	if (containsConfidentialMarker(value)) {
		return { ok: false, reason: 'confidential_marker' };
	}
	return { ok: true };
}
