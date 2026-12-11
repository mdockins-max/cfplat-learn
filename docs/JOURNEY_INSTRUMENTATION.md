# How the journey board gets its data

This is the implementation answer to the questions that come up most often when someone sees the
request-journey board for the first time. Everything here is checkable in the code paths named.

## 1. Where the events come from

The board does **not** scrape logs, and it does **not** poll each Cloudflare product's API to find
out what happened to a request. The live lane is **instrumented code**.

Each app Worker calls `makeEmitter(env, ctx)` and emits events as it handles the request:

- `phase1/src/journey/emit.ts` — `makeEmitter()` builds an event (`id`, `ts`, `hop`, `name`,
  `detail`, `ms`, `ray`, `verity`) and POSTs it, fire-and-forget, to the `JourneyRoom` Durable
  Object. It is wrapped so telemetry can never break the storefront, and `ctx.waitUntil()` keeps the
  request path clear.
- `phase1/src/journey/do.ts` — `JourneyRoom` keeps a 200-event ring buffer and **broadcasts every
  event over WebSocket** to all connected boards, plus replays the last 50 to a late joiner.
- `phase1/src/journey/ui.ts` — the browser opens `/ws`, queues events, and animates each one.

So when the board lights **R2**, it is because the Worker called `env.MEDIA.get()` and emitted
`r2.object.get` with the bucket, key and byte size (`phase1/src/index.ts`, the `/media/products/*.svg`
branch). When it lights **D1**, the Worker emitted `d1.cart.write` or `d1.order.write` with the
product, quantity or order number. The board is a rendering of the Worker's own instrumented
execution, not a reconstruction from a log.

**The `ray` field is the join key.** `request.headers.get('cf-ray')` is the real Cloudflare Ray ID, so
every event for one request shares one ID and the board can animate one request as a single walk.

### The three lanes, and why they are labelled

| Lane | Source | Verity |
|---|---|---|
| Live | Worker-instrumented events over the DO WebSocket | `OBSERVED` |
| Policy | Access audit logs + Gateway HTTP analytics, polled every 30 s (`/api/policy-feed`) | `DELAYED-ANALYTICS` |
| Lake | Basin SQL over the journey's own stream (`/api/lake`) | `DELAYED-ANALYTICS` |

The policy lane exists precisely because some decisions happen **before the Worker runs** (Access
denials, Gateway blocks on the device) and a Worker can never observe them. Rather than fake them,
they are replayed from logs and labelled as delayed.

Zone analytics (`/api/analytics`) are the same idea for request counts and firewall actions.

### What this means for the "which security step is handling it right now" question

The board shows a hop as **OBSERVED** only when a Worker emitted that event. Phases that run entirely
outside the Worker — DNS, network-layer DDoS, the Ruleset Engine phases, Access's own edge enforcement
— are drawn from **CONFIG**: the zone's real configuration, read via API, shown in the official
execution order. They are not simulated and not claimed as observed. `phaseCheck()` in
`phase1/src/journey/model.ts` computes APPLIES / ALWAYS ON / DEFAULT / N/A / OFF per phase from that
config, and the UI tags the whole box accordingly.

## 2. Post-quantum encryption

**Nothing in this repo shows PQC, and the board makes no claim about it.** There is no `pqc`,
`mlkem`, `kyber` or `x25519` reference in the code — this is a gap, stated plainly rather than papered
over.

Where it would sit if added:

- PQC is a **TLS 1.3 handshake** property at the edge, negotiated before any HTTP exists. Cloudflare
  offers hybrid post-quantum key agreement on TLS 1.3, so the browser↔Cloudflare leg is where it
  applies.
- The Worker cannot currently display it: `request.cf` exposes `tlsVersion` and `httpProtocol`
  (`phase1/src/index.ts` emits exactly those as `edge.tls.terminated`), but **not** the negotiated key
  exchange group. So the board can truthfully say "TLS 1.3" and cannot truthfully say "ML-KEM hybrid"
  from inside the Worker.
- Anything past the edge is a different question. Traffic from Cloudflare to an origin, and the
  Cloudflare Tunnel leg used by the Zero Trust lab, terminate separately; whether either uses PQC
  depends on the origin or the connector, not on the browser's handshake.

The honest framing for a customer: **the edge leg is where hybrid PQC applies; this demo does not
display it, and "end to end" is only true if every leg is separately protected.** Showing it would
need either a header the origin reflects back or a TLS-inspection tool, not Worker instrumentation.

## 3. Identity checks stopping traffic before the backend

This one the board **does** show, at two different points, and it is worth being precise about which:

1. **Inside the Worker (OBSERVED).** Every app Worker verifies the Access JWT itself, deny by
   default: `verifyAccessJwt()` in `phase1/src/access.ts`, called at the top of each handler. A failure
   emits `access.jwt.rejected` with `blocked: true`, and the board animates the red path back out
   through the response phases — the request never reaches D1, KV, R2 or the origin. Same for
   `access.service_token.denied` and `access.posture.verified` on the machine-to-machine and device
   paths.
2. **At Cloudflare's edge, before the Worker (DELAYED-ANALYTICS).** Access can deny or challenge a
   request before any Worker exists. The Worker cannot see that, so those decisions are replayed from
   the Access audit log by the policy feed (`phase1/src/journey/policy.ts`), tagged
   `DELAYED-ANALYTICS`, and drawn on the Access box.

There is no AWS or GCP backend in this platform for traffic to reach — the Worker *is* the compute — so
"stopped before it reaches AWS/GCP" is really "stopped before the Worker and its storage". The D1, KV,
R2 and AI boxes staying dark on a blocked request is the visible proof.

Gateway and DLP blocks are a third case: they happen on the device path before traffic reaches the
domain at all, so they animate on the device lane (Browser → WARP → Gateway → DLP) from Gateway
analytics, and are never claimed as observed.

## 4. Request timing, and comparing with another cloud

**What is measured.** Every emit can carry `ms`, taken from `Date.now()` deltas around the actual call:
TLS/Access verification, each D1 query, KV reads and writes, R2 gets, AI Gateway calls, the response.
These are real measurements inside the Worker, and the paused-inspection panel sums them per request
("Measured inside the Worker on this request: N ms across M boxes").

**What is not measured.** Edge time before the Worker starts (DNS, TLS handshake, DDoS, Ruleset Engine
phases, Access enforcement), browser time, and network round-trip from the client. Those are excluded
deliberately, and the panel says so, because a Worker cannot observe them.

**Why a side-by-side provider comparison is not built.** The multi-vendor view shows added hops and
crossings as an **illustration** — `phase1/src/journey/model.ts` states plainly that added hops and
latency are "illustrative, never a measurement of any vendor". Producing a real comparison would need
an equivalent instrumented stack on the other provider, with the same synthetic workload driven at the
same time from the same client, or the numbers are not comparable. That is a project, not a toggle.

A defensible middle ground, if it is ever wanted: publish the **Cloudflare-side measured total** per
request (which the board already computes) alongside a clearly-labelled modelled provider figure, and
never present the second as a measurement.
