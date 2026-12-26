const { Resend } = require('resend');
const nodemailer = require('nodemailer');
const env = require('../config/env');
const logger = require('../utils/logger');

let resend = null;
if (env.email.apiKey) {
  resend = new Resend(env.email.apiKey);
}

let smtpTransporter = null;

const getSmtpTransporter = () => {
  const { host, port, secure, requireTLS, user, pass } = env.email.smtp;
  if (!host || !user || !pass) return null;
  if (!smtpTransporter) {
    smtpTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      requireTLS,
      auth: { user, pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return smtpTransporter;
};

const isEmailConfigured = () => Boolean(resend || getSmtpTransporter());

const sendViaResend = async ({ to, subject, html, text }) => {
  const { data, error } = await resend.emails.send({
    from: env.email.from,
    to,
    subject,
    html,
    text,
  });
  if (error) throw new Error(error.message || 'Resend request failed');
  return { sent: true, provider: 'resend', id: data?.id };
};

const sendViaSmtp = async ({ to, subject, html, text }) => {
  const transporter = getSmtpTransporter();
  if (!transporter) throw new Error('SMTP is not configured');
  const info = await transporter.sendMail({
    from: env.email.smtp.from,
    to,
    subject,
    html,
    text,
  });
  return { sent: true, provider: 'smtp', id: info.messageId };
};

const sendEmail = async ({ to, subject, html, text }) => {
  if (!isEmailConfigured()) {
    logger.warn('Email service is not configured. Set RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS.');
    return { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
  }

  const errors = [];

  if (resend) {
    try {
      const result = await sendViaResend({ to, subject, html, text });
      logger.info(`Email sent to ${to} via Resend. Email ID: ${result.id}`);
      return result;
    } catch (err) {
      errors.push(`Resend: ${err.message}`);
      logger.error('Resend Error:', err.message);
    }
  }

  if (getSmtpTransporter()) {
    try {
      const result = await sendViaSmtp({ to, subject, html, text });
      logger.info(`Email sent to ${to} via SMTP. Message ID: ${result.id}`);
      return result;
    } catch (err) {
      errors.push(`SMTP: ${err.message}`);
      logger.error('SMTP Error:', err.message);
    }
  }

  return { sent: false, reason: errors.join(' | ') || 'Email delivery failed' };
};

const sendVerificationEmail = (to, verifyUrl) =>
  sendEmail({
    to,
    subject: 'Verify your MindMitra account',
    html: `
<div style="font-family: Arial, sans-serif; max-width:600px; margin:auto;">
  <h2>Welcome to MindMitra</h2>
  <p>Thank you for creating your account.</p>
  <p>Please click the button below to verify your email address.</p>
  <a href="${verifyUrl}"
     style="background:#1F4B43;color:white;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block;">
    Verify Email
  </a>
  <p style="margin-top:20px;">This verification link will expire in 24 hours.</p>
  <p>If you didn't create this account, you can safely ignore this email.</p>
</div>
`,
    text: `Welcome to MindMitra!\n\nVerify your email: ${verifyUrl}\n\nThis link expires in 24 hours.`,
  });

const sendPasswordResetEmail = (to, resetUrl) =>
  sendEmail({
    to,
    subject: 'Reset your MindMitra password',
    html: `
<div style="font-family: Arial, sans-serif; max-width:600px; margin:auto;">
  <h2>Reset your password</h2>
  <p>We received a request to reset your MindMitra password.</p>
  <p>Click the button below to choose a new password. This link expires in 1 hour.</p>
  <a href="${resetUrl}"
     style="background:#1F4B43;color:white;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block;">
    Reset Password
  </a>
  <p style="margin-top:20px;">If the button doesn't work, copy and paste this link into your browser:</p>
  <p style="word-break:break-all;">${resetUrl}</p>
  <p>If you didn't request this, you can safely ignore this email.</p>
</div>
`,
    text: `Reset your MindMitra password: ${resetUrl}\n\nThis link expires in 1 hour. If you didn't request this, ignore this email.`,
  });

module.exports = {
  sendEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  isEmailConfigured,
};
