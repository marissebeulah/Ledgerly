// A small SMTP client: enough to send Ledgerly's code emails (HTML + text)
// through Gmail (smtp.gmail.com, port 465) or any mail server that accepts
// AUTH PLAIN over TLS from the first byte (port 465, "SMTPS"). Port 587 with
// STARTTLS is not supported.
import { randomUUID } from "node:crypto";
import { connect } from "node:tls";

const TIMEOUT_MS = 8000;

// Reads one SMTP reply at a time: lines "250-..." continue, "250 ..." ends.
function replyReader(socket) {
  let buffer = "";
  let waiting = null;
  let failure = null;
  const settle = () => {
    if (!waiting) return;
    const lines = buffer.split("\r\n");
    for (let index = 0; index < lines.length - 1; index++) {
      if (!/^\d{3}(?: |$)/.test(lines[index])) continue;
      const reply = lines.slice(0, index + 1);
      buffer = lines.slice(index + 1).join("\r\n");
      const { resolve } = waiting;
      waiting = null;
      resolve({ code: Number(lines[index].slice(0, 3)), text: reply.join(" | ") });
      return;
    }
    if (failure) {
      const { reject } = waiting;
      waiting = null;
      reject(failure);
    }
  };
  socket.on("data", chunk => {
    buffer += chunk;
    settle();
  });
  socket.on("error", error => {
    failure = error;
    settle();
  });
  socket.on("close", () => {
    failure ||= new Error("The mail server closed the connection.");
    settle();
  });
  return () => new Promise((resolve, reject) => {
    waiting = { resolve, reject };
    settle();
  });
}

function headerText(value) {
  return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function addressOf(mailbox) {
  const match = /<([^<>]+)>\s*$/.exec(mailbox);
  return (match ? match[1] : mailbox).trim();
}

function base64Lines(value) {
  return Buffer.from(value.replace(/\r?\n/g, "\r\n"), "utf8").toString("base64").replace(/.{76}/g, "$&\r\n");
}

// html is optional: with it the email is multipart/alternative, so mail apps
// show the HTML and text-only apps show the text.
export async function sendSmtpMail({ host, port, user, pass, from, to, subject, text, html }) {
  for (const value of [from, to, subject]) {
    if (/[\r\n]/.test(value)) throw new Error("Line breaks are not allowed in mail headers.");
  }
  const fromAddress = addressOf(from);
  const boundary = `ledgerly-${randomUUID()}`;
  const content = html
    ? [
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        "",
        `--${boundary}`,
        "Content-Type: text/plain; charset=utf-8",
        "Content-Transfer-Encoding: base64",
        "",
        base64Lines(text),
        `--${boundary}`,
        "Content-Type: text/html; charset=utf-8",
        "Content-Transfer-Encoding: base64",
        "",
        base64Lines(html),
        `--${boundary}--`
      ]
    : ["Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "", base64Lines(text)];
  const message = [
    `From: ${from}`,
    `To: <${to}>`,
    `Subject: ${headerText(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${randomUUID()}@${fromAddress.split("@")[1] || "ledgerly"}>`,
    "MIME-Version: 1.0",
    // Tells mail servers this is automatic, so they do not send auto-replies.
    "Auto-Submitted: auto-generated",
    ...content
  ].join("\r\n");

  const socket = connect({ host, port, servername: host });
  socket.setEncoding("utf8");
  socket.setTimeout(TIMEOUT_MS, () => socket.destroy(new Error("The mail server did not answer in time.")));
  const read = replyReader(socket);
  const step = async (command, accepted) => {
    if (command !== null) socket.write(`${command}\r\n`);
    const reply = await read();
    if (!accepted.includes(reply.code)) throw new Error(`Mail server refused (${reply.text})`);
    return reply;
  };
  try {
    await step(null, [220]);
    await step("EHLO ledgerly", [250]);
    await step(`AUTH PLAIN ${Buffer.from(`\0${user}\0${pass}`, "utf8").toString("base64")}`, [235]);
    await step(`MAIL FROM:<${fromAddress}>`, [250]);
    await step(`RCPT TO:<${to}>`, [250, 251]);
    await step("DATA", [354]);
    await step(`${message}\r\n.`, [250]);
    await step("QUIT", [221]).catch(() => {});
  } finally {
    socket.destroy();
  }
}
