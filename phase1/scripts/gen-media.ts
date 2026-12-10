/** Writes the 12 product SVGs (exact bytes the Worker expects in R2) to the directory given as argv[2]. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { MEDIA_SPEC, productSvg } from '../src/store/media';
const out = process.argv[2];
mkdirSync(out, { recursive: true });
for (const id of Object.keys(MEDIA_SPEC)) {
	writeFileSync(`${out}/${id}.svg`, productSvg(id));
}
console.log(`wrote ${Object.keys(MEDIA_SPEC).length} svgs to ${out}`);
