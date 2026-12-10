/**
 * cfplat-bank deploy entry (Phase 6). Re-exports the fetch handler from ./bank/app and the settlement Workflow class.
 * Kept separate so plain-Node tests import ./bank/app without pulling in `cloudflare:workers`.
 */
import bank from './bank/app';
import { TransferSettlement } from './bank/settle';

export { TransferSettlement };
export default bank;
