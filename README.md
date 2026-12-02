# Ledgerly

A mobile-first e-wallet merchant operations system.

## Run

```powershell
cd D:\Systems\Ledgerly
npm install
npm start
```

Open http://localhost:4173.

## Install as a phone app

Ledgerly includes PWA installation support:

- Android/Chrome: open the app, then use the install icon or browser **Add to Home screen** menu.
- iPhone/Safari: tap Share, then **Add to Home Screen**.
- Installed mode opens in portrait fullscreen and uses offline shell caching.
- API operations require network connectivity.

## Demo account

Local development only:

- Email: `cashier@ledgerly.local`
- Password: `Ledgerly123!`

The demo account is disabled when `NODE_ENV=production`.
It is not phone-verified and is intended only for local testing; change its password before personal use.

## Account security

Select **Create a new account** on the sign-in screen. New accounts require SMS verification. Verified accounts also receive a one-time SMS code when signing in. The profile, phone-verification status, password change, and sign-out controls are in the top-right avatar menu. Passwords cannot be viewed; they are stored as bcrypt hashes. Password changes revoke other active sessions.

SMS uses Twilio Verify. Set these server environment variables before starting Ledgerly; do not put credentials in the browser or commit them:

- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_VERIFY_SERVICE_SID`

PowerShell example (replace placeholders locally; never send or commit the secret values):

```powershell
$env:TWILIO_ACCOUNT_SID = "AC..."
$env:TWILIO_AUTH_TOKEN = "your-secret-token"
$env:TWILIO_VERIFY_SERVICE_SID = "VA..."
npm start
```

If these are missing, account creation and SMS-protected sign-ins are unavailable, by design. Production mode rejects HTTP; terminate HTTPS at the server or a trusted reverse proxy. If you use one trusted proxy, set `TRUST_PROXY=1` so Secure cookies and HSTS are enabled from the original HTTPS connection.

**Important:** Ledgerly is still a local/demo merchant system, not a regulated wallet. Rail balances and transfers are simulated; no real funds move. Personal and bank-account details are currently stored in the local SQLite database without encryption at rest. Do not enter real bank credentials or use this app to hold funds until it has undergone a production security review and the financial-provider integrations, data encryption, recovery, monitoring, and compliance controls are implemented.

## Bound bank accounts

Tap the circular account/avatar button in the top-right corner, then choose **Add Bank**.
Ledgerly can store bank name, account name, masked account number, account type, default status, and verification state in SQLite.

Ledgerly stores users, sessions, rail balances, and transactions in `ledgerly.db` using SQLite. API routes require an authenticated session.

## Reports

Choose **From date** and **To date** to view an inclusive transaction date range. Reports and CSV exports can also be filtered by payment rail.
