# Ledgerly

A mobile-first e-wallet merchant operations system that runs free on Cloudflare Workers with a D1 database.

## Project layout

- `src/worker.js` — API (Hono) running on Cloudflare Workers
- `public/` — the app shell, served as Workers static assets
- `migrations/` — D1 schema migrations
- `seed/demo.sql` — optional local-only demo data
- `wrangler.jsonc` — Worker, assets, and D1 bindings

## Run locally

```bash
npm install
npx wrangler d1 migrations apply ledgerly --local
npm run db:seed:local
npm run dev
```

Open http://localhost:8787.

`npm run dev` runs the same Worker and D1 bindings locally through Wrangler, so no separate Node server is involved. Local database files live under `.wrangler/` and are ignored by git. No environment variables or API keys are needed: sign-in codes are generated on the device, and the demo account is password-only. Email (sign-up codes and password reset) is optional; see [Email](#email-sign-up-codes-and-password-reset). `wrangler.jsonc` sets `PRODUCTION=1`, which blocks the demo account; `npm run dev` turns it off locally with `--var PRODUCTION:0`.

## Deploy free to a workers.dev domain

Cloudflare gives every account a free `*.workers.dev` subdomain. Deployment is free on the Workers Free plan and needs no server of your own.

These steps are already completed for this project (the live database ID is in `wrangler.jsonc`); they apply to a fresh account or a fresh clone.

1. Sign in: `npx wrangler login`
2. Create the database: `npx wrangler d1 create ledgerly`
   Copy the printed `database_id` into `wrangler.jsonc`, replacing `00000000-0000-0000-0000-000000000000`.
3. Apply the schema: `npm run db:migrate`
4. Deploy: `npm run deploy`

Your app is then at `https://ledgerly.<your-subdomain>.workers.dev`. The subdomain is chosen once per account in the Cloudflare dashboard under **Workers & Pages**.

No secrets are required. Sign-in codes come from an authenticator app on the phone, so there is no SMS provider, no per-message charge, and no third-party account.

### About a "free domain"

Cloudflare does not include a free custom domain. Every account gets a free `*.workers.dev` address, which is permanent and does not expire. If you later want `ledgerly.com` or similar, Cloudflare Registrar sells domains at cost (roughly $10/year, not free); after adding it as a zone you can attach it to this Worker as a Custom Domain at no extra hosting cost.

## Updating a deployed app

This project is deployed at `https://ledgerly.marissebeulah.workers.dev`, and the database ID in `wrangler.jsonc` points at the live D1 database. Every `npm run deploy` replaces the live code in place: the URL and the data in D1 both stay the same.

- **UI or Worker code change:** `npm run deploy`
- **Schema change:** add a new file such as `migrations/0003_add_something.sql`, then `npm run db:migrate` followed by `npm run deploy`
- Never edit a migration that has already been applied; it is recorded and will not run again.
- There is no script that seeds the deployed database: the demo account has a publicly known password. Should it ever get there, `PRODUCTION=1` in `wrangler.jsonc` still blocks it from signing in.
- Do not change `name` in `wrangler.jsonc` unless you want a different URL; a rename deploys a new Worker and the old address stops serving the app.

The app version shown at the bottom of **Profile & Security** (currently `2.16.3`) tells you which build is live; bump it in `public/app.js` and `package.json` when you ship a change.

After a deploy, `npm run smoke` checks the live site read-only: it confirms the home page, manifest, service worker and bundled version are serving, and that every sign-in endpoint rejects a bad password or recovery code with 4xx instead of a server error. Pass a URL to check another environment (`npm run smoke -- http://127.0.0.1:8787`).

GitHub runs the receipt-parser and fee-rule tests (`npm run test:receipt`, `npm run test:fees`) on every push and pull request; see `.github/workflows/test.yml`.

## Subscriptions

Every store runs on a plan:

| Plan | Price | Access |
|---|---|---|
| Free trial | free | 7 days from sign-up (`TRIAL_DAYS`) |
| Monthly | ₱1,500 | 1 calendar month |
| Annual | ₱16,200 (10% off 12 × Monthly) | 12 calendar months |
| Lifetime | ₱25,000 | no end date |
| Free access | — | no end date, given by the admin |

Prices, trial length and the grace period are set at the top of `src/worker.js` (`PLANS`, `TRIAL_DAYS`, `GRACE_DAYS`). The app, the Plan & billing screen and the Terms page all read them from there.

- A paid plan keeps recording for 3 days after it ends (`GRACE_DAYS`); a trial has no grace.
- After that the store is **read-only**: people still sign in, view, print and export records and close their shift, but cannot record, void, sync balances, change wallets or fees, or invite cashiers. The server answers `402` with the reason.
- Records a phone made **offline** before the end still sync later: the cashier already handed over or took the cash for them.
- Plans never renew by themselves. Payments are recorded by the admin, and paid time starts when the current paid time or trial ends, so paying early never loses days.
- Stores that existed before 2.16 got **Free access**, so nobody was locked out by the update.

Owners see their plan, the prices, how to pay and past payments under **Plan & billing** (avatar menu, or the banner that appears during a trial, near the end of a plan, and once it has ended).

### Ledgerly admin

The person who runs Ledgerly gets a **Ledgerly admin** button in the avatar menu. It is a flag on the account. Emails listed in the `ADMIN_EMAILS` secret (comma-separated: `npx wrangler secret put ADMIN_EMAILS`) get it automatically when they sign up, once their address is confirmed with an emailed code (so only after email is set up). For an account that already exists, or before email is set up, set it by hand:

```bash
npx wrangler d1 execute ledgerly --remote --command "UPDATE users SET platform_admin = 1 WHERE email = 'you@example.com'"
```

From there: list and search every store; record a payment (plan, amount, method, reference); add days; give free access or a new trial; suspend a store (read-only, with a reason it sees); download one store's data as SQL; restore one store; delete a store. **Payment details & support contact** sets the payment instructions every owner sees, the support contact, and the business name shown on the Terms and Privacy pages. The admin's own store cannot be suspended or deleted from there.

### Restoring one store

**Restore…** on a store puts that store's records and wallet balances back as they were in a nightly backup, without touching any other store. Its people, plan and payments stay as they are now. Before every restore the store's current records are saved as a snapshot in the backups database, listed on the same screen, so a restore can be undone. Snapshots are kept six months.

### Deleting a store

For a customer who leaves and asks for their data to be removed: **Delete store** (type the store name to confirm) removes the store, its people, wallets, shifts and records, and its snapshots. Payments stay, as the platform's own sales records. Nightly backups still hold the data until they age out (up to six months), as the Privacy Policy says.

## Email: sign-up codes and password reset

With email set up, a new account confirms its email address with an 8-digit code before it is created (one person cannot start trial after trial with made-up addresses), and **Forgot password?** on the sign-in screen emails a code to set a new password. Signing in still needs the authenticator app, so a reset alone does not open a store.

Ledgerly sends mail through [Resend](https://resend.com). To turn it on:

1. Create a Resend account and verify a domain you own (Resend shows the DNS records to add).
2. Create an API key and store it: `npx wrangler secret put RESEND_API_KEY`
3. Add the sender to `vars` in `wrangler.jsonc`: `"EMAIL_FROM": "Ledgerly <no-reply@your-domain.com>"`, then deploy.

Until both are set, sign-up works as before without an email code, and password reset tells people to contact support. **Ledgerly admin → Payment details** shows whether email is ready. On a local dev server, `npx wrangler dev --var PRODUCTION:0 --var EMAIL_DEV_LOG:1` prints each email to the console instead of sending it.

## Terms and Privacy

`public/terms.html` and `public/privacy.html` are served at `/terms` and `/privacy` and linked from sign-up, the avatar menu and Plan & billing. Prices, trial length, business name and support contact are filled in from the server. Have them reviewed by a lawyer before charging customers; the refund rule (section 5 of the Terms) and the Lifetime definition (section 7) are business decisions to confirm.

## Nightly backups

Every night at 02:00 Manila time (the cron trigger in `wrangler.jsonc`) the Worker copies every table except sign-in sessions into a second D1 database, `ledgerly-backups` (binding `BACKUP_DB`), as SQL that replays into the main database. It keeps every night's copy for 14 days and Sunday copies for six months. The same job deletes expired sign-in sessions.

```bash
npm run db:backups                        # list the backups
npm run db:backups -- --day 2026-12-04    # download one to .d1-export/backup-2026-12-04.sql
```

To restore, take a copy of the current data first (`npm run db:export`, or note a Time Travel bookmark with `npx wrangler d1 time-travel info ledgerly`), then replay the file: `npx wrangler d1 execute ledgerly --remote --file=.d1-export/backup-2026-12-04.sql`. It replaces every table it holds, and everyone signs in again. Backups include password hashes and authenticator secrets, so keep the files private (`.d1-export/` is ignored by git). D1's own Time Travel also restores the main database to any minute in the last 30 days (`npx wrangler d1 time-travel restore ledgerly --timestamp=...`). The backups database lives in the same Cloudflare account; for a copy outside it, download one now and then.

## Rolling back a bad deploy

Cloudflare keeps version history for the Worker, so a bad release can be undone without touching your data.

```bash
# see what is live and which versions exist
npx wrangler deployments list

# roll back to a specific version ID
npx wrangler rollback <version-id> --message "Reason for rollback"
```

In the dashboard: **Workers & Pages** → `ledgerly` → **Deployments** → pick the version → **Rollback**. The first deploy of this repo is version `16d86b18-f325-41dd-a66d-0758dc4892e3`.

Rolling back restores **code only**. Applied migrations stay applied, and rows written after the bad deploy stay in the database. If a bad migration is the problem, roll the code back and ship a compensating migration rather than deleting data.

## Install as a phone app

Ledgerly includes PWA installation support:

- Android/Chrome: open the app, then tap **Install** (on the sign-in screen, or the install icon at the top) or use the browser's **Add to Home screen** menu.
- iPhone and iPad: iOS never offers an install prompt, so Ledgerly shows the steps itself: an **Install Ledgerly** card on the sign-in screen, a strip on the dashboard (which can be hidden), and the install icon at the top. In Safari: Share → **Add to Home Screen** → keep **Open as Web App** on → **Add**, then open Ledgerly from the new icon. Since iOS 16.4, Chrome, Edge and Firefox on iPhone can do the same from their Share menu; on older iOS only Safari can, and the guide says so.
- Links opened inside Messenger, Facebook, Instagram, TikTok and other apps load in that app's built-in browser, which cannot install anything. Ledgerly detects this and asks to open the page in Safari (iPhone) or Chrome (Android, with an **Open in Chrome** button), with a **Copy Ledgerly's link** fallback.
- An iPhone icon that opens Safari was added as a bookmark (for example with **Open as Web App** switched off). Remove it and add it again with the steps above.
- The installed iPhone app keeps its own sign-in and offline storage, separate from Safari: sign in once more there, and let records waiting to sync in Safari finish first.
- iPhones cannot share a screenshot into a web app (Web Share Target is Android only), so on iPhone use **Scan screenshot** and pick the screenshot from Photos.
- Installed mode opens in portrait fullscreen and uses offline shell caching.
- The phone's **Back** button stays inside Ledgerly: it closes an open sheet, goes from Cash-In, Cash-Out, Load or Reports back to the dashboard, and from the sign-up form back to sign in. On the dashboard or the sign-in screen the first Back shows "Press back again to close Ledgerly"; only a second Back within two seconds closes the app.
- Fonts, icons, QR libraries, and app assets are self-hosted from `public/`; the app makes no third-party CDN requests and can load its shell while offline.
- API operations require network connectivity.

## Static files

Browser assets live in `public/` and are served from the site root. Source files, migrations, and package files are outside that folder, so they are not exposed over HTTP.

Cloudflare serves those files directly, without running the Worker, except `/api/*`, `/share-target` and `/vendor/*` (`run_worker_first` in `wrangler.jsonc`). Their security headers come from `public/_headers`, which must match the Worker's: when you change `CONTENT_SECURITY_POLICY` in `src/worker.js`, change `public/_headers` too. `npm run smoke` checks that the two agree.

## Demo account

Local development only, after running `npm run db:seed:local`:

- Email: `cashier@ledgerly.local`
- Password: `Ledgerly123!`

The seed creates an account with a publicly known password and no second factor, so it is for local testing only: there is no script that runs it against the deployed database, and `PRODUCTION=1` blocks the account there.

## Account security

Select **Create a new account** on the sign-in screen and choose a password of at least 12 characters. Ledgerly then shows a QR code: scan it with any authenticator app (Google Authenticator, Authy, Microsoft Authenticator, 1Password, …) and enter the 6-digit code it displays. The account exists only once that code is confirmed, and every future sign-in asks for the current code after the password. An account whose setup was started but never confirmed cannot sign in with the password alone; signing up again with the same email and password shows a new QR code.

This is a standard TOTP (RFC 6238) second factor, implemented with WebCrypto in the Worker:

- No SMS provider, no API keys, no per-code cost, no phone number required.
- The shared secret is generated in the Worker and stored in the `users` table; the code is computed by the Worker and compared against the app's code within a ±30-second window.
- A code can only be used once: the counter step of every accepted code is recorded in `totp_last_step` and older steps are rejected, so a code cannot be replayed.
- Phone number is optional and is stored only as profile information; it is never used for verification.

### Recovery codes

Enrollment also issues eight one-time backup codes, shown once under the QR code. They are stored only as SHA-256 hashes, are case-insensitive, and each one stops working after a single use. On the sign-in code screen, **Use a recovery code instead** swaps the 6-digit field for a backup code, and the toast afterwards reports how many codes are left.

Codes are shown only once, so save them when they appear. If they are lost, **Backup recovery codes** in **Profile & Security** issues a fresh set and invalidates the old ones (limited to 5 requests per hour); the button also shows how many unused codes remain. Signing up again with the same email before confirming enrollment restarts setup with new codes.

Changing phones? **Replace authenticator app** in the same menu asks for your password, then shows a new QR code and a new set of recovery codes. The new secret is held as pending: two-factor sign-in stays on and the old entry in your authenticator app keeps working until the new code is confirmed. Confirming it switches over and signs out every other device.

Signing up again with an email whose account has no second factor is refused unless the password matches that account, or the account is an empty signup with no wallet details or transactions. This stops anyone who knows the email from re-enrolling the account and taking over its ledger.

### If everything is lost

With the authenticator app gone and every recovery code used, sign-in is blocked. Recover the account by clearing the second factor directly in the database, for example:

```bash
npx wrangler d1 execute ledgerly --remote \
  --command "UPDATE users SET totp_secret = '', totp_enabled = 0 WHERE email = 'you@example.com'"
```

Then sign in with the password alone and choose **Replace authenticator app** (or register the same email again **with the same password**) to enroll a new authenticator. Until that is done the account signs in with its password only, so finish it right away. Deleting the account's rows also works, at the cost of its transaction history.

The dashboard shows a **Sign-in protection** strip with the authenticator status and how many backup codes are left; it turns amber at two codes or fewer and red at zero. **Manage** opens the same account sheet. The profile, second-factor status, recovery codes, authenticator replacement, password change, and sign-out controls are in the top-right avatar menu. Passwords cannot be viewed; they are stored as PBKDF2-SHA256 hashes. Password changes revoke other active sessions.

`wrangler.jsonc` sets `PRODUCTION=1`, which disables the local demo account should it ever exist in the database. Sign-in requests also pass Cloudflare's rate limiter (`AUTH_LIMITER`): 20 a minute per IP address and sign-in step, counted across all of Cloudflare's servers, after which the app answers "Too many attempts. Wait a minute and try again."

**Important:** Ledgerly is a local/demo merchant system, not a regulated wallet or an integration with GCash, Maya, GoTyme or MariBank. Wallet balances are read from a screenshot with on-device OCR or entered manually, and the amount is saved only after the user confirms it; cash-in/cash-out records are created only after the user confirms them. Ledgerly cannot verify a transfer in any of these apps or guarantee that an app shortcut opens the send screen; check the wallet app before recording a payment or handing over cash. Wallet account details and uploaded QR images are stored in D1 without encryption at rest. Do not use this app to hold funds or store sensitive credentials.

## Moving to another Cloudflare account

Sign in to the destination account first (`npx wrangler login`), create a database there, and decide whether to carry the data across.

```bash
# 1. from the current account: dump the tables to SQL
npm run db:export            # writes .d1-export/ledgerly-data.sql

# 2. log in to the destination account, then
npx wrangler d1 create ledgerly
#    put the new database_id (and account_id) into wrangler.jsonc

# 3. apply the schema, then replay the data
npm run db:migrate
npx wrangler d1 execute ledgerly --remote --file=.d1-export/ledgerly-data.sql

# 4. deploy
npm run deploy
```

The export is plain SQL built from the live tables, and its `DELETE FROM` lines replace existing rows, so replay it only into an empty or disposable database. It contains password hashes, authenticator secrets, session tokens, and recovery-code hashes: keep `.d1-export/` private (it is gitignored) and delete the file once the import succeeds.

## Two accounts side by side

`wrangler.secondary.jsonc` is a copy of the deployment config aimed at a second Cloudflare account, so both can run the same code without editing the original file.

1. Log in to the second account (`npx wrangler login`), then `npx wrangler whoami` for its **Account ID**.
2. `npx wrangler d1 create ledgerly` and copy the printed `database_id`.
3. Put both values into `wrangler.secondary.jsonc`, replacing the placeholders.
4. `npm run db:migrate:secondary` then `npm run deploy:secondary`.

Neither account's secrets are stored in the repo; `wrangler.jsonc` stays pointed at the original account, so `npm run deploy` is unaffected. To copy data into the second account, replay an export with the secondary config:

```bash
npx wrangler d1 execute ledgerly --remote --config wrangler.secondary.jsonc --file=.d1-export/ledgerly-data.sql
```

## Wallets: GCash, Maya, GoTyme and MariBank

A store can run four wallets side by side: **GCash**, **Maya**, **GoTyme** and **MariBank**. Each one works the same way, with its own account name and number, QR, synced balance, service-fee tiers and receipt references. The owner opens **Wallets** on the dashboard (or **Manage** under Wallets in Profile & Security) to turn each one on or off and to set its **Number & QR** and **Service fees**. Saving a wallet's details also turns it on. At least one wallet stays on; turning one off hides it from the switcher but keeps its details, balance and records, so turning it back on picks up where it left off.

When more than one wallet is on, the dashboard, Cash-In and Cash-Out screens show a switcher with each wallet's balance. Everything on the screen then follows the chosen wallet: the balance, QR, **Open** button, fee tiers, cash-in calculator, review labels and the balance it records against. The phone remembers the last wallet chosen. Every record carries its wallet (shown on the ledger card, the receipt, the printed report and the CSV), and voiding a record gives the balance back to the wallet it used. The ledger and export can be filtered to one wallet.

Migration `0008_multi_wallet.sql` moves each store's GCash wallet, unchanged and still on, into the new `wallets` table, and adds Maya, GoTyme and MariBank turned off. It renames the transaction column `gcash_reference` to `receipt_reference`; a receipt reference is now unique per wallet in a store, so the same number on a GCash receipt and a Maya receipt are two different receipts. Requests that name no wallet are GCash, so a phone still running 2.12, and records it queued offline, keep working.

**Open Maya**, **Open GoTyme** and **Open MariBank** work like **Open GCash**: each hands off to a link the app itself accepts from a browser, so the app opens straight to its home screen. Each link was read from the app's Android manifest or from the app-link records its company publishes (`assetlinks.json` and `apple-app-site-association`):

| Wallet | Android (intent to the app's package) | App link (fallback and iPhone) |
| --- | --- | --- |
| GCash | `gcash://com.mynt.gcash/app` (`com.globe.gcash.android`) | `gcash.onelink.me/GWEy` |
| Maya | `paymaya://walletdashboard` (`com.paymaya`) | `www.maya.ph/app/walletdashboard` |
| GoTyme | `https://gotyme.onelink.me/YCuh` (`ph.com.gotyme`) | `gotyme.onelink.me/YCuh` |
| MariBank | `seabankph://app/main` (`ph.seabank.seabank`) | `app.seabank.ph/app/main` |

If an app is not installed, Android returns to Ledgerly with a message (GoTyme's link goes to its Google Play page instead). Under each **Open** button, **Use {wallet}'s app link** is the fallback for a browser that refuses the hand-off. On iPhone, GCash opens through its scheme and the other three through their app links. A wallet company can change these links in a later app update; if an **Open** button stops working, the app link under it still opens the app or its store page. The receipt reader also understands the letter-and-digit references Maya prints (`6A1B 2C3D 4E5F`) and the **Transaction ID** / **Transaction reference** labels used by MariBank and GoTyme; as with GCash, always check what it read before recording.

The rest of this section describes GCash; the other wallets follow the same steps in their own apps.

### GCash

Choose **Wallets** → **Number & QR** on GCash to save the GCash account name and mobile number and upload or camera-scan the QR customers should pay. Scanned/uploaded QR content is recreated locally for a sharper display when it can be decoded; otherwise Ledgerly keeps the image fallback.

**Sync balance** offers three ways to fill in the number:

- **Scan screenshot** — take a screenshot in GCash, then pick it from the gallery. Ledgerly runs OCR on the phone, finds the balance near the word "Balance", fills the amount, and asks you to confirm before saving. The screenshot is never uploaded.
- **Share to Ledgerly** — on Android, after installing the PWA, share a screenshot from the gallery or the screenshot preview straight to Ledgerly. The service worker holds the image in the browser cache only until the sync sheet reads it, then deletes it.
- **Paste or type** — copy text from GCash and tap Paste, or type the amount manually.

**Open GCash** hands off to GCash's own browser-safe deep link (`gcash://com.mynt.gcash/app`) through an Android intent. A plain `MAIN`/`LAUNCHER` intent does not work: GCash's launcher activity is not exported to browsers, so Chrome refuses it and opens the Play Store instead. The deep link used here is the same one GCash's website uses for its "Open GCash in the app" button. If the hand-off fails, a **Use GCash's app link** fallback (GCash's AppsFlyer OneLink) opens the app or its store page, and if GCash is not installed the intent returns to Ledgerly with a message. Ledgerly never asks for, stores, or passes your GCash MPIN: the MPIN is entered only inside GCash, no launch link accepts an MPIN, and any app that asks for one should be treated as a phishing risk. The first scan downloads the offline OCR engine (about 7 MB) once; later scans use the cached copy.

**How screenshots are read.** Tesseract (bundled, on the phone) reads each receipt or balance screenshot up to three times, each tuned for a different problem: at 760 pixels wide with sparse-text layout, which catches big headline amounts such as `₱500.00` that ordinary block layout skips; at 1000 pixels with block layout, which keeps each label beside its value; and, when the first two disagree, at 1280 pixels after a local-contrast step that turns light text on dark or coloured backgrounds into dark text on white. The reads are merged field by field: the amount, reference, number, fee and name most reads agree on win, and a reference read three ways is settled character by character. The parser also takes `£`, `$` or `€` as a misread peso sign, keeps letter prefixes and letter-and-digit groups in references (`GT5582…`, `8B65 A588 4166`), drops a date glued onto a reference, joins a 13-digit GCash reference that wraps onto the next line, pairs labels and values that were read as two separate columns, prefers a plain **Amount** over a **Total** that includes the fee, never takes a day of the month for an amount, and ignores masked names (`MA*** S.`). It is checked against real GCash, Maya, MariBank and GoTyme receipts: MariBank's six-digit reference numbers and its struck-out fee marked FREE (read as no fee), GoTyme's lettered references (`ITR…`) and its InstaPay Trace ID (used only when no reference number shows), a GCash account number that is not a mobile number, and dates with times such as `11 Jan 2026, 09:45` or `January 5, 2026 at 9:15 AM`. The contact picture in front of a name is ignored, and a number inside a description (a card refund's, for example) is never taken as the reference. Clear screenshots take two reads, harder ones three.

This is still a best-effort reader, not a GCash API. A web app cannot read another app's screen, and GCash does not publish a balance API. If GCash blocks screenshots on a particular screen, the OCR step has nothing to read and the amount must be entered manually. Fully automatic background syncing would require a separate native Android app with an Accessibility Service (and would depend on GCash's terms and on that screen being readable); Ledgerly does not include one.

For cash-in, step 1 is a calculator: enter the cash the customer hands you and whether the service fee is included in it. Ledgerly shows exactly how much to **send in GCash**, the fee you keep, and the cash to collect (₱1,000 with the fee included and a ₱10 fee → send ₱990; with the fee on top → send ₱1,000 and collect ₱1,010). Then tap **Open GCash**, complete **Send Money** for that amount, download or screenshot the receipt, and tap **Add receipt**. The receipt is read on-device and the review sheet fills in the amount, fee, customer and GCash reference; it warns if the receipt amount differs from the plan.

The amount recorded is always the amount on the GCash receipt, because that is what actually left (cash-in) or reached (cash-out) the wallet, so Ledgerly's balance stays in step with GCash. The fee only changes the cash: collected on top of a cash-in (customer pays receipt + fee), kept back on a cash-out (cash to hand = receipt − fee). For cash-out, show the saved QR for the customer to scan, then add the received GCash receipt the same way. The app shortcut may open GCash at its home screen instead of pre-filling a recipient or amount.

The **GCash reference** from the receipt is saved with the record, and a store cannot record the same reference twice on the same wallet: a second attempt is refused and names the existing Ledgerly reference. Spaces and dashes are ignored, so `5011 2233 4455` and `501122334455` match.

Migration `0004_gcash_only.sql` carries over each user's GCash balance and permanently drops the old `bank_accounts` and `user_rail_balances` tables. Back up the database first if those legacy records must be retained elsewhere. Previous transactions remain in the ledger with their original rail labels; new transactions are recorded as GCash.

## Service fees

Choose **Service fees** on the dashboard (for the wallet shown), or **Wallets** → **Service fees** on any wallet, to set that wallet's cash-in and cash-out fee tiers. Each wallet has its own tiers. Each tier covers an amount range: the first starts at ₱0, **Amount up to** closes a tier, and the last tier applies above every boundary. For example, three tiers — up to ₱500 → ₱5, up to ₱1,000 → ₱8, above ₱1,000 → 2% — charge ₱5 on a ₱300 transaction and ₱30 on a ₱1,500 one. A tier charges either a fixed peso amount or a percentage, and percentage fees can be rounded to the nearest peso. The tiers only supply the default: the review sheet fills in the tier fee for the amount on the receipt, and the cashier can still change the exact fee before recording.

**Wallet fees.** A fee printed on a wallet receipt is what the wallet charged, not this store's service fee, so it never replaces the tier fee. On a cash-in, the review sheet puts it in **GCash fee charged to you** (or Maya, GoTyme, MariBank): it comes off the wallet's recorded balance together with the amount, and the customer's cash does not change. Change it to 0 if the store did not pay it. A cash-out's receipt fee was the customer's, so it is not recorded. The ledger shows each wallet fee and the total paid in the range, the CSV has a **Wallet Fee PHP** column, and voiding a cash-in returns both the amount and its wallet fee to the balance.

**Load.** Buying load for a customer works like a cash-in: you send from the wallet and the customer pays cash. On the **Load** tab, tap **Open GCash** (or the wallet shown), buy the load for the customer’s number, screenshot the receipt and tap **Add receipt**. Ledgerly reads the promo (for example "NEW SAYA ALL 99"), the load amount, the convenience fee, the number loaded, the contact name when GCash shows one, and the reference; the copy icon beside a GLoad reference is not read as a digit. The convenience fee goes in **GCash fee charged to you**, so the wallet goes down by the load plus that fee, and the customer pays the load plus your service fee (₱99 load, ₱3 convenience fee, ₱5 service fee: GCash −₱102, cash +₱104, earnings ₱2). The service fee starts from the wallet’s fee tiers and can be changed on the review sheet. The customer’s name is optional for a load ("Load customer" is saved when it is empty). Load records get an `LOD-` reference, their own **Load** filter and total in the ledger, and `load` in the CSV’s Type column with the promo in a **Product** column. A load is stored as a cash-in with category `load` (migration `0010_load.sql`), so the balance check, voids and the cash drawer treat it exactly like one.

## Reports

Choose **From date** and **To date** to view an inclusive transaction date range. Dates and times are in Philippine time (UTC+8): timestamps are stored in UTC, and the server converts them for date filters, "today", and the CSV, so a cash-in at 1:30 AM is reported on that day. Set the Worker variable `UTC_OFFSET_MINUTES` to use another offset.

Every record moves the wallet and the drawer in opposite directions, and the ledger shows both. **Cash-in** (the customer asks for wallet money): you send from the wallet, so its amount shows as **−**, and you collect cash, shown as **Cash +** (receipt + service fee). **Cash-out** (the customer sends you wallet money): the wallet amount shows as **+**, and the cash you hand over shows as **Cash −** (receipt − service fee). A **load** moves both like a cash-in. The totals show Cash-In sent, Cash-Out received, Load sent and Service fees, then **Wallet change** (cash-outs − cash-ins − loads − wallet fees), **Cash change** (the drawer over the range) and **Earnings** (service fees − wallet fees paid). The printed report has the same totals and a Wallet amount, Wallet fee, Service fee and Cash column for each record.

These totals are calculated by the server over the whole range. The list shows the latest 500 records; when a range has more, a note says so and **Export** gives the full list.

CSV exports include each record's **Wallet** and **Receipt Reference** (older records keep their original label), the cash that moved through the drawer (**Cash PHP**, + collected, − handed out), the signed wallet movement (**Wallet Change PHP**, − sent with its wallet fee, + received), who recorded each record, local time, and void details, plus fee-audit columns: the tier the amount falls in under that wallet's current fee settings, the fee that tier charges, and whether the recorded fee matches it (`Yes`/`No`). A `No` means the cashier changed the fee on that transaction.

### Voiding a record

A record entered by mistake (a duplicate, a wrong amount) can be voided from the ledger with a reason. It stays in the ledger marked **Voided** with who voided it and why, drops out of every total and the shift's expected cash, and its effect on the recorded balance of the wallet it used is undone. Its receipt reference is freed, so the transaction can be recorded again correctly. The owner can void any record; a cashier can void only their own.

## Cash drawer shifts

**Open shift** on the dashboard asks for the cash in the drawer. While the shift is open, the dashboard shows the expected drawer cash: starting cash + cash collected on cash-ins (receipt + fee) − cash handed out on cash-outs (receipt − fee). **Close shift** asks for the counted cash and shows whether the drawer balances or is over or short; the result is kept in **Shift history** (owners see every cashier's shifts, cashiers their own). Each cashier has their own shift, and a shift cannot be closed while records are still waiting to sync on that phone.

## Team: cashiers sharing the store's wallets

Each account belongs to a store. The person who signs up without an invite code becomes the store's **owner**; migration `0007_stores_shifts_offline.sql` made every existing account the owner of its own store, with its wallet, fees and ledger unchanged.

The owner opens **Team** and taps **Create invite code**. The cashier chooses **Create a new account**, enters the code in **Store invite code**, and sets up their own password and authenticator. Codes work once and expire after 7 days. Cashiers record cash-ins and cash-outs, sync the balance, show the QR, and run their own shifts on the store's shared wallets and ledger; only the owner can turn wallets on or off and change their details, QR codes, fees and the team. Two people recording at the same moment both succeed: the balance moves relative to its current value. **Remove** signs a cashier out at once and blocks their sign-in; their past records keep their name.

## Recording while offline

If the phone has no connection when a cash-in or cash-out is recorded, Ledgerly saves it on the phone (browser storage), shows the receipt marked **Waiting to sync**, and a banner counts what is waiting. Records upload automatically when the connection returns, keeping the time they were made. Each carries a unique id, so a retry is never stored twice. A record the server refuses (for example a duplicate receipt reference, or a cash-in above the recorded balance) stays on the phone marked **needs attention** until it is retried after a balance sync, or discarded.

A phone that was signed in also opens offline on its last saved data, so recording can continue. Viewing reports, exporting, shifts and settings need a connection. Signing out keeps unsynced records on the phone; they upload at the next sign-in to the same account there.

## Free-plan notes

- Workers Free: 100,000 requests/day and 10 ms of metered CPU per request. Password hashing uses native WebCrypto PBKDF2, which runs in the runtime's native crypto layer rather than metered JavaScript. Authenticator codes use native HMAC-SHA1 the same way. PBKDF2 is capped at 100,000 iterations because the Workers runtime rejects higher iteration counts at runtime, not at build time, so raising it makes every password check fail in production.
- D1 Free: several million row reads per day and 5 GB storage. See https://developers.cloudflare.com/d1/platform/pricing/ for current limits.
- Sign-in rate limiting uses Cloudflare's Rate Limiting binding (free on Workers Free), plus a stricter per-isolate count in Worker memory.
- Cron triggers are free; the nightly backup reads every row once a night and writes one row per 600 KB of SQL.
- The old SQLite file (`ledgerly.db`) is not used by this version and its data is not migrated automatically.
