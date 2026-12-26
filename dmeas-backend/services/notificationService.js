const nodemailer = require("nodemailer");
const db = require("../config/db"); // <-- match your existing MySQL pool import

const SMS_PROVIDER = (process.env.SMS_PROVIDER || "textlk").toLowerCase();
const DRY_RUN =
  String(process.env.NOTIFICATION_DRY_RUN || "true").toLowerCase() === "true";

const smtpPort = Number(process.env.SMTP_PORT || 465);
const mailTransporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: smtpPort,
  secure: smtpPort === 465, // true for 465, false for 587 (STARTTLS)
  requireTLS: smtpPort !== 465,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Converts Sri Lankan numbers (0771234567, +94771234567, 771234567)
 * into 94771234567 required by Text.lk and Notify.lk.
 */
function normalizeSriLankaPhone(raw) {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.startsWith("94") && digits.length === 11) return digits;
  if (digits.startsWith("0") && digits.length === 10)
    return `94${digits.slice(1)}`;
  if (digits.startsWith("7") && digits.length === 9) return `94${digits}`;
  return null;
}

async function logNotification({
  alertId = null,
  userId = null,
  channel,
  recipient,
  status,
  provider,
  response,
}) {
  try {
    await db.query(
      `INSERT INTO notification_logs
       (alert_id, user_id, channel, recipient, status, provider, provider_response)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        alertId,
        userId,
        channel,
        recipient,
        status,
        provider,
        typeof response === "string" ? response : JSON.stringify(response),
      ],
    );
  } catch (err) {
    console.error("Failed to write notification_logs:", err.message);
  }
}

async function sendSms({ to, message, isFlash = false }) {
  const normalized = normalizeSriLankaPhone(to);
  if (!normalized) {
    throw new Error(`Invalid Sri Lankan phone number: ${to}`);
  }

  if (DRY_RUN) {
    console.log(`[DRY_RUN SMS -> ${normalized}]: ${message}`);
    return {
      status: "DRY_RUN",
      provider: SMS_PROVIDER,
      response: "Simulated in dry-run mode",
    };
  }

  if (SMS_PROVIDER === "notifylk") {
    const userId = process.env.NOTIFYLK_USER_ID;
    const apiKey = process.env.NOTIFYLK_API_KEY;
    const senderId = process.env.NOTIFYLK_SENDER_ID || "NotifyDEMO";
    if (!userId || !apiKey) {
      throw new Error("Missing NOTIFYLK_USER_ID or NOTIFYLK_API_KEY in .env");
    }

    const res = await fetch("https://app.notify.lk/api/v1/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        user_id: userId,
        api_key: apiKey,
        sender_id: senderId,
        to: normalized,
        message,
      }),
    });
    const data = await res.json();
    if (!res.ok || data.status !== "success") {
      throw new Error(`Notify.lk error: ${JSON.stringify(data)}`);
    }
    return { status: "SENT", provider: "notifylk", response: data };
  }

  // Default: Text.lk REST API v3
  const apiToken = process.env.TEXTLK_API_TOKEN;
  const senderId = process.env.TEXTLK_SENDER_ID || "TextLKDemo";
  if (!apiToken) {
    throw new Error("Missing TEXTLK_API_TOKEN in .env");
  }

  const payload = {
    recipient: normalized,
    sender_id: senderId,
    type: "plain",
    message,
  };
  if (isFlash) payload.is_flash = true;

  const res = await fetch("https://app.text.lk/api/v3/sms/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok || data.status === "error" || data.status === false) {
    throw new Error(`Text.lk error: ${JSON.stringify(data)}`);
  }
  return { status: "SENT", provider: "textlk", response: data };
}

async function sendEmail({ to, subject, text, html }) {
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    throw new Error(`Invalid email address: ${to}`);
  }

  if (DRY_RUN) {
    console.log(`[DRY_RUN EMAIL -> ${to}] Subject: ${subject}\n${text}`);
    return {
      status: "DRY_RUN",
      provider: "gmail_smtp",
      response: "Simulated in dry-run mode",
    };
  }

  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    throw new Error("Missing SMTP_USER or SMTP_PASS in .env");
  }

  const info = await mailTransporter.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    text,
    html,
  });

  return {
    status: "SENT",
    provider: "gmail_smtp",
    response: { messageId: info.messageId, accepted: info.accepted },
  };
}

function buildAlertContent({
  disasterTitle,
  severity,
  locationName,
  alertMessage,
  safetyInstructions,
  radiusKm,
}) {
  const sev = String(severity || "HIGH").toUpperCase();
  const title = disasterTitle || "Emergency Alert";
  const loc = locationName || "Affected Area";

  // Keep SMS compact to minimize segment charges
  const smsBody =
    `[DMEAS ${sev}] ${title} (${loc}, ${radiusKm || 15}km): ${alertMessage}${
      safetyInstructions ? ` | Safety: ${safetyInstructions}` : ""
    }`.slice(0, 300);

  const emailSubject = `[DMEAS ${sev} ALERT] ${title} — ${loc}`;
  const emailText = [
    `DMEAS EARLY WARNING ALERT (${sev})`,
    `Incident: ${title}`,
    `Location: ${loc} (Alert radius: ${radiusKm || 15} km)`,
    "",
    alertMessage,
    safetyInstructions ? `\nSafety Instructions:\n${safetyInstructions}` : "",
    "",
    "Stay safe and follow instructions from official Sri Lankan emergency authorities.",
  ]
    .filter(Boolean)
    .join("\n");

  const emailHtml = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">
      <div style="background: ${sev === "CRITICAL" ? "#e11d48" : "#0f172a"}; color: #ffffff; padding: 16px 20px;">
        <div style="font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.85;">DMEAS Early Warning System</div>
        <h2 style="margin: 6px 0 0; font-size: 20px;">${escapeHtml(sev)} Alert: ${escapeHtml(title)}</h2>
      </div>
      <div style="padding: 20px; color: #1e293b; line-height: 1.55;">
        <p style="margin-top: 0;"><strong>Location:</strong> ${escapeHtml(loc)} (${escapeHtml(radiusKm || 15)} km alert zone)</p>
        <p>${escapeHtml(alertMessage)}</p>
        ${
          safetyInstructions
            ? `<div style="background: #f8fafc; border-left: 4px solid #0ea5e9; padding: 12px 14px; margin-top: 14px;">
                 <strong>Safety Instructions</strong>
                 <p style="margin: 6px 0 0;">${escapeHtml(safetyInstructions)}</p>
               </div>`
            : ""
        }
        <p style="font-size: 12px; color: #64748b; margin-top: 20px; margin-bottom: 0;">
          Automated alert from DMEAS Command Console.
        </p>
      </div>
    </div>
  `;

  return { smsBody, emailSubject, emailText, emailHtml };
}

/**
 * Broadcasts SMS and/or Email notifications for a created alert.
 * Uses Promise.allSettled so a single invalid number never blocks other users.
 */
async function notifyUsersForAlert({
  alertId,
  disasterTitle,
  severity,
  locationName,
  alertMessage,
  safetyInstructions,
  radiusKm = 15,
  channels = ["SMS", "EMAIL"],
  recipients = [],
}) {
  const sendSmsFlag = channels.includes("SMS") || channels.includes("ALL");
  const sendEmailFlag = channels.includes("EMAIL") || channels.includes("ALL");
  const isUrgent = String(severity || "").toUpperCase() === "CRITICAL";

  const { smsBody, emailSubject, emailText, emailHtml } = buildAlertContent({
    disasterTitle,
    severity,
    locationName,
    alertMessage,
    safetyInstructions,
    radiusKm,
  });

  const summary = {
    dry_run: DRY_RUN,
    sms: { attempted: 0, sent: 0, failed: 0 },
    email: { attempted: 0, sent: 0, failed: 0 },
  };

  const tasks = [];

  for (const user of recipients) {
    if (sendSmsFlag && user.phone) {
      summary.sms.attempted += 1;
      tasks.push(
        sendSms({
          to: user.phone,
          message: smsBody,
          isFlash: isUrgent && SMS_PROVIDER === "textlk",
        })
          .then(async (res) => {
            summary.sms.sent += 1;
            await logNotification({
              alertId,
              userId: user.user_id || null,
              channel: "SMS",
              recipient: user.phone,
              status: res.status,
              provider: res.provider,
              response: res.response,
            });
          })
          .catch(async (err) => {
            summary.sms.failed += 1;
            await logNotification({
              alertId,
              userId: user.user_id || null,
              channel: "SMS",
              recipient: user.phone,
              status: "FAILED",
              provider: SMS_PROVIDER,
              response: err.message,
            });
          }),
      );
    }

    if (sendEmailFlag && user.email) {
      summary.email.attempted += 1;
      tasks.push(
        sendEmail({
          to: user.email,
          subject: emailSubject,
          text: emailText,
          html: emailHtml,
        })
          .then(async (res) => {
            summary.email.sent += 1;
            await logNotification({
              alertId,
              userId: user.user_id || null,
              channel: "EMAIL",
              recipient: user.email,
              status: res.status,
              provider: res.provider,
              response: res.response,
            });
          })
          .catch(async (err) => {
            summary.email.failed += 1;
            await logNotification({
              alertId,
              userId: user.user_id || null,
              channel: "EMAIL",
              recipient: user.email,
              status: "FAILED",
              provider: "gmail_smtp",
              response: err.message,
            });
          }),
      );
    }
  }

  await Promise.allSettled(tasks);
  return summary;
}

module.exports = {
  normalizeSriLankaPhone,
  sendSms,
  sendEmail,
  notifyUsersForAlert,
};
