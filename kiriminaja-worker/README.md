# FTRS KiriminAja Worker

This is the versioned source for the Cloudflare Worker `fucktherules-kiriminaja`.

## Bindings

- `KIRIMINAJA_API_KEY` — secret text; KiriminAja API token.
- `EVENTS` — KV namespace used for idempotency and Sandbox webhook timelines.
- `KIRIMINAJA_WEBHOOK_SECRET` — optional dedicated webhook token. When configured, the Worker accepts either this token or `KIRIMINAJA_API_KEY` as the incoming Bearer credential; keep the dedicated secret separate from the API key where provider configuration allows.
- `KIRIMINAJA_ENV` — optional plain text. Defaults to Sandbox; set to `production` only for a separately approved production rollout.

## Sandbox webhook flow

- Callback receiver: `POST /kiriminaja/webhook`.
- The Worker retains the inbound event and normalizes lifecycle methods: `processed_packages`, `shipped_packages`, `finished_packages`, `returned_packages`, `return_finished_packages`, `canceled_packages`, and `problem_packages`.
- Only order IDs matching `FTRS-SBX-...` are added to the Sandbox timeline. Duplicate callback deliveries are deduplicated by order, method, AWB, event timestamp, reason, and sorting code; retries without provider timestamps also use a stable empty event-time signature.
- Admin read endpoint: `POST /api/sandbox/events` with `{"order_id":"FTRS-SBX-..." }`.
- Tracking and Sandbox-event read routes are blocked when `KIRIMINAJA_ENV=production`.

## Callback registration

The authenticated Sandbox UI provides DAFTARKAN CALLBACK SANDBOX, which calls the Worker route POST /api/sandbox/set-callback. The Worker forwards POST /api/mitra/set_callback to the Sandbox host and hard-locks the route when KIRIMINAJA_ENV=production. The UI shows a confirmation because KiriminAja allows only one callback URL per account; a new registration may replace an existing Sandbox callback. No Production callback is touched by this route.
