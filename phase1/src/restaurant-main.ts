/**
 * cfplat-restaurant deploy entry (build-out 4). Re-exports the fetch/queue handler from ./restaurant/app and the
 * Workflow class, plus the FoodConcierge Agent (build-out 7, Agents SDK). Kept separate so plain-Node tests import ./restaurant/app without pulling in `cloudflare:workers`.
 */
import restaurant from './restaurant/app';
import { FoodConcierge } from './restaurant/agent';
import { FoodOrderFlow } from './restaurant/flow';

export { FoodConcierge, FoodOrderFlow };
export default restaurant;
