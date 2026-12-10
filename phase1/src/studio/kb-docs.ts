/**
 * Synthetic knowledge base for the Studio RAG demo: the "Platform Demo company handbook".
 * Source of truth for the R2 objects studio/kb/<slug>.md (seeded with `npm run`-free wrangler commands, see
 * DEPLOYMENT_GUIDE). Facts match the demo apps (bank limits from src/bank/rules.ts, restaurant flow and menu).
 * Everything here is fictional demo policy, not real terms of any company.
 */
export const KB_DOCS: Record<string, string> = {
	'store-returns': `# Store returns and shipping (synthetic)

## Shipping
All store orders are synthetic. Shipping is shown as free. Orders are fulfilled by a durable Workflow: reserve inventory, simulated payment, complete. If an item is out of stock when the Workflow runs, the order is marked backordered instead of fulfilled.

## Returns
Unworn merchandise can be returned within 30 days of delivery for a full synthetic refund. Stickers, posters and opened socks are final sale. Refunds go back to the original synthetic payment method within 5 business days.

## Order changes
An order can be cancelled until the Workflow reserves inventory, which usually happens within seconds. After that, use a return instead.`,

	'restaurant-hours': `# Restaurant hours, pickup and delivery (synthetic)

## Hours
The demo restaurant takes mobile orders 24 hours a day, because it is synthetic. Real kitchens would close; this one never runs out of time.

## How an order moves
After payment (simulated, test methods only) the order goes to Queues, then a Workflow. The kitchen stage lasts one minute, then the order is ready for pickup. One minute later the courier marks it delivered. The tracking page updates every few seconds.

## Pickup and delivery
Couriers deliver within a fictional 3 mile radius. Pickup orders are held for 20 minutes after they are ready. Every order has a demo tax of 8.75 percent and a service fee of 1.99 dollars.

## Limits
A guest can place up to 8 orders per hour, and up to 10 of any one item per order.`,

	'restaurant-allergens': `# Restaurant menu and allergens (synthetic)

## Mains
Edge Smash Burger contains wheat, milk (cheddar) and egg (house sauce). Worker Margherita contains wheat and milk. Tunnel Tacos contain no wheat when ordered as listed; the salsa verde is vegan. Durable Grain Bowl contains wheat (farro), sesame (tahini) and egg; ask for it without the egg to make it vegetarian and egg-free. Queue Roll contains fish (salmon) and sesame; it is gluten-free when served with tamari.

## Sides and sweets
Zero Trust Caesar contains milk, egg, wheat (croutons) and fish (anchovy in the dressing). Cache Fries are vegan but the aioli contains egg. R2 Cookie contains wheat, milk and egg and is made in a kitchen that handles tree nuts.

## Drinks
KV Lemonade and Cold Brew are vegan and gluten-free.

## Cross-contact
All items are prepared in a shared kitchen. The demo cannot guarantee any item is free of an allergen.`,

	'bank-fees': `# Bank fees and limits (synthetic)

## Accounts
New synthetic customers get a checking account with 2,500 dollars and a savings account with 10,000 dollars of test money. Nothing in the demo bank is real money and nothing is insured.

## Transfer limits
A single transfer can be at most 25,000 dollars. Transfers to payees are limited to 10,000 dollars per rolling 24 hours; moves between your own accounts do not count. More than 5 transfers in 10 minutes are blocked.

## Fraud review
Each transfer gets a risk score from explainable rules, such as large amounts or a payee added in the last 24 hours. A score of 50 or more waits for an employee decision for up to 30 minutes. If nobody decides, the transfer is declined automatically and the held funds are released.

## Check deposits
Synthetic checks up to 5,000 dollars can be deposited, at most 5 per day. The check image is normalised with Cloudflare Images and stored in R2.

## Fees
There are no fees in the demo bank.`,

	'security-faq': `# Security FAQ (synthetic)

## Who can open the demo apps
Every hostname sits behind Cloudflare Access with a deny-by-default policy. Each Worker verifies the Access token again on every request, so a misconfigured route cannot expose an app.

## What data is stored
Only synthetic data. Names, e-mail addresses and payments are generated test values. Forms reject anything that looks like a real card number, social security number or a confidential marker, and the rejected value is never logged.

## Devices
On the test laptop, the Cloudflare One Client sends traffic through Gateway. Gateway blocks social media for the test identity and DLP blocks uploads that contain the synthetic confidential marker.

## Private apps
The private wiki has no public DNS record. It is reachable only from enrolled devices through a Cloudflare Tunnel.`,

	'ai-policy': `# AI usage policy (synthetic)

## Approved tools
Employees may use the AI Studio and the internal assistant. All model calls go through AI Gateway, which logs each request, caches repeated prompts for 5 minutes and rate limits traffic.

## What not to paste
Never paste real customer data, credentials or confidential documents into a prompt. The Studio blocks inputs that look like card numbers or social security numbers before any model sees them.

## Safety checks
Prompts are screened by Llama Guard before the main model runs. Unsafe requests are refused and the category is shown, for example indiscriminate weapons or privacy.

## Agents
The operations agent can only read data: menu, store stock and this handbook. It cannot place orders, move money or change settings.`,
};

export const KB_SLUGS = Object.keys(KB_DOCS);
export const kbKey = (slug: string): string => `studio/kb/${slug}.md`;
