/** Mirrors the aud-matching logic in src/access.ts without importing worker-only globals. */
export function audMatchesLike(claim: string | string[], expected: string[]): boolean {
	const claimList = Array.isArray(claim) ? claim : [claim];
	return expected.some((e2) => claimList.includes(e2));
}
