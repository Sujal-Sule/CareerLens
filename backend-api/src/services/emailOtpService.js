const crypto = require('crypto');
const nodemailer = require('nodemailer');

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;

function isSmtpConfigured() {
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '').trim();
  return Boolean(user && pass);
}

function hashOtp(email, otp) {
  const secret = process.env.JWT_SECRET || 'fallback_secret';
  return crypto
    .createHash('sha256')
    .update(`${String(email).trim().toLowerCase()}:${String(otp).trim()}:${secret}`)
    .digest('hex');
}

function verifyOtpHash(email, otp, storedHash) {
  if (!storedHash || !otp) return false;
  const candidate = Buffer.from(hashOtp(email, otp), 'hex');
  const expected = Buffer.from(String(storedHash), 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function createTransporter() {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

async function issueAndSendEmailOtp(user) {
  const otp = crypto.randomInt(100000, 1000000).toString();
  user.emailOtpHash = hashOtp(user.email, otp);
  user.emailOtpExpiresAt = new Date(Date.now() + OTP_TTL_MS);
  user.emailOtpAttempts = 0;
  user.lastOtpSentAt = new Date();
  await user.save();

  if (isSmtpConfigured()) {
    const transporter = createTransporter();
    const fromAddr = process.env.SMTP_FROM || process.env.SMTP_USER;
    await transporter.sendMail({
      from: `"CareerLens Security" <${fromAddr}>`,
      to: user.email,
      subject: `${otp} is your CareerLens verification code`,
      text: `Your CareerLens verification code is ${otp}. It expires in 10 minutes.\n\nIf you did not request this, you can safely ignore this email.`,
      html: `
        <div style="font-family: Inter, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #0a1128;">
          <h2 style="margin: 0 0 12px; font-size: 20px;">Verify your CareerLens email</h2>
          <p style="margin: 0 0 20px; color: #334155; font-size: 14px; line-height: 1.5;">
            Enter this 6-digit verification code to confirm your email address and unlock your workspace:
          </p>
          <div style="padding: 16px; border-radius: 10px; background: #f1f5f9; text-align: center; font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #0a1128;">
            ${otp}
          </div>
          <p style="margin: 18px 0 0; color: #64748b; font-size: 12px;">
            This code expires in 10 minutes.
          </p>
        </div>
      `
    });
    return { delivery: 'smtp' };
  }

  console.log(`[CareerLens OTP] Verification code for ${user.email}: ${otp}`);
  return {
    delivery: 'dev_console',
    ...(process.env.NODE_ENV !== 'production' ? { devOtp: otp } : {})
  };
}

async function sendNotificationEmail({ to, subject, text, html } = {}) {
  const recipient = String(to || '').trim();
  if (!recipient) {
    return { delivery: 'skipped' };
  }

  if (isSmtpConfigured()) {
    const transporter = createTransporter();
    const fromAddr = process.env.SMTP_FROM || process.env.SMTP_USER;
    await transporter.sendMail({
      from: `"CareerLens Notifications" <${fromAddr}>`,
      to: recipient,
      subject: String(subject || 'CareerLens Notification'),
      text: String(text || ''),
      ...(html ? { html } : {})
    });
    return { delivery: 'smtp' };
  }

  console.log(`[CareerLens Mail] To: ${recipient} | Subject: ${subject}\n${text || ''}`);
  return { delivery: 'dev_console' };
}

module.exports = {
  OTP_TTL_MS,
  OTP_RESEND_COOLDOWN_MS,
  isSmtpConfigured,
  verifyOtpHash,
  issueAndSendEmailOtp,
  sendNotificationEmail
};
