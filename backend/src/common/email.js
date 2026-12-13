/**
 * ChemAxis Trade Desk — Production Transactional Email Service
 * Supports multi-provider dispatch (HTTPS port 443 first for Render Free Tier compatibility):
 * 1. Google Apps Script Mail Relay Webhook (HTTPS port 443, personal Gmail compatible)
 * 2. Gmail REST API via OAuth2 (HTTPS port 443)
 * 3. Resend REST API (HTTPS port 443)
 * 4. Brevo REST API (HTTPS port 443)
 * 5. SendGrid REST API (HTTPS port 443)
 * 6. Nodemailer SMTP (AWS SES, Postmark, Mailgun, Brevo, Gmail SMTP)
 * 7. Audit Log Fallback (Development & non-credentialed environments)
 */

const nodemailer = require('nodemailer');

let cachedTransporter = null;
let cachedTransporterKey = '';

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSupportInboxEmail() {
  return (process.env.SUPPORT_EMAIL || 'bhavikpathak08@gmail.com').trim();
}

function getSmtpTransporter() {
  const smtpUser = process.env.SMTP_USER || process.env.GMAIL_USER;
  const smtpPass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD;
  const inferredHost =
    process.env.SMTP_HOST ||
    (smtpUser && smtpUser.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : '');

  if (!inferredHost || !smtpUser || !smtpPass) return null;

  const key = `${inferredHost}:${process.env.SMTP_PORT || 587}:${smtpUser}`;
  if (cachedTransporter && cachedTransporterKey === key) return cachedTransporter;

  cachedTransporterKey = key;
  cachedTransporter = nodemailer.createTransport({
    host: inferredHost,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_PORT === '465' || process.env.SMTP_SECURE === 'true',
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
    tls: {
      rejectUnauthorized: process.env.NODE_ENV === 'production',
    },
  });
  return cachedTransporter;
}

async function sendViaGmailOAuth2({ fromEmail, to, replyTo, subject, html, text }) {
  const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN } = process.env;
  if (!GMAIL_CLIENT_ID || !GMAIL_CLIENT_SECRET || !GMAIL_REFRESH_TOKEN) return null;

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: GMAIL_CLIENT_ID,
        client_secret: GMAIL_CLIENT_SECRET,
        refresh_token: GMAIL_REFRESH_TOKEN,
        grant_type: 'refresh_token',
      }).toString(),
      signal: AbortSignal.timeout(8000),
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      console.warn('[Gmail API Warning] Token exchange failed:', tokenData.error || tokenRes.status);
      return null;
    }

    const senderAddr = process.env.GMAIL_USER || process.env.EMAIL_FROM || fromEmail;
    const recipient = Array.isArray(to) ? to.join(', ') : to;
    const headers = [
      `From: ${senderAddr}`,
      `To: ${recipient}`,
      ...(replyTo ? [`Reply-To: ${replyTo}`] : []),
      `Subject: =?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset="UTF-8"',
      '',
      html || `<pre>${escapeHtml(text || subject)}</pre>`,
    ];
    const raw = Buffer.from(headers.join('\r\n'), 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(8000),
    });
    const sendData = await sendRes.json();
    if (sendRes.ok && sendData.id) {
      console.log(`[Email Sent: Gmail API] To: ${recipient} | ID: ${sendData.id}`);
      return { success: true, provider: 'gmail-api', messageId: sendData.id, configured: true };
    }
    console.warn('[Gmail API Warning]', JSON.stringify(sendData));
  } catch (err) {
    console.warn(`[Gmail API Dispatch Error] ${err.message}`);
  }
  return null;
}

/**
 * Send an email through configured real providers.
 */
async function sendEmail({ to, replyTo = null, subject, html, text }) {
  const timestamp = new Date().toISOString();
  const smtpUser = process.env.SMTP_USER || process.env.GMAIL_USER;
  const fromEmail =
    process.env.EMAIL_FROM ||
    process.env.SMTP_FROM ||
    (smtpUser ? `ChemAxis Desk <${smtpUser}>` : 'ChemAxis Desk <no-reply@chemaxis.trade>');

  // 1. Try Google Apps Script Mail Webhook (HTTPS 443, works on Render Free Tier with personal Gmail)
  if (process.env.GMAIL_WEBHOOK_URL) {
    try {
      const response = await fetch(process.env.GMAIL_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          secret: process.env.GMAIL_WEBHOOK_SECRET || '',
          to: Array.isArray(to) ? to.join(',') : to,
          replyTo: replyTo || undefined,
          subject,
          html,
          text: text || subject,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const resData = await response.json().catch(() => null);
      if (response.ok && resData?.success !== false) {
        console.log(`[Email Sent: Gmail Webhook] To: ${to} | Subject: ${subject}`);
        return { success: true, provider: 'gmail-webhook', messageId: `gw-${Date.now()}`, configured: true };
      }
      console.warn(`[Gmail Webhook Warning] Status ${response.status}:`, JSON.stringify(resData));
    } catch (err) {
      console.warn(`[Gmail Webhook Dispatch Error] Failed: ${err.message}`);
    }
  }

  // 2. Try Gmail REST API via OAuth2 (HTTPS port 443)
  const gmailRes = await sendViaGmailOAuth2({ fromEmail, to, replyTo, subject, html, text });
  if (gmailRes) return gmailRes;

  // 3. Try Resend REST API (HTTPS port 443)
  if (process.env.RESEND_API_KEY) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM || process.env.EMAIL_FROM || 'ChemAxis Desk <onboarding@resend.dev>',
          to: Array.isArray(to) ? to : [to],
          ...(replyTo ? { reply_to: replyTo } : {}),
          subject,
          html,
          text: text || subject,
        }),
        signal: AbortSignal.timeout(8000),
      });

      const resData = await response.json();
      if (response.ok && resData.id) {
        console.log(`[Email Sent: Resend] To: ${to} | ID: ${resData.id}`);
        return { success: true, provider: 'resend', messageId: resData.id, configured: true };
      }
      console.warn(`[Resend Response Warning] ${JSON.stringify(resData)}`);
    } catch (err) {
      console.warn(`[Resend Dispatch Error] Failed: ${err.message}`);
    }
  }

  // 4. Try Brevo REST API (HTTPS port 443)
  if (process.env.BREVO_API_KEY) {
    try {
      const senderEmail = process.env.BREVO_FROM || process.env.EMAIL_FROM || smtpUser || 'no-reply@chemaxis.trade';
      const recipients = (Array.isArray(to) ? to : [to]).map((e) => ({ email: e }));
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'ChemAxis Desk', email: senderEmail },
          to: recipients,
          ...(replyTo ? { replyTo: { email: replyTo } } : {}),
          subject,
          htmlContent: html,
          textContent: text || subject,
        }),
        signal: AbortSignal.timeout(8000),
      });

      const resData = await response.json().catch(() => ({}));
      if (response.ok && resData.messageId) {
        console.log(`[Email Sent: Brevo] To: ${to} | ID: ${resData.messageId}`);
        return { success: true, provider: 'brevo', messageId: resData.messageId, configured: true };
      }
      console.warn(`[Brevo Response Warning] ${JSON.stringify(resData)}`);
    } catch (err) {
      console.warn(`[Brevo Dispatch Error] Failed: ${err.message}`);
    }
  }

  // 5. Try SendGrid REST API (HTTPS port 443)
  if (process.env.SENDGRID_API_KEY) {
    try {
      const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: (Array.isArray(to) ? to : [to]).map((e) => ({ email: e })) }],
          from: { email: process.env.SENDGRID_FROM || 'security@chemaxis.trade', name: 'ChemAxis Desk' },
          ...(replyTo ? { reply_to: { email: replyTo } } : {}),
          subject,
          content: [
            { type: 'text/html', value: html },
            { type: 'text/plain', value: text || subject },
          ],
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (response.ok || response.status === 202) {
        console.log(`[Email Sent: SendGrid] To: ${to} | Subject: ${subject}`);
        return { success: true, provider: 'sendgrid', messageId: `sg-${Date.now()}`, configured: true };
      }
      const errText = await response.text();
      console.warn(`[SendGrid Response Warning] ${errText}`);
    } catch (err) {
      console.warn(`[SendGrid Dispatch Error] Failed: ${err.message}`);
    }
  }

  // 6. Try Nodemailer SMTP (Local dev / paid Render / VPS where ports 465/587 are open)
  const transporter = getSmtpTransporter();
  if (transporter) {
    try {
      const info = await transporter.sendMail({
        from: fromEmail,
        to,
        ...(replyTo ? { replyTo } : {}),
        subject,
        html,
        text: text || subject,
      });

      console.log(`[Email Sent: SMTP] To: ${to} | ID: ${info.messageId} | Subject: ${subject}`);
      return { success: true, provider: 'smtp', messageId: info.messageId, configured: true };
    } catch (err) {
      console.warn(`[SMTP Warning] Failed to send via SMTP, falling back to audit log:`, err.message);
    }
  }

  // 7. Fallback Audit Log (Development / non-credentialed environment)
  console.log(`
=============================================================
[TRANSACTIONAL EMAIL NOTIFICATION]
Time:     ${timestamp}
To:       ${to}
Subject:  ${subject}
Provider: Local Audit Fallback (Configure HTTPS email provider or SMTP for live delivery)
-------------------------------------------------------------
${text || html?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}
=============================================================
  `);

  return {
    success: true,
    provider: 'audit-log',
    messageId: `local-${Date.now()}`,
    configured: false,
    note: 'Live email delivery requires RESEND_API_KEY, BREVO_API_KEY, GMAIL_WEBHOOK_URL, Gmail OAuth2, or SMTP credentials.',
  };
}

/**
 * 1. 6-Digit Verification Code Email
 */
async function sendOtpEmail(email, otp, purpose = 'VERIFICATION') {
  const titles = {
    EMAIL_VERIFY: 'Verify your business email address',
    PHONE_VERIFY: 'Verify your mobile contact number',
    RESET_PASSWORD: 'Password reset security verification code',
    LOGIN_2FA: 'Two-Factor Authentication login code',
  };

  const title = titles[purpose] || 'Security verification code';

  return sendEmail({
    to: email,
    subject: `ChemAxis Security Code: ${otp} — ${title}`,
    html: `
      <!DOCTYPE html>
      <html>
      <head><meta charset="utf-8"/><title>${title}</title></head>
      <body style="margin: 0; padding: 24px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc;">
        <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 600px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
          <tr>
            <td style="padding: 24px 32px; background: linear-gradient(135deg, #0b7a55 0%, #064e3b 100%);">
              <table width="100%">
                <tr>
                  <td>
                    <span style="display: inline-block; font-size: 20px; font-weight: bold; color: #ffffff; letter-spacing: -0.5px;">ChemAxis</span>
                    <span style="display: block; font-size: 11px; text-transform: uppercase; color: #a7f3d0; letter-spacing: 1.5px; margin-top: 2px;">Institutional Chemical Trade Desk</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px;">
              <h2 style="color: #0f172a; font-size: 20px; font-weight: 600; margin-top: 0; margin-bottom: 12px;">${title}</h2>
              <p style="color: #475569; font-size: 15px; line-height: 1.6; margin-bottom: 24px;">
                Use the following 6-digit one-time verification code to proceed. This security code is confidential and will expire in <strong>5 minutes</strong>.
              </p>
              
              <div style="background: #f0fdf4; border: 2px dashed #10b981; border-radius: 10px; padding: 20px; text-align: center; margin: 24px 0;">
                <span style="font-family: 'JetBrains Mono', Consolas, Monaco, monospace; font-size: 34px; font-weight: 700; letter-spacing: 10px; color: #0b7a55;">${otp}</span>
              </div>

              <div style="background: #fffbeb; border-left: 4px solid #f59e0b; padding: 12px 16px; margin: 24px 0; border-radius: 4px;">
                <p style="color: #92400e; font-size: 13px; margin: 0; line-height: 1.4;">
                  <strong>Security Advisory:</strong> ChemAxis trade desk staff will never ask for your verification code or password over email, phone, or messaging apps.
                </p>
              </div>

              <p style="color: #94a3b8; font-size: 13px; line-height: 1.5; margin-top: 28px; border-top: 1px solid #f1f5f9; padding-top: 20px;">
                If you did not request this verification code, please ignore this email or contact <a href="mailto:security@chemaxis.trade" style="color: #0b7a55; text-decoration: none;">security@chemaxis.trade</a> immediately.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 32px; background-color: #f8fafc; border-top: 1px solid #e2e8f0; text-align: center;">
              <p style="color: #64748b; font-size: 12px; margin: 0;">&copy; ${new Date().getFullYear()} ChemAxis Trade Desk. Institutional Petrochemical & Specialty Chemicals Trading.</p>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `,
    text: `Your ChemAxis verification code is: ${otp}. It expires in 5 minutes. Do not share this code.`,
  });
}

/**
 * 2. Welcome & Account Activated Email
 */
async function sendWelcomeEmail(email, { fullName, role, companyName }) {
  const roleTitle = role === 'SELLER' ? 'Verified Chemical Supplier' : 'Procurement Buyer';
  return sendEmail({
    to: email,
    subject: `Welcome to ChemAxis — Your ${roleTitle} Workspace is Active`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8e5; border-radius: 12px; background: #ffffff;">
        <h2 style="color: #0b7a55; margin: 0 0 16px 0;">Welcome to ChemAxis, ${fullName || 'Partner'}!</h2>
        <p style="color: #334155; font-size: 15px; line-height: 1.6;">
          Your institutional account for <strong>${companyName || 'your organization'}</strong> (${roleTitle}) has been successfully created.
        </p>
        <p style="color: #475569; font-size: 14px; line-height: 1.5;">
          ${
            role === 'SELLER'
              ? 'Our compliance desk reviews business registration and GST documents for all suppliers before granting marketplace trading permissions. You can track your verification status directly in your portal.'
              : 'You can now explore live chemical spot quotes, search verified manufacturers by CAS number, and submit Request for Quotations (RFQs).'
          }
        </p>
        <div style="margin: 24px 0;">
          <a href="${process.env.APP_BASE_URL || 'http://localhost:5173'}/login" style="background-color: #0b7a55; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600; display: inline-block;">
            Open ChemAxis Desk
          </a>
        </div>
      </div>
    `,
    text: `Welcome to ChemAxis! Your account for ${companyName || 'your organization'} is active. Log in to access the desk.`,
  });
}

/**
 * 3. Account Verification Status Updates (Seller & Buyer)
 */
async function sendAccountStatusEmail(email, companyName, status, reason = null, roleLabel = 'seller') {
  const isApproved = status === 'APPROVED' || status === 'VERIFIED';
  const noun = roleLabel === 'buyer' ? 'buyer' : 'seller';
  const titleBadge = roleLabel === 'buyer' ? 'Verified Industrial Buyer' : 'Verified Chemical Supplier';
  const approvedCapabilities = roleLabel === 'buyer'
    ? 'browse live chemical catalog pricing, request spot RFQs, approve quotations, and place binding purchase orders.'
    : 'publish physical inventory, attach specification documents, and respond to institutional RFQs.';
  const subject = isApproved
    ? `Congratulations! ${companyName} has been verified on ChemAxis`
    : `Update regarding your ${noun} application for ${companyName}`;

  return sendEmail({
    to: email,
    subject,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8e5; border-radius: 12px; background: #ffffff;">
        <h2 style="color: #0b7a55; margin: 0;">ChemAxis Compliance Desk</h2>
        <h3 style="color: #0f172a; margin-top: 16px;">Application Status: ${isApproved ? 'Approved & Verified' : 'Action Required / Rejected'}</h3>
        <p style="color: #4a5666; font-size: 15px; line-height: 1.6;">
          ${
            isApproved
              ? `Your corporate verification for <strong>${escapeHtml(companyName)}</strong> has been approved. Your ${noun} workspace is now active with the <strong>${titleBadge}</strong> badge. You can now ${approvedCapabilities}`
              : `Your ${noun} verification application for <strong>${escapeHtml(companyName)}</strong> was not approved at this time.`
          }
        </p>
        ${
          reason
            ? `<div style="background: #fef2f2; border-left: 4px solid #ef4444; padding: 12px 16px; margin: 16px 0; color: #991b1b; font-size: 14px;"><strong>Reason from Compliance Team:</strong><br/>${escapeHtml(reason)}</div>
               <p style="color: #4a5666; font-size: 14px;">You can log in to your dashboard to correct your business details or re-upload required certificates.</p>`
            : ''
        }
      </div>
    `,
    text: `Update for ${companyName}: Status is ${status}. ${reason ? 'Reason: ' + reason : ''}`,
  });
}

async function sendSellerStatusEmail(email, companyName, status, reason = null) {
  return sendAccountStatusEmail(email, companyName, status, reason, 'seller');
}

/**
 * 4. Security Event Alert
 */
async function sendSecurityAlertEmail(email, eventType, metadata = {}) {
  const subjectMap = {
    PASSWORD_CHANGED: 'Your ChemAxis password was recently changed',
    ACCOUNT_SUSPENDED: 'Security Notice: Account status updated',
    TWO_FACTOR_ENABLED: 'Two-Factor Authentication (2FA) enabled on your account',
    NEW_DEVICE_LOGIN: 'New login detected on your ChemAxis account',
  };

  return sendEmail({
    to: email,
    subject: subjectMap[eventType] || 'Security notification for your ChemAxis account',
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8e5; border-radius: 12px; background: #ffffff;">
        <h3 style="color: #0f172a; margin: 0 0 12px 0;">Security Alert: ${subjectMap[eventType] || eventType}</h3>
        <p style="color: #4a5666; font-size: 14px; line-height: 1.5;">This email is to notify you of an important security event on your ChemAxis account.</p>
        <ul style="color: #64748b; font-size: 13px; line-height: 1.6;">
          <li>Timestamp: ${new Date().toUTCString()}</li>
          ${metadata.ip ? `<li>IP Address: ${metadata.ip}</li>` : ''}
          ${metadata.device ? `<li>Device/Agent: ${metadata.device}</li>` : ''}
        </ul>
        <p style="color: #64748b; font-size: 13px; margin-top: 20px;">If you did not authorize this action, please contact <a href="mailto:security@chemaxis.trade" style="color: #0b7a55;">security@chemaxis.trade</a> immediately.</p>
      </div>
    `,
    text: `Security Alert: ${subjectMap[eventType] || eventType} on your ChemAxis account at ${new Date().toISOString()}`,
  });
}

/**
 * 5. Order Notification Email
 */
async function sendOrderNotificationEmail(email, { orderId, orderNumber, type, amount, status, counterpartyName }) {
  return sendEmail({
    to: email,
    subject: `Order Update: ${orderNumber || orderId} — ${status}`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8e5; border-radius: 12px; background: #ffffff;">
        <h2 style="color: #0b7a55; margin: 0 0 12px 0;">ChemAxis Trade Execution</h2>
        <h3 style="color: #0f172a; margin: 0 0 16px 0;">Order #${orderNumber || orderId} Update</h3>
        <p style="color: #475569; font-size: 14px; line-height: 1.5;">Status: <strong>${status}</strong></p>
        ${counterpartyName ? `<p style="color: #475569; font-size: 14px;">Counterparty: <strong>${counterpartyName}</strong></p>` : ''}
        ${amount ? `<p style="color: #475569; font-size: 14px;">Total Value: <strong>₹${Number(amount).toLocaleString('en-IN')}</strong></p>` : ''}
        <p style="color: #64748b; font-size: 13px; margin-top: 20px;">View order documents, dispatch notes, and invoices in your trade desk.</p>
      </div>
    `,
    text: `Order ${orderNumber || orderId} status updated to ${status}. Total: ₹${amount || 0}`,
  });
}

/**
 * 6. Password Reset Success Email
 */
async function sendPasswordResetSuccessEmail(email) {
  return sendSecurityAlertEmail(email, 'PASSWORD_CHANGED', {});
}

/**
 * 7. Help Desk Operational Inquiry / Support Ticket Email
 */
async function sendSupportTicketEmail({
  ticketId,
  name,
  company = '',
  email,
  phone,
  category,
  message,
  createdAt = new Date(),
}) {
  const recipient = getSupportInboxEmail();
  const formattedTime = new Date(createdAt).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const safeName = escapeHtml(name);
  const safeCompany = escapeHtml(company || 'Not provided');
  const safeEmail = escapeHtml(email);
  const safePhone = escapeHtml(phone);
  const safeCategory = escapeHtml(category);
  const safeMessage = escapeHtml(message).replace(/\n/g, '<br/>');

  return sendEmail({
    to: recipient,
    replyTo: email,
    subject: `[ChemAxis Help Desk ${ticketId}] ${category} — ${name}`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8e5; border-radius: 12px; overflow: hidden;">
        <div style="padding: 20px 28px; background: linear-gradient(135deg, #0b7a55 0%, #064e3b 100%); color: #ffffff;">
          <div style="font-size: 18px; font-weight: 700;">ChemAxis Help Desk — New Support Ticket</div>
          <div style="font-size: 12px; color: #a7f3d0; margin-top: 4px;">Reference ID: <strong>${escapeHtml(ticketId)}</strong> · Received ${escapeHtml(formattedTime)} IST</div>
        </div>
        <div style="padding: 24px 28px;">
          <table width="100%" cellpadding="8" cellspacing="0" style="border-collapse: collapse; font-size: 14px;">
            <tr style="border-bottom: 1px solid #edf2ef;">
              <td width="38%" style="font-weight: 700; color: #4a5666;">Full Name</td>
              <td style="color: #0f172a;">${safeName}</td>
            </tr>
            <tr style="border-bottom: 1px solid #edf2ef;">
              <td style="font-weight: 700; color: #4a5666;">Company / Plant Name</td>
              <td style="color: #0f172a;">${safeCompany}</td>
            </tr>
            <tr style="border-bottom: 1px solid #edf2ef;">
              <td style="font-weight: 700; color: #4a5666;">Work Email</td>
              <td><a href="mailto:${safeEmail}" style="color: #0b7a55; font-weight: 600;">${safeEmail}</a></td>
            </tr>
            <tr style="border-bottom: 1px solid #edf2ef;">
              <td style="font-weight: 700; color: #4a5666;">Contact Phone</td>
              <td style="color: #0f172a; font-family: monospace;">${safePhone}</td>
            </tr>
            <tr style="border-bottom: 1px solid #edf2ef;">
              <td style="font-weight: 700; color: #4a5666;">Inquiry Category</td>
              <td style="color: #0b7a55; font-weight: 700;">${safeCategory}</td>
            </tr>
          </table>
          <div style="margin-top: 20px; padding: 16px; background: #f8faf9; border: 1px solid #e2e8e5; border-radius: 8px;">
            <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #4a5666; margin-bottom: 8px;">Message / Order Reference</div>
            <div style="font-size: 14px; color: #0f172a; line-height: 1.6;">${safeMessage}</div>
          </div>
          <p style="font-size: 12px; color: #64748b; margin-top: 20px;">Tip: Click Reply in Gmail to respond directly to ${safeEmail}.</p>
        </div>
      </div>
    `,
    text: [
      `ChemAxis Help Desk — New Support Ticket (${ticketId})`,
      `Received: ${formattedTime} IST`,
      `Full Name: ${name}`,
      `Company / Plant Name: ${company || 'Not provided'}`,
      `Work Email: ${email}`,
      `Contact Phone: ${phone}`,
      `Inquiry Category: ${category}`,
      '',
      'Message / Order Reference:',
      message,
    ].join('\n'),
  });
}

module.exports = {
  getSupportInboxEmail,
  sendEmail,
  sendOtpEmail,
  sendWelcomeEmail,
  sendAccountStatusEmail,
  sendSellerStatusEmail,
  sendSecurityAlertEmail,
  sendOrderNotificationEmail,
  sendPasswordResetSuccessEmail,
  sendSupportTicketEmail,
};
