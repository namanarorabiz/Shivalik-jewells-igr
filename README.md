# Shivalik Jewellers

A single-business tax invoice application. React, TypeScript and Vite run in the browser. One Cloudflare Worker serves the built assets and API. D1 stores business settings, invoices, products, sequences and audit events. The dashboard opens directly.

**Anyone who can reach an unprotected deployment can read all customer and bank data, export backups, change settings, issue invoices and cancel them.** A secret URL, rate limiting and same-origin checks do not control access. Set up external protection before entering real data. There are no app accounts or credentials.

## Install and run locally

Use Node.js 24 LTS, npm and a current browser. Run commands in the project directory.

```sh
npm ci
npm run dev
```

Open http://localhost:8787. The script type checks both targets, builds the client, applies migrations to a local D1 database and starts Wrangler. No remote database ID is needed for local testing. Wrangler keeps local records under .wrangler/state. Keep this directory private. Rebuild with npm run build after frontend changes. Restart Wrangler if it misses new assets. Local records are separate from remote D1.

In Business Settings enter the registered business name, address, primary phone, state and GSTIN. All five are required before issue. Add the bank and contact information to print, check jurisdiction, rates, units and numbering and save. Review your obligations with a GST professional. GSTIN validation checks format and state, not registration with a government service.

## Verification

```sh
npm test
npm run build
npm run integration
npx wrangler deploy --dry-run
```

The integration runner creates fresh temporary local D1 storage and needs free ports 8789 and 9239. Run it on Linux or macOS. For additional Chromium and Poppler checks install Chromium and pdftotext, then run

```sh
PDF_CHECK=1 npm test
CHROME=/usr/bin/chromium BROWSER=1 PDF_CHECK=1 npm run integration
```

Use the actual Chromium executable path. Only run the browser test on a trusted local test machine. This test script uses a headless Chromium process without its sandbox. It uses synthetic records in the temporary database. No records are seeded in the application. Test browser printing, downloads and file permissions on your own phones before going live. The Download action requests an attachment directly. The browser and its settings determine the final file location and prompts.

## Create and deploy

Use a Cloudflare account with Workers and D1 permissions. Wrangler sign-in is for deployment administration only.

```sh
npx wrangler login
npx wrangler whoami
npx wrangler d1 create shivalik-jewellers
```

If Wrangler offers to add another binding, decline it. Open wrangler.toml. In the existing [[d1_databases]] block replace the database_id comment with the exact database_id line printed by the create command, including quotes. Keep DB as the binding and shivalik-jewellers as the database name. Never put credentials in source control. Verify that Wrangler is using the intended account.

```sh
npx wrangler d1 migrations apply DB --remote
npm run build
npx wrangler deploy --dry-run
```

### Optional hosting protection with Cloudflare Access

For a private deployment use a domain managed by Cloudflare. Before deploying, in Zero Trust open Access controls, Applications, Add an application, Self-hosted. Enter the exact invoice hostname and cover all paths, including /api. Add an Allow policy restricted to the owner's email or identity group. Choose an identity provider, such as Cloudflare one-time PIN. Avoid public bypass policies. Enable Access cookie delivery to the application hostname.

At the top of wrangler.toml, before [assets], set workers_dev = false and configure routes with a Custom Domain object. Replace the example hostname with your own.

```toml
workers_dev = false
routes = [{ pattern = "invoices.example.com", custom_domain = true }]
```

Keep preview_urls = false and verify there are no alternate public routes. If using workers.dev instead, enable Access for that endpoint under Workers & Pages, your Worker, Settings, Domains & Routes. Until Access is enabled that endpoint is public. Verify both the dashboard and /api/backup in a signed-out private window before putting in any private data. Only the external hosting layer handles identity.

### Publish

```sh
npm run deploy
```

This builds the frontend and deploys the Worker with dist assets. Check the URL Wrangler reports. Confirm protection, then complete Business Settings. Verify the expected invoice prefix and next number before the first real sale. Use local D1 for trial issues because issued numbers are permanent.

### Update an existing installation

Download JSON and CSV backups from Business Settings and keep them encrypted. For a restorable D1 SQL dump outside the repository, run

```sh
npx wrangler d1 export DB --remote --output=../shivalik-backup.sql
```

Pull the new code and retain the same account, binding and database ID. Review new migrations. Run

```sh
npm ci
npm test
npm run build
npm run integration
npx wrangler d1 migrations list DB --remote
npx wrangler d1 migrations apply DB --remote
npm run deploy
```

Never re-create the database for a release. D1 data survives builds, deployments, browser resets and device changes. Preserve historical PDF template implementations if adding a new version. For recovery use D1 Time Travel or restore a SQL export into a fresh database and verify it before changing the production binding. The app JSON backup is a structured archive, not an automatic restore operation.

## How issuance works

- Draft recovery uses localStorage on this browser. Clear Form removes the draft. Avoid shared browser profiles. Business data and saved invoices always come from D1.
- The Worker validates the payload, recalculates every amount, then commits the counter, invoice, product rows and audit entry in one D1 batch. A retry with the same draft ID returns the saved invoice. A different payload with that ID returns a conflict. Do not start a second draft to retry an uncertain save. Check Recent Transactions first.
- Nominal numbers are previews. The final number comes from the atomic allocation. Continuous mode starts at SJ/0001. Financial year mode uses the April–March year of the invoice date and adds a year segment such as SJ/2627/0001. Starting number is a floor. Lowering it never rewinds a used sequence. Prefix changes keep the current counter.
- Prices and amounts use integer paise. Quantities use thousandths. Rates in database tax columns use hundredths of one percent. Product extensions and tax components round half up to the nearest paise. GST applies to goods plus fixed making charges. Auto uses supplier state and place of supply. Changing the overall default percentage fills IGST and splits the local rates, which can then be edited independently. Use the manual structure for overrides.
- Dashboard counts include cancelled records. Billing excludes them and uses invoice dates in IST. The history summary and CSV reflect all filters including status. Select Issued to see active invoices only. Cancellation records the reason, time and audit event. Reprinting retrieves the original invoice unchanged.
- A4 PDFs use the same pdf-lib layout for draft and saved documents. The preview renders real PDF pages via a lazy-loaded PDF.js worker. Signed copies and stamps are physical. Use Latin-script entries with standard punctuation for the built-in Helvetica fonts. The form supports up to 200 items, 500 characters per product description and 340 for the customer address. Large PDFs and full-history exports consume memory. Monitor Worker CPU, D1 and response limits as history grows. The JSON archive includes business_settings, invoices, invoice_items, invoice_sequences and audit_logs. CSV is a transaction summary in rupees.
- API requests are limited to 120 per minute per client IP per Cloudflare location. Mutations require same-origin JSON. Customer responses use no-store. Keep backups and Worker logs private.

## API

| Method and path | Purpose |
| --- | --- |
| GET /api/dashboard | IST summaries and five latest records |
| GET /api/settings | Settings and proposed number, optional date |
| PUT /api/settings | Validate and save all settings |
| GET /api/invoices | Filtered summary and ten rows per page |
| POST /api/invoices | Issue using a draft UUID key |
| GET /api/invoices/:id | Original settings, products, totals and current status |
| GET /api/invoices/:id/pdf | Download the original A4 document |
| POST /api/invoices/:id/cancel | Record a required reason |
| GET /api/invoices/export | CSV for every matching row |
| GET /api/backup | Full JSON archive |

List and export parameters are q, date, month, from, to and status. Dates use YYYY-MM-DD, month uses YYYY-MM and status is Issued or Cancelled. The list also accepts page starting at 1. See src/core.ts for the payload schemas and defaults.
