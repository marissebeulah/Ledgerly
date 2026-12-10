# Ledgerly

A mobile-first e-wallet merchant operations system. The server (Hono) runs free on [Netlify](https://www.netlify.com) and keeps its data in [Turso](https://turso.tech), a hosted SQLite database.

## Project layout

- `src/app.js` — the API and server (Hono), independent of the host
- `netlify/functions/` — the hosted server on Netlify: `api.mjs` answers `/api/*` and `/share-target`, `nightly.mjs` runs the nightly job; `netlify.toml` and `public/_headers` configure the site
- `src/node.js` — the local development server (Node)
- `src/platform/` — what the host provides: the database layer (`d1.js`; Turso over HTTP in `hrana.js`, a local SQLite file in `sqlite-local.js`), static files from `public/` for local development (`assets.js`), the sign-in rate limiter, and settings (`env.js`)
- `public/` — the app shell and static files
- `migrations/` — SQLite schema migrations
- `seed/demo.sql` — optional local-only demo data
- `mobile/` — the Android app (see `mobile/README.md`)

## Run locally

Needs Node 24 or newer.

```bash
npm install
cp .env.example .env        # optional: local settings
npm run db:migrate
npm run db:seed:local
npm run dev
```

Open http://localhost:8787.

With no settings, the data is in `.data/ledgerly.db` (and backups in `.data/ledgerly-backups.db`) on this computer, ignored by git. No API keys are needed: without Gmail settings, each sign-in, sign-up or password-reset code is printed in the server's console instead of emailed, and the demo account is password-only. `PRODUCTION` is off locally, so the demo account can sign in. `npm run nightly` runs the nightly job once.

## Settings

The server reads environment variables (`.env.example` lists them all). Locally they come from `.env`; on Netlify, from the site's **Environment variables**, which `npm run deploy` sets. Never commit real values: `.env` and `.env.*` are ignored by git.

| Variable | What it is |
|---|---|
| `LEDGERLY_DB_URL`, `LEDGERLY_DB_TOKEN` | The main database: `libsql://<database>-<organization>.turso.io` and a token for it |
| `BACKUP_DB_URL`, `BACKUP_DB_TOKEN` | The nightly-backup database, as private as the main one |
| `PRODUCTION` | `1` on the hosted server: blocks the seed demo account |
| `ADMIN_EMAILS` | Comma-separated emails that become Ledgerly admins (see below) |
| `SMTP_USER`, `SMTP_PASS` | The Gmail address that emails sign-in codes, and its app password (see [Email](#email-sign-in-sign-up-and-password-reset-codes)); required on the hosted server |
| `SMTP_HOST`, `SMTP_PORT`, `EMAIL_FROM` | Optional: another mail server (default `smtp.gmail.com`, port 465), and the sender (default `Ledgerly <SMTP_USER>`) |
| `UTC_OFFSET_MINUTES` | The stores' time zone; default 480 (Philippines) |

The database scripts read `.env`, or with `--env NAME` the file `.env.NAME`. Keep the Turso settings in `.env.turso` and add `--env turso` to work on the live databases.

## Deploy free on Netlify with Turso

Both have free plans with no card needed. Everything is done from this computer by two scripts; the setup tokens they need go in `.env.deploy` (ignored by git).

1. **Tokens.** Turso: dashboard → **Settings → API Tokens → Create API Token**, saved as `TURSO_API_TOKEN`. Netlify: **User settings → Applications → Personal access tokens → New access token**, saved as `NETLIFY_AUTH_TOKEN`.
2. **Databases.** `node scripts/setup-turso.mjs` creates `ledgerly` and `ledgerly-backups` in Ohio, next to Netlify's functions (they run in us-east-2 on the free plan, and every request makes several database queries) with a token for each, and writes them to `.env.turso`. Then `npm run db:migrate -- --env turso` (skip this when moving data from Cloudflare: see below) and `npm run test:db -- --env turso`, which checks the database layer against the real Turso database (it uses and drops two test tables).
3. **Server.** `npm run deploy` creates the Netlify site on first use (`ledgerly.netlify.app`, or the next free name; its id is saved in `.env.deploy`), sets its environment variables from `.env.turso`, `PRODUCTION=1`, and `ADMIN_EMAILS` and the Gmail settings from `.env.production` (or `.env`), then deploys `public/` and `netlify/functions` to production and prints the address. It installs the Netlify CLI into `.tools/netlify` (ignored by git) the first time.
4. **Check.** `npm run smoke -- https://<that address>`.

Once set up, delete the two setup tokens in the Turso and Netlify dashboards if nothing else needs them, and make a new Netlify token when it is time to deploy again. The app's own database tokens in `.env.turso` stay.

Moving the existing data from Cloudflare is a separate, one-time step: see [Moving from Cloudflare](#moving-from-cloudflare-one-time).

## Updating a deployed app

- **UI or server code change:** `npm run deploy`. The address stays the same, and the data stays in Turso.
- **Schema change:** add a new file such as `migrations/0013_add_something.sql`, run `npm run db:migrate -- --env turso` (it applies only what is new, each file in its own transaction), then deploy. `npm run deploy` refuses to deploy while the Turso database is missing a migration.
- Never edit a migration that has already been applied; it is recorded in the `d1_migrations` table and will not run again.
- There is no script that seeds the deployed database: the demo account has a publicly known password, and `npm run db:sql` refuses the demo seed for anything but a local file. Should it ever get there, `PRODUCTION=1` still blocks it from signing in.

The app version shown at the bottom of **Profile & Security** (currently `2.19.0`) tells you which build is live; bump it in `public/app.js` and `package.json` when you ship a change.

After a deploy, `npm run smoke -- https://<your address>` checks the live site read-only: it confirms the home page, manifest, service worker and bundled version are serving, that pages, files and the API send the same security headers, and that every sign-in endpoint rejects a bad password or code with 4xx instead of a server error. Without an address it checks the local server.

GitHub runs the tests on every push and pull request (`.github/workflows/test.yml`): the receipt parser and fee rules, `npm run test:db` (the database layer, on a local file and on a stand-in Turso server built from Turso's published protocol), and `npm run test:hosted` (the two Netlify functions run end to end on that stand-in, behind a stand-in for Netlify's CDN that applies `public/_headers`: migrations, smoke test, sign-in, recording, voiding, export, static files and their headers, and the nightly backup).

## Subscriptions

Every store runs on a plan:

| Plan | Price | Access |
|---|---|---|
| Free trial | free | 7 days from sign-up (`TRIAL_DAYS`) |
| Monthly | ₱499 | 1 calendar month |
| Annual | ₱5,499 (8% off 12 × Monthly) | 12 calendar months |
| 2 Years | ₱9,999 (17% off 24 × Monthly) | 24 calendar months |
| Lifetime | ₱14,999 | no end date |
| Free access | — | no end date, given by the admin |

Prices, trial length and the grace period are set at the top of `src/app.js` (`PLANS`, `TRIAL_DAYS`, `GRACE_DAYS`). The app, the Plan & billing screen and the Terms page all read them from there. A new plan id also needs adding to the `plan` CHECK lists of the `stores` and `payments` tables (a table rebuild, as in `migrations/0013_two_year_plan.sql`).

- A paid plan keeps recording for 3 days after it ends (`GRACE_DAYS`); a trial has no grace.
- After that the store is **read-only**: people still sign in, view records and close their shift (the owner can still print and export), but cannot record, void, sync balances, change wallets or fees, or invite cashiers. The server answers `402` with the reason.
- Records a phone made **offline** before the end still sync later: the cashier already handed over or took the cash for them.
- Plans never renew by themselves. Payments are recorded by the admin, and paid time starts when the current paid time or trial ends, so paying early never loses days.
- Stores that existed before 2.16 got **Free access**, so nobody was locked out by the update.

Owners see their plan, the prices, how to pay and past payments under **Plan & billing** (avatar menu, or the banner that appears during a trial, near the end of a plan, and once it has ended).

### Ledgerly admin

The person who runs Ledgerly gets a **Ledgerly admin** button in the avatar menu. It is a flag on the account. Emails listed in the `ADMIN_EMAILS` setting (comma-separated) get it automatically when they sign up, once their address is confirmed with an emailed code (so only after email is set up). For an account that already exists, or before email is set up, set it by hand:

```bash
npm run db:sql -- --env turso --command "UPDATE users SET platform_admin = 1 WHERE email = 'you@example.com'"
```

From there: list and search every store; record a payment (plan, amount, method, reference); add days; give free access or a new trial; suspend a store (read-only, with a reason it sees); download one store's data as SQL; restore one store; delete a store. **Payment details & support contact** sets the payment instructions every owner sees, the support contact, and the business name shown on the Terms and Privacy pages. The admin's own store cannot be suspended or deleted from there.

### Restoring one store

**Restore…** on a store puts that store's records and wallet balances back as they were in a nightly backup, without touching any other store. Its people, plan and payments stay as they are now. Before every restore the store's current records are saved as a snapshot in the backups database, listed on the same screen, so a restore can be undone. Snapshots are kept six months.

### Deleting a store

For a customer who leaves and asks for their data to be removed: **Delete store** (type the store name to confirm) removes the store, its people, wallets, shifts and records, and its snapshots. Payments stay, as the platform's own sales records. Nightly backups still hold the data until they age out (up to six months), as the Privacy Policy says.

## Email: sign-in, sign-up and password-reset codes

Ledgerly emails a 6-digit code for every sign-in (after the password), for every new account (the account exists only once its address is confirmed, so one person cannot start trial after trial with made-up addresses), and for **Forgot password?**. Mail goes out through Gmail's SMTP server (`src/platform/smtp.js`, no extra packages). To set it up:

1. Pick the Gmail account that sends the codes; a separate one just for Ledgerly is best. Turn on **2-Step Verification** for it (Google Account → **Security**).
2. Create an app password: Google Account → **Security → 2-Step Verification → App passwords** (or https://myaccount.google.com/apppasswords), named for example `Ledgerly`. Google shows 16 letters once.
3. Put both in `.env.production` (create it if needed; it is ignored by git), with `ADMIN_EMAILS`:
   ```
   SMTP_USER=yourshop@gmail.com
   SMTP_PASS=abcd efgh ijkl mnop
   ```
4. `npm run deploy`. It stops if either is missing, because nobody could sign in without them.

Codes go out as `Ledgerly <SMTP_USER>`; set `EMAIL_FROM` for another name (Gmail only sends from the account's own address or its verified aliases). A normal Gmail account sends about 500 emails a day; past that, Google pauses sending for a day and nobody can get a sign-in code, so a busy platform should move to Google Workspace (2,000 a day) or another SMTP service through `SMTP_HOST` and `SMTP_PORT` (TLS from the first byte, as on port 465; STARTTLS on port 587 is not supported). Changing the Google account's password revokes its app passwords: make a new one and deploy again.

Each code works for 15 minutes and once; five wrong tries use it up, and a new one can be asked for once a minute. **Ledgerly admin → Payment details** shows whether email is set up. On a local dev server without Gmail settings, each email's text is printed to the console instead of sent; `npm run dev` reads `.env`, so with `SMTP_USER` and `SMTP_PASS` there it sends real emails.

Each email has a designed HTML version (Ledgerly header, the code in a large box, and for sign-in and reset the time and device that asked for it) and a plain-text version for mail apps that show text only. The wording and design are in `src/platform/email-template.js`. `npm run preview:emails` writes the three emails with sample details to `.data/email-previews/` to open in a browser, without sending anything.

## Terms and Privacy

`public/terms.html` and `public/privacy.html` are served at `/terms` and `/privacy` and linked from sign-up, the avatar menu and Plan & billing. Prices, trial length, business name and support contact are filled in from the server. Have them reviewed by a lawyer before charging customers; the refund rule (section 5 of the Terms) and the Lifetime definition (section 7) are business decisions to confirm.

## Nightly backups

Every night at 02:00 Manila time (the scheduled function `netlify/functions/nightly.mjs`, at 18:00 UTC; the site's **Functions** page in Netlify has a **Run now** button) the server copies every table except sign-in sessions into the second Turso database, `ledgerly-backups` (`BACKUP_DB_URL`), as SQL that replays into the main database. It keeps every night's copy for 14 days and Sunday copies for six months. The same job deletes expired sign-in sessions.

```bash
npm run db:backups -- --env turso                      # list the backups
npm run db:backups -- --env turso --day 2026-12-04     # download one to .d1-export/backup-2026-12-04.sql
```

To restore, take a copy of the current data first (`npm run db:export -- --env turso`), then replay the file: `npm run db:sql -- .d1-export/backup-2026-12-04.sql --env turso`. It replaces every table it holds, and everyone signs in again. Backups include password hashes (and, from before 2.17, authenticator secrets), so keep the files private (`.d1-export/` is ignored by git). Turso also keeps its own point-in-time restore (one day on the free plan). The backups database is in the same Turso account; for a copy outside it, download one now and then.

## Rolling back a bad deploy

Netlify keeps every deploy, so a bad release can be undone without touching the data: in the Netlify dashboard open the site's **Deploys**, choose the last good one and **Publish deploy**. Or revert the commit and run `npm run deploy`.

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

On Netlify the CDN serves those files (`/terms` serves `terms.html`) with the headers in `public/_headers`, and only `/api/*` and `/share-target` run `src/app.js`, which adds the same security headers to the API (`CONTENT_SECURITY_POLICY`). Keep the two in step: the smoke test fails if a page, a file and the API send different ones. Pages are never cached, `/service-worker.js` is revalidated every time, and `/vendor/` is cached for a week. Locally, `npm run dev` serves `public/` through `src/app.js` (`src/platform/assets.js`).

## Demo account

Local development only, after running `npm run db:seed:local`:

- Email: `cashier@ledgerly.local`
- Password: `Ledgerly123!`

The seed creates an account with a publicly known password and no second factor, so it is for local testing only: there is no script that runs it against the deployed database, and `PRODUCTION=1` blocks the account there.

## Account security

Select **Create a new account** on the sign-in screen and choose a password of at least 12 characters. Ledgerly emails a 6-digit code to the address; the account (and, for an owner, the store) exists only once that code is entered. Every sign-in then asks for the password and, after it, a new 6-digit code emailed to the account's address, so a stolen password alone does not open a store. **Send a new code** on either code screen emails another one, at most once a minute. An account whose sign-up was never confirmed cannot sign in; signing up again with the same email and password sends a new code.

- Codes are random, stored only as SHA-256 hashes in `email_codes`, work for 15 minutes, and work once. Five wrong tries use a code up; only a new one works then.
- Asking for a sign-in code needs the right password, and entering it needs the password again, so nobody can fill an inbox or guess codes with the email address alone.
- The sign-in email says what to do if you did not just sign in: someone else knows the password, so change it.
- No SMS provider and no per-code cost. The phone number is optional profile information; it is never used for verification.

Before 2.17 the second factor was an authenticator app with backup recovery codes. Migration `0012_email_sign_in.sql` moves every account that had finished authenticator setup to emailed codes and deletes the recovery codes; nothing changes for the person except the code now arrives by email.

Signing up again with an email whose sign-up is unconfirmed is refused unless the password matches that sign-up, or it is empty with no wallet details or transactions. This stops anyone who knows the email from taking over a pending cashier's seat.

### Lost access to the email

The email account is now the key to the store: with the password and the inbox, anyone can sign in, and with the inbox alone, **Forgot password?** sets a new password. Keep the inbox itself protected (a strong password and Google's 2-Step Verification). If someone can no longer reach their email address, an admin can move the account to a new one in the database:

```bash
npm run db:sql -- --env turso \
  --command "UPDATE users SET email = 'new@example.com' WHERE email = 'old@example.com'"
```

Then they sign in with their password and receive the code at the new address. Check that the person asking really owns the account before doing this.

The profile, password change, and sign-out controls are in the top-right avatar menu (**Profile & Security**). Passwords cannot be viewed; they are stored as PBKDF2-SHA256 hashes. Password changes and password resets sign out the account's other devices.

`PRODUCTION=1` on the hosted server disables the local demo account should it ever exist in the database. Sign-in requests also pass a rate limiter (`AUTH_LIMITER`, `src/platform/rate-limit.js`): 20 a minute per IP address and sign-in step, after which the app answers "Too many attempts. Wait a minute and try again." It counts in each server instance's memory, alongside the per-account limits in `src/app.js`.

**Important:** Ledgerly is a local/demo merchant system, not a regulated wallet or an integration with GCash, Maya, GoTyme or MariBank. Wallet balances are read from a screenshot with on-device OCR or entered manually, and the amount is saved only after the user confirms it; cash-in/cash-out records are created only after the user confirms them. Ledgerly cannot verify a transfer in any of these apps or guarantee that an app shortcut opens the send screen; check the wallet app before recording a payment or handing over cash. Wallet account details and uploaded QR images are stored in the database without encryption of Ledgerly's own. Do not use this app to hold funds or store sensitive credentials.

## Moving from Cloudflare (one time)

Ledgerly ran on Cloudflare Workers with D1 databases until 2.16.3. To bring the data across:

1. Create the Turso databases (steps 1 and 2 of the deploy section, without `db:migrate`). Leave them **empty**: the move brings the schema too.
2. Stop recording on the old site and the old APK: anything recorded there after the next step is not moved.
3. Log in to the Cloudflare account (`npx wrangler login`), then:

   ```bash
   npm run move:from-cloudflare -- --env turso
   ```

   It downloads both D1 databases in full (`wrangler d1 export`: every table, the schema, and the list of applied migrations) into `.d1-export/`, replays them into the Turso databases (refusing any that already has tables), prints each table's row count, and applies any newer migration. Compare the counts with the old site.
4. `npm run deploy`, check the new address with `npm run smoke -- https://<new address>`, sign in, and look at a store.
5. Build a new APK pointed at the new address (`mobile/README.md`) and install it over the old one.
6. Then take the old Worker down in the Cloudflare dashboard, and delete `.d1-export/`: it holds password hashes and authenticator secrets. `wrangler` can then come out of `devDependencies`.

Sign-in cookies belong to an address, so everyone signs in once at the new one. An installed web app (PWA) belongs to its address too: remove the old icon and install from the new address. Records an old installed app saved offline and has not synced yet go to the old server, so sync them before step 2.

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

Choose **From date** and **To date** to view an inclusive transaction date range. Dates and times are in Philippine time (UTC+8): timestamps are stored in UTC, and the server converts them for date filters, "today", and the CSV, so a cash-in at 1:30 AM is reported on that day. Set `UTC_OFFSET_MINUTES` to use another offset.

Every record moves the wallet and the drawer in opposite directions, and the ledger shows both. **Cash-in** (the customer asks for wallet money): you send from the wallet, so its amount shows as **−**, and you collect cash, shown as **Cash +** (receipt + service fee). **Cash-out** (the customer sends you wallet money): the wallet amount shows as **+**, and the cash you hand over shows as **Cash −** (receipt − service fee). A **load** moves both like a cash-in. The totals show Cash-In sent, Cash-Out received, Load sent and Service fees, then **Wallet change** (cash-outs − cash-ins − loads − wallet fees), **Cash change** (the drawer over the range) and **Earnings** (service fees − wallet fees paid). The printed report has the same totals and a Wallet amount, Wallet fee, Service fee and Cash column for each record.

These totals are calculated by the server over the whole range. The list shows the latest 500 records; when a range has more, a note says so and **Export** gives the full list. **Print Report** and **Export** are the owner's only: they list customers' names and numbers, so cashiers see the ledger on screen but cannot download it.

CSV exports include each record's **Wallet** and **Receipt Reference** (older records keep their original label), the cash that moved through the drawer (**Cash PHP**, + collected, − handed out), the signed wallet movement (**Wallet Change PHP**, − sent with its wallet fee, + received), who recorded each record, local time, and void details, plus fee-audit columns: the tier the amount falls in under that wallet's current fee settings, the fee that tier charges, and whether the recorded fee matches it (`Yes`/`No`). A `No` means the cashier changed the fee on that transaction.

### Voiding a record

A record entered by mistake (a duplicate, a wrong amount) can be voided from the ledger with a reason. It stays in the ledger marked **Voided** with who voided it and why, drops out of every total and the shift's expected cash, and its effect on the recorded balance of the wallet it used is undone. Its receipt reference is freed, so the transaction can be recorded again correctly. The owner can void any record. A cashier can void only their own records, and only while the shift they were recorded in is still open: once the drawer has been counted, only the owner can void, so cash cannot be taken by voiding a record after the count.

## Cash drawer shifts

**Open shift** on the dashboard asks for the cash in the drawer. While the shift is open, the dashboard shows the expected drawer cash: starting cash + cash collected on cash-ins (receipt + fee) − cash handed out on cash-outs (receipt − fee). **Close shift** asks for the counted cash and shows whether the drawer balances or is over or short; the result is kept in **Shift history** (owners see every cashier's shifts, cashiers their own). Each cashier has their own shift, and a shift cannot be closed while records are still waiting to sync on that phone. A cashier must have a shift open to record (the server refuses otherwise, and the app offers **Open shift**), so every cashier record counts in a drawer check; a record made offline counts if a shift was open when it was made. The owner may record without a shift.

### Owner review: voids and balance changes

Every **Sync balance** that changes a wallet's recorded balance is logged with who made it, when, and the balance before and after (`wallet_balance_changes`, migration `0014_balance_history.sql`). When a cashier voids a record or changes a balance, the owner's dashboard shows a **Check your cashiers’ changes** card; **Review** (also **Voids & balance changes** on the dashboard) lists the last 30 days of both, newest first, with the ones the owner has not seen marked **New**. Opening it clears the card. A void followed by a balance change that hides the difference is the pattern to look for.

### Cash-outs: check the money arrived

The cash-out review sheet tells the cashier to open the store's own wallet app and check the money arrived before handing out cash. Ledgerly cannot see the wallet account, and customers' screenshots can be edited or faked.

## Team: cashiers sharing the store's wallets

Each account belongs to a store. The person who signs up without an invite code becomes the store's **owner**; migration `0007_stores_shifts_offline.sql` made every existing account the owner of its own store, with its wallet, fees and ledger unchanged.

The owner opens **Team** and taps **Create invite code**. The cashier chooses **Create a new account**, enters the code in **Store invite code**, sets their own password, and confirms the code emailed to them. Invite codes work once and expire after 7 days. Cashiers record cash-ins and cash-outs (during their own open shift), sync the balance (logged for the owner to review), show the QR, and run their own shifts on the store's shared wallets and ledger; only the owner can turn wallets on or off and change their details, QR codes, fees and the team. Two people recording at the same moment both succeed: the balance moves relative to its current value. **Remove** signs a cashier out at once and blocks their sign-in; their past records keep their name.

## Recording while offline

If the phone has no connection when a cash-in or cash-out is recorded, Ledgerly saves it on the phone (browser storage), shows the receipt marked **Waiting to sync**, and a banner counts what is waiting. Records upload automatically when the connection returns, keeping the time they were made. Each carries a unique id, so a retry is never stored twice. A record the server refuses (for example a duplicate receipt reference, or a cash-in above the recorded balance) stays on the phone marked **needs attention** until it is retried after a balance sync, or discarded.

A phone that was signed in also opens offline on its last saved data, so recording can continue. Viewing reports, exporting, shifts and settings need a connection. Signing out keeps unsynced records on the phone; they upload at the next sign-in to the same account there.

## Free-plan notes

Limits change; check each provider's pricing page.

- **Netlify free:** 300 credits a month, a hard limit (December 2026). A production deploy costs 15, 10,000 requests cost 2, a GB of transfer costs 20, and an hour of function time at 1 GB costs 10. A small store uses a fraction of that, but if the credits run out every site on the Netlify team is paused until the next month, so do not deploy dozens of times a month, and look at **Usage** in the Netlify dashboard now and then. Commercial use is allowed. A function starts in well under a second when idle; the API's sign-in rate limiter counts per function instance.
- **Turso free:** 5 GB of storage, 500 million row reads and 10 million row writes a month (October 2026). Turso is reported to archive a free database after 10 days with no activity; the nightly job uses both every day.
- Password hashing uses native WebCrypto PBKDF2 with 100,000 iterations, the most Cloudflare allowed when the first accounts were made. Each hash records its own count, but `verifyPassword` refuses counts above 100,000, so raising `PBKDF2_ITERATIONS` means raising that limit in the same change.
- The nightly backup reads every row once a night and writes one row per 600 KB of SQL.
