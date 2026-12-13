# Billzio support review, 14 December 2026

This review covers local code, compiled Vercel handlers, mocked accounting flows and session requests. No production deployment, migration or balance adjustment was performed. See the [deployment guide](../DEPLOYMENT.md) for release checks.

## Support triage

| Report | What changed | What to verify |
| --- | --- | --- |
| Bank movement appears twice | The ledger now updates linked balances for receipts and vendor payments. The payment service still handles unlinked banks. | Compare the statement, linked ledger and bank balance for the same reference. Review entries posted before release separately. |
| Editing a payment loses the original | Reversal and replacement share a database transaction. | On a validation failure, reload the existing payment before retrying. Successful edits still create a replacement record with a new ID. |
| Receipt edit appears to save but values disappear | Single-payment references and receipt notes persist. Financial fields are read-only on edit. | Check the saved receipt after reopening. Split payments keep separate references. A void reverses the posting and cannot be toggled back to completed. |
| A voided receipt leaves an invoice paid | Newly voided completed receipts unwind invoice allocations, statement entries and journals together. | Check earlier voids for remaining allocations and outstanding balances. Avoid re-entering a payment until the original posting has been reconciled. |
| Session expires while several screens load | Concurrent requests share a cookie refresh and retry once. Temporary server failures preserve session state. | Record the time, HTTP status and request ID. Check that the frontend and API use the same site and that the API allows the frontend origin. Never collect tokens or cookies in a ticket. |
| API ping succeeds but the app fails | Ping now checks the function only. | Check the authenticated dashboard and backend logs separately. A passing ping gives no information about the database or schema. |

## Frontend follow-up

- Global search uses company records and skips deleted and protected results. It starts at two characters and returns up to five matches per category. Open the relevant module for records that require additional verification.
- If an older sales or inventory adjustment draft disappears, keep the original browser tab open. The old browser keys lacked ownership information and are no longer loaded automatically. Confirm ownership before recovering any draft. New sales drafts use the company, user and document type. Inventory adjustment drafts use the company.
- Profile updates preserve permissions when the response omits them. Logout and company or user changes clear cached queries. Invoice branding loads from the company profile and saves inside invoice settings.
- For local regression testing, run `npm test` in each app. After building the frontend and installing the root Playwright dependency and Chromium, run `node scripts/frontend-smoke.mjs` from the repository root. This checks 15 routes with local fixtures, including saving and reloading branding settings and requesting the invoice PDF with authorization. Run `node tests/controls.mjs` from the frontend directory for keyboard selection, scrolling, filtering, pagination and sorting. The fixtures cannot confirm production persistence or PDF output.
- During the follow-up, the live readiness endpoint returned HTTP 503 and Vercel logged a certificate-chain failure. The compiled handler with the Supabase CA returned HTTP 200 against the locally configured pooler and found no missing fields in the readiness check. Recheck the live endpoint after publishing. The local test does not prove the deployment uses the same database or environment settings.

## Remaining work

- Verify transaction rollback and concurrent payments on a disposable PostgreSQL database. The unit tests use mocks and cannot prove database locking behavior.
- Test a real browser session across the deployed domains, including email verification, logout, expiry and PDF download. Check Vercel function duration and Supabase connection usage under representative traffic.
- Check migration history and historical bank, cash and customer balances before applying any data repair. Review existing audit records for sensitive authentication payloads without copying them into tickets.
- Verify scheduled backup execution and durable storage separately. The Vercel storage service writes to a temporary directory. A local file alone is insufficient evidence of a recoverable backup.
