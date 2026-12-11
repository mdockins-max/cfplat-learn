import { describe, it, expect } from 'vitest';
import { journeyPage } from '../src/journey/ui';

/**
 * Paused inspection: the pause control and the hover panel that explains what one request
 * did inside one box. These assertions pin the wiring, not the wording of every sentence.
 */
describe('journey: pause + per-request box inspection', () => {
	const html = journeyPage();

	it('renders the pause control and the inspection panel', () => {
		expect(html).toContain('id="pauseBtn"');
		expect(html).toContain('onclick="togglePause()"');
		expect(html).toContain('id="jtip"');
		expect(html).toContain('window.togglePause=function()');
	});

	it('stops the player while paused instead of dropping queued events', () => {
		// the runner must hold the queue, not clear it
		expect(html).toContain("if (paused){ $('qbadge').textContent='paused'");
		expect(html).toContain('await sleep(140); continue;');
	});

	it('records every played event against its request and its box', () => {
		expect(html).toContain('record(key, to, ev);');
		expect(html).toContain('function record(key, node, ev){');
		expect(html).toContain('var paused=false, FACTS={}, LASTKEY=null, KEYMS={}, TIPNODE=null;');
	});

	it('only inspects while paused', () => {
		expect(html).toContain("g.addEventListener('mouseover', function(e){ if (paused) showTip(e); });");
	});

	it('explains D1, KV and R2 writes from the event detail, not from guesswork', () => {
		expect(html).toContain("if (nm==='d1.cart.write') return 'Saved to D1 → cart: '+d.qty+' × '+d.product;");
		expect(html).toContain("if (nm==='d1.order.write') return 'Saved to D1 → order '+d.order+' for '+d.total;");
		expect(html).toContain("if (nm==='kv.catalog.hit') return 'KV cache HIT → '+d.key+' ('+d.rows+' rows) · no D1 read';");
		expect(html).toContain("if (nm==='r2.object.get') return 'Read from R2 → '+d.bucket+'/'+d.key");
	});

	it('says a box was not exercised rather than inventing an observation', () => {
		expect(html).toContain('No event from this box on this request');
	});

	it('keeps CONFIG-only boxes honest: DNS is a path, Managed Rules report no block', () => {
		expect(html).toContain("if (id==='dns') return 'path only, never observed by the Worker");
		expect(html).toContain("if (id==='wafm') return 'CONFIG: two managed rulesets execute on every request;");
	});

	it('totals only the time the Worker actually measured', () => {
		expect(html).toContain('Measured inside the Worker on this request:');
		expect(html).toContain('Edge time before the Worker and browser time are not included.');
	});

	it('resets the inspection state when the board is cleared', () => {
		expect(html).toContain('FACTS={}; KEYMS={}; LASTKEY=null; hideTip();');
	});

	it('binds Space to pause without hijacking text inputs', () => {
		expect(html).toContain("if (key===' '||key==='spacebar'){ k.preventDefault(); togglePause(); }");
	});
});
