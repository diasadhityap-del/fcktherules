# FTRS × KiriminAja — Sandbox UAT Record

**Date:** 12 December 2026  
**System under test:** https://fucktherules.my.id/admin → Shipping Sandbox Lab  
**Environment:** KiriminAja staging/Sandbox (tdev.kiriminaja.com by default in the Worker)  
**Worker:** fucktherules-kiriminaja, deployed version 31  
**Safety boundary:** No Production API, no live customer orders.

## Test evidence already observed

| ID | Scenario | Observed result | Status |
|---|---|---|---|
| UAT-01 | Load courier master data | 21 couriers shown in Sandbox experiment history | PASS |
| UAT-02 | Calculate courier pricing | SPX Economy selected, service type 3 | PASS |
| UAT-03 | Submit a pickup request | Order ID FTRS-SBX-7057547772; pickup reference EPR-2111385248 | PASS |
| UAT-04 | Retrieve tracking by order ID | Worker v30 now merges Tracking API history with stored webhook history and maps finished_packages to delivered status code 300. Admin UI consumes webhook_latest. | IMPLEMENTED — awaiting browser retest |
| UAT-05 | Print shipping label | PDF opened; label contains sender/recipient, service, order ID, AWB, QR/barcode | PASS — Sandbox label |
| UAT-06 | Read normalized webhook timeline | Admin displayed two events for FTRS-SBX-7057547772: shipped_packages and finished_packages; Authorization diagnostic showed COCOK / bearer | PASS — live Simulator callback observed |
| UAT-07 | Register Sandbox callback | Callback URL registration accepted in Developer Sandbox UI; response text confirmed the URL was set | PASS |
| UAT-08 | Receive provider webhook | Admin showed 1 shipped_packages event for FTRS-SBX-7057506595 with Authorization COCOK/bearer; Admin later showed shipped_packages + finished_packages for FTRS-SBX-7057547772. Callback storage confirmed in KV. Simulator acknowledgement after Worker v29 fix still needs visual confirmation. | PASS — receipt/storage; acknowledgement retest pending |
| UAT-09 | Normalize webhook lifecycle events | processed_packages/shipped_packages/finished_packages received in Sandbox; method-based status mapping implemented for canceled_packages, returned_packages, problem_packages, and legacy return_finished_packages. | PARTIAL PASS — return/problem lifecycle still needs simulator coverage |
| UAT-10 | Production safety lock | Sandbox create, track, print, callback registration, and event-read routes contain Production guards | CODE REVIEW PASS |

## Sandbox identifiers

- Order ID: FTRS-SBX-7057547772
- Pickup reference: EPR-2111385248
- AWB: MOCK-FTRS-SBX-7057547772
- Courier: SPX Economy
- Service type: 3

The MOCK- prefix is explicitly a Sandbox/simulated AWB, not a production courier tracking number. The tracking result was Menunggu Pickup (105); no movement history was available when checked.

## Callback failure diagnosis — 12 December 2026

The first Developer Sandbox simulator attempt for FTRS-SBX-7057506595 displayed callback response success=false and the FTRS event timeline remained empty. Code inspection found the Worker Bearer-header parser had an over-escaped whitespace regex, so an Authorization header in the documented Bearer format would not be stripped before comparing the API key. Fixed and deployed in Worker version 29. The callback now returns an explicit success/error acknowledgement envelope, records non-secret authorization diagnostics per Sandbox order, and exposes the last attempt in Admin → Sandbox → 07B. The simulator replay and stored event still need to be verified.

## Tracking and callback UI update — Worker version 30

The Sandbox tracking endpoint now merges the Tracking API's history with the callback events stored in KV for the same FTRS-SBX order. It returns webhook_histories and webhook_latest. The Admin tracking view prefers the latest recognized webhook state, marks each history row as WEBHOOK or TRACKING API, and uses the documented event status mapping (processed 105, shipped 200, finished 300, canceled 900, returned 400, problem 500). A local browser note now remembers that callback registration was confirmed from this browser; it is explicitly not presented as a live provider lookup.

The merge has been deployed and syntax-checked. Event timestamps now prefer shipped_at for shipped_packages, finished_at for finished_packages, returned_at for returned_packages, and rejected_at for canceled_packages, falling back to date. Browser verification is still pending.

## Implemented callback flow

- Callback receiver: POST /kiriminaja/webhook
- Sandbox callback registration: Admin button DAFTARKAN CALLBACK SANDBOX
- Worker route: POST /api/sandbox/set-callback
- Provider endpoint: POST /api/mitra/set_callback
- Callback receiver URL: https://fucktherules-kiriminaja.gooletok.workers.dev/kiriminaja/webhook
- Callback authentication: dedicated KIRIMINAJA_WEBHOOK_SECRET if configured, otherwise the existing Sandbox API key as Bearer token.
- Event storage: KV binding EVENTS
- Timeline read: POST /api/sandbox/events with order_id.

The callback URL is registered per KiriminAja account and there can be only one configured callback. The Admin UI displays a confirmation warning before registration because a new URL may replace an existing Sandbox callback. The route refuses registration when KIRIMINAJA_ENV=production.

## Remaining UAT execution

1. In Admin → Sandbox → section 07B, press DAFTARKAN CALLBACK SANDBOX and accept the Sandbox-only confirmation.
2. Confirm the API response reports a successful callback registration.
3. Trigger a Sandbox shipment status event using the provider's order simulator or an available Sandbox event flow.
4. Press CEK EVENT WEBHOOK and verify the event is stored against the correct FTRS-SBX order.
5. Repeat an event to verify duplicates do not create duplicate timeline entries.
6. Verify all supported lifecycle methods: AWB generated, shipped, delivered, returned, and return finished.
7. Save screenshots and raw JSON responses as evidence, then attach/transfer the results into KiriminAja's supplied UAT template.

## Sign-off

**Current state:** Core Sandbox request, tracking, and label checks have passed. UAT is **not yet complete** because callback registration and live webhook delivery remain unverified. Production activation is not authorized by this test record.

## Browser verification — 12 December 2026, 16:20 WIB

- Admin Sandbox tracking request for order `FTRS-SBX-7057547772` returned the mock AWB and final delivered status (code 200).
- The merged timeline displayed 2 entries: a provider Tracking API event (raw code 106) and a webhook `finished_packages` event (normalized code 200).
- The webhook entry is stored and visible alongside the provider history. This confirms the tracking/webhook merge is working in the browser.
- The raw code 106 is retained from the provider Tracking API response; the Worker event-method mapping applies to normalized webhook events. Do not overwrite provider-native history codes without an explicit provider mapping reference.
- Both displayed event timestamps are `2026-12-12T13:39:09Z`, as supplied by the Sandbox simulator. The UI correctly preserves the source timestamp rather than fabricating a new delivery time.

**Verification result:** Tracking + webhook merge passed for this Sandbox order. Remaining lifecycle UAT (return, cancellation, problem shipment, duplicate delivery/event behavior) is still pending. Production remains disabled.
