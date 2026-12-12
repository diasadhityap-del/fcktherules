# FTRS KiriminAja Worker

This is the versioned source for the Cloudflare Worker `fucktherules-kiriminaja`.

## Bindings

- `KIRIMINAJA_API_KEY` — secret text; KiriminAja API token.
- `EVENTS` — KV namespace used for idempotency and Sandbox webhook timelines.
- `KIRIMINAJA_WEBHOOK_SECRET` — optional dedicated webhook token. When absent, the Worker validates the webhook using `KIRIMINAJA_API_KEY`, matching the documented Bearer-token callback format.
- `KIRIMINAJA_ENV` — optional plain text. Defaults to Sandbox; set to `production` only for a separately approved production rollout.

## Sandbox webhook flow

- Callback receiver: `POST /kiriminaja/webhook`.
- The Worker retains the inbound event and normalizes documented Express methods: `processed_packages`, `shipped_packages`, `finished_packages`, `returned_packages`, and `return_finished_packages`.
- Only order IDs matching `FTRS-SBX-...` are added to the Sandbox timeline.
- Admin read endpoint: `POST /api/sandbox/events` with `{"order_id":"FTRS-SBX-..." }`.
- Tracking and Sandbox-event read routes are blocked when `KIRIMINAJA_ENV=production`.

## Callback registration

KiriminAja documents a single callback URL per account. Do not replace an existing callback without checking the account's current callback arrangement. Register this receiver only after confirming that it is safe to use as the account callback.
