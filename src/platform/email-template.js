// The look of Ledgerly's code emails: one layout for sign-up, sign-in and
// password-reset codes, as an HTML part plus a plain-text part for mail apps
// that show text only. Email apps ignore most modern CSS, so the HTML is
// tables with inline styles, no images (many apps block them) and no web
// fonts beyond a fallback list. Colors follow public/styles.css.

const COLORS = {
  navy: "#0f172a",
  ink: "#0b1c30",
  body: "#334155",
  muted: "#64748b",
  line: "#e2e8f0",
  page: "#f1f5f9",
  codeWash: "#eff4ff",
  codeLine: "#dce9ff",
  noteWash: "#fffbeb",
  noteLine: "#fde68a",
  noteInk: "#92400e"
};
const FONT = `'Plus Jakarta Sans', Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;
const MONO = `'SFMono-Regular', Consolas, 'Roboto Mono', Menlo, monospace`;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

// "Chrome on Android", "Safari on iPhone"...; "" when the browser is unknown.
export function describeDevice(userAgent) {
  const ua = String(userAgent || "");
  if (!ua) return "";
  const browser =
    /Edg(?:e|A|iOS)?\//.test(ua) ? "Microsoft Edge" :
    /SamsungBrowser\//.test(ua) ? "Samsung Internet" :
    /OPR\/|Opera/.test(ua) ? "Opera" :
    /Firefox\/|FxiOS\//.test(ua) ? "Firefox" :
    /; wv\)/.test(ua) ? "Ledgerly app" :
    /Chrome\/|CriOS\//.test(ua) ? "Chrome" :
    /Safari\//.test(ua) && /Version\//.test(ua) ? "Safari" :
    /Dalvik\/|okhttp/i.test(ua) ? "Ledgerly app" : "";
  const system =
    /iPhone/.test(ua) ? "iPhone" :
    /iPad/.test(ua) ? "iPad" :
    /Android/.test(ua) ? "Android" :
    /Windows/.test(ua) ? "Windows" :
    /Mac OS X|Macintosh/.test(ua) ? "Mac" :
    /CrOS/.test(ua) ? "Chromebook" :
    /Linux/.test(ua) ? "Linux" : "";
  if (!browser) return system;
  return system ? `${browser} on ${system}` : browser;
}

// The wording of each code email.
const CODE_MESSAGES = {
  verify: {
    subject: code => `${code} is your Ledgerly verification code`,
    heading: "Confirm your email address",
    intro: "Thanks for signing up for Ledgerly. Enter this code in Ledgerly to confirm your email address and finish creating your account.",
    closing: "Didn't sign up for Ledgerly? You can ignore this email. No account is created without this code.",
    reason: "You're receiving it because this email address was used to sign up for Ledgerly."
  },
  login: {
    subject: code => `${code} is your Ledgerly sign-in code`,
    heading: "Your sign-in code",
    intro: "Use this code to finish signing in to Ledgerly.",
    showRequest: true,
    note: {
      title: "Wasn't you?",
      text: "Someone may know your password. Don't share this code with anyone, and change your password in Ledgerly under Profile & Security."
    },
    closing: "Ledgerly staff will never ask you for this code by phone, text or chat.",
    reason: "You're receiving it because someone signed in to the Ledgerly account for this email address."
  },
  reset: {
    subject: code => `${code} is your Ledgerly password reset code`,
    heading: "Reset your password",
    intro: "We received a request to reset the password for your Ledgerly account. Enter this code in Ledgerly to choose a new password.",
    showRequest: true,
    closing: "Didn't ask to reset your password? You can ignore this email. Your password won't change unless someone enters this code.",
    reason: "You're receiving it because a password reset was requested for the Ledgerly account for this email address."
  }
};

// "December 10, 2026, 3:04 PM (UTC+8)": date in the time zone utcOffsetMinutes
// ahead of UTC.
export function emailTimestamp(utcOffsetMinutes, date = new Date()) {
  const local = new Date(date.getTime() + utcOffsetMinutes * 60000);
  const text = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit"
  }).format(local);
  const hours = Math.trunc(Math.abs(utcOffsetMinutes) / 60);
  const minutes = Math.abs(utcOffsetMinutes) % 60;
  return `${text} (UTC${utcOffsetMinutes < 0 ? "-" : "+"}${hours}${minutes ? `:${String(minutes).padStart(2, "0")}` : ""})`;
}

// The email for a code: purpose is "verify", "login" or "reset"; code is shown
// as given ("123 456"). Returns { subject, html, text }.
export function codeEmail(purpose, { code, name, email, expiresMinutes, utcOffsetMinutes = 480, device = "", siteUrl = "", now = new Date() }) {
  const message = CODE_MESSAGES[purpose];
  if (!message) throw new Error(`No email for ${purpose}`);
  const { html, text } = renderCodeEmail({
    preheader: `Your code is ${code}. It expires in ${expiresMinutes} minutes.`,
    heading: message.heading,
    greetingName: String(name || "").trim().split(/\s+/)[0],
    intro: message.intro,
    code,
    expiresMinutes,
    details: message.showRequest ? [["Requested", emailTimestamp(utcOffsetMinutes, now)], ["Device", device]] : [],
    note: message.note,
    closing: message.closing,
    reason: message.reason,
    siteUrl,
    recipient: email
  });
  return { subject: message.subject(code), html, text };
}

function paragraph(html, extra = "") {
  return `<p style="margin:0 0 16px;font-family:${FONT};font-size:15px;line-height:24px;color:${COLORS.body};${extra}">${html}</p>`;
}

// content: { preheader, heading, greetingName, intro, code, expiresMinutes,
// details: [[label, value]], note: { title, text }, closing, reason,
// siteUrl, recipient }. Every value is plain text; this escapes it.
export function renderCodeEmail(content) {
  const {
    preheader, heading, greetingName, intro, code, expiresMinutes,
    details = [], note, closing, reason, siteUrl, recipient
  } = content;
  const year = new Date().getUTCFullYear();
  const greeting = greetingName ? `Hi ${greetingName},` : "Hi,";
  const site = String(siteUrl || "").replace(/\/+$/, "");
  const detailRows = details.filter(([, value]) => value);

  const html = `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(heading)}</title>
<style>
  body { margin:0; padding:0; }
  a { color:${COLORS.navy}; }
  @media (max-width: 620px) {
    .card-pad { padding-left:24px !important; padding-right:24px !important; }
    .code { font-size:30px !important; letter-spacing:6px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${COLORS.page};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${escapeHtml(preheader)}${"&#8203;&nbsp;".repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.page};">
<tr><td align="center" style="padding:32px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
    <tr><td style="padding:0 4px 20px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td width="36" height="36" align="center" valign="middle" style="width:36px;height:36px;background:${COLORS.navy};border-radius:9px;font-family:Arial,Helvetica,sans-serif;font-size:20px;line-height:36px;font-weight:700;color:#ffffff;">L</td>
        <td style="padding-left:10px;font-family:${FONT};font-size:20px;font-weight:700;letter-spacing:-0.3px;color:${COLORS.navy};">Ledgerly</td>
      </tr></table>
    </td></tr>
    <tr><td class="card-pad" style="background:#ffffff;border:1px solid ${COLORS.line};border-radius:14px;padding:36px 40px;">
      <h1 style="margin:0 0 20px;font-family:${FONT};font-size:22px;line-height:30px;font-weight:700;color:${COLORS.ink};">${escapeHtml(heading)}</h1>
      ${paragraph(escapeHtml(greeting))}
      ${paragraph(escapeHtml(intro), "margin-bottom:24px;")}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr><td align="center" style="background:${COLORS.codeWash};border:1px solid ${COLORS.codeLine};border-radius:12px;padding:22px 16px 18px;">
          <div style="font-family:${FONT};font-size:12px;line-height:16px;font-weight:600;letter-spacing:1px;text-transform:uppercase;color:${COLORS.muted};">Your code</div>
          <div class="code" style="margin-top:8px;font-family:${MONO};font-size:36px;line-height:44px;font-weight:700;letter-spacing:8px;color:${COLORS.navy};">${escapeHtml(code)}</div>
          <div style="margin-top:8px;font-family:${FONT};font-size:13px;line-height:20px;color:${COLORS.muted};">Expires in ${escapeHtml(expiresMinutes)} minutes &middot; works once</div>
        </td></tr>
      </table>
      ${detailRows.length ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;border-top:1px solid ${COLORS.line};">
        ${detailRows.map(([label, value]) => `<tr>
          <td style="padding:10px 0 0;width:96px;font-family:${FONT};font-size:13px;line-height:20px;color:${COLORS.muted};vertical-align:top;">${escapeHtml(label)}</td>
          <td style="padding:10px 0 0;font-family:${FONT};font-size:13px;line-height:20px;color:${COLORS.ink};vertical-align:top;">${escapeHtml(value)}</td>
        </tr>`).join("")}
      </table>` : ""}
      ${note ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;">
        <tr><td style="background:${COLORS.noteWash};border:1px solid ${COLORS.noteLine};border-radius:10px;padding:14px 16px;font-family:${FONT};font-size:13px;line-height:20px;color:${COLORS.noteInk};">
          <strong style="color:${COLORS.noteInk};">${escapeHtml(note.title)}</strong> ${escapeHtml(note.text)}
        </td></tr>
      </table>` : ""}
      ${paragraph(escapeHtml(closing), "margin:24px 0 0;")}
      ${paragraph("The Ledgerly team", "margin:16px 0 0;")}
    </td></tr>
    <tr><td style="padding:24px 8px 0;font-family:${FONT};font-size:12px;line-height:18px;color:${COLORS.muted};text-align:center;">
      <p style="margin:0 0 8px;">This is an automated message, so please don't reply. ${escapeHtml(reason)}${recipient ? ` It was sent to ${escapeHtml(recipient)}.` : ""}</p>
      <p style="margin:0 0 8px;">Ledgerly is an independent app, not affiliated with any bank or e-wallet. It never asks for your wallet MPIN, passcode or OTP.</p>
      ${site ? `<p style="margin:0 0 8px;"><a href="${escapeHtml(site)}/privacy" style="color:${COLORS.muted};text-decoration:underline;">Privacy Policy</a> &nbsp;&middot;&nbsp; <a href="${escapeHtml(site)}/terms" style="color:${COLORS.muted};text-decoration:underline;">Terms of Service</a></p>` : ""}
      <p style="margin:0;">&copy; ${year} Ledgerly</p>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    "LEDGERLY",
    "",
    heading,
    "",
    greeting,
    "",
    intro,
    "",
    `    Your code:  ${code}`,
    `    Expires in ${expiresMinutes} minutes and works once.`,
    ...(detailRows.length ? ["", ...detailRows.map(([label, value]) => `${label}: ${value}`)] : []),
    ...(note ? ["", `${note.title} ${note.text}`] : []),
    "",
    closing,
    "",
    "The Ledgerly team",
    "",
    "--",
    `This is an automated message, so please don't reply. ${reason}${recipient ? ` It was sent to ${recipient}.` : ""}`,
    "Ledgerly is an independent app, not affiliated with any bank or e-wallet. It never asks for your wallet MPIN, passcode or OTP.",
    ...(site ? [`Privacy Policy: ${site}/privacy`, `Terms of Service: ${site}/terms`] : [])
  ].join("\n");

  return { html, text };
}
