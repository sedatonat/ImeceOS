# Adding an e-document provider

ImeceOS produces e-invoices, e-archive invoices and e-despatch notes **independently of any provider**. Sending to GİB
(the Turkish Revenue Administration) goes through a private integrator (the provider). This folder holds the provider
adapters. For now there is only `mock` (test): it imitates the full flow and sends nothing to GİB.

## Layers

| File | Role |
|---|---|
| `../port.ts` | `EdocProvider` interface: `send`, `status`, `fetchInbox`, `cancel`, `answer`, `queryTaxpayer` |
| `../ubl.ts` | UBL-TR 1.2 XML (unsigned). The integrator applies the signature (XAdES, fiscal seal) |
| `../queue.ts` | Send queue: retries, permanent errors, idempotency key |
| `../service.ts` | Wires together the database store, the provider and the queue |
| `index.ts` | Provider registry and secret reading |
| `mock.ts` | Test provider (sample implementation) |

## Where do the secrets live?

The database holds **no secrets**. The organisation settings (`edoc_settings`) hold only a prefix, e.g. `EDOC_COMPANY`.
The server reads these environment variables with that prefix:

| Variable | Required | Description |
|---|---|---|
| `EDOC_COMPANY_ORG_ID` | yes | Id of the organisation these secrets belong to (`organizations.id`). Another organisation cannot use them even if it enters this prefix |
| `EDOC_COMPANY_USERNAME` | yes | Integrator user name |
| `EDOC_COMPANY_PASSWORD` | yes | Integrator password or API key |
| `EDOC_COMPANY_URL` | in production | Live service address |
| `EDOC_COMPANY_TEST_URL` | in test mode | Test service address |
| `EDOC_COMPANY_X_...` | no | Extra provider-specific fields (e.g. `EDOC_COMPANY_X_BRANCH`); passed to the adapter as `extra` |

On Vercel: Project › Settings › Environment Variables. On your own server: `.env.local` or the service definition.
Restart the application after a change.

## A new provider, step by step

1. **Contract and access.** Contract with the integrator, test account, API documentation; for production the fiscal seal
   or e-signature must be registered with the integrator. The integrator must have been selected on the GİB portal.
2. **File.** Create `providers/<code>.ts` (lower-case code, e.g. `foo`). Use `mock.ts` as the example:
   ```ts
   import { EdocError, type EdocProvider, type ProviderCredentials } from '../port';
   export function createFooProvider(c: ProviderCredentials, testMode: boolean): EdocProvider {
     return {
       name: 'foo', testMode,
       async send(req) { /* post req.xml to the integrator's sign + send endpoint */ },
       async status(kind, ettn, ref) { /* status query */ },
       async fetchInbox(since) { /* incoming documents */ },
       async cancel(kind, ettn, reason) { /* e-archive cancellation / e-invoice cancel-objection */ },
       async answer(ettn, accept, note) { /* accept/reject a commercial invoice */ },
       async queryTaxpayer(id) { /* query GİB's registered user list */ },
     };
   }
   ```
3. **Status mapping.** Map the integrator's status codes to `RemoteStatus` values:
   `processing` · `sent` (reached the buyer / handed to GİB) · `accepted` · `rejected` · `cancelled` · `error`.
4. **Error class.** Network error, timeout, 5xx, rate limit → `throw new EdocError(message, true)` (the queue waits and retries:
   1, 2, 4 … minutes, at most 8 attempts). Schema error, invalid VKN, authorisation error → `new EdocError(message, false)` (the document becomes "rejected").
5. **Idempotency.** A second `send` call with the same `idempotencyKey` must not send a new document. If the integrator
   supports it, send the key in a header; if not, query the status by ETTN first and return the document if it exists.
6. **Registration.** In `providers/index.ts`:
   - add `{ code: 'foo', label: 'Foo IT', needsKeys: true }` to the `PROVIDERS` list
   - add `foo: (s, c) => createFooProvider(c, s.test_mode)` to `FACTORIES`
7. **Tests.** Write the same tests as the mock provider ones in `tests/edoc-payroll.test.mjs`, with a fake `fetch` that
   imitates the integrator's responses. Tests never touch the real network.
8. **Environment variables** (table above) are set on the server.
9. **Screen.** `/app/edoc` › Settings: provider `foo`, prefix `EDOC_COMPANY`, **test mode on**. Send a test invoice and
   refresh its status. If all is well, turn test mode off.

## Send flow

```
draft ──(Send: reserve number, build XML, validate)──▶ queued ──(queue worker: send)──▶ sent
sent ──(status query)──▶ accepted | rejected        sent/accepted ──(Cancel)──▶ cancelled
```

- The queue worker is `/api/cron/edoc` (every 10 minutes) and the "Process now" button on screen.
- A send that fails permanently marks the document "rejected"; a new draft can be opened from the same source.
- When 8 attempts run out on temporary errors the document stays "queued"; "Send" starts retrying again.

## Known limits

- The XML is unsigned; the integrator signs it (most integrators have a "sign and send" service).
- The e-Archive daily report and e-ledger certificates are not part of this layer.
- Direct GİB integration (without an integrator) is not supported.
