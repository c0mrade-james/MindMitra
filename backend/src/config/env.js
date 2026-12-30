require('dotenv').config();

const required = ['MONGO_URI', 'ACCESS_TOKEN_SECRET', 'REFRESH_TOKEN_SECRET'];

for (const key of required) {
  if (!process.env[key]) {
    // eslint-disable-next-line no-console
    console.error(`FATAL: Missing required environment variable: ${key}`);
    process.exit(1);
  }
}

const smtpHost = process.env.SMTP_HOST || '';
const smtpPort = Number(process.env.SMTP_PORT) || 587;
const smtpUser = process.env.SMTP_USER || '';
const smtpPass = process.env.SMTP_PASS || '';
const isGmailSmtp = /gmail\.com$/i.test(smtpHost) || /@gmail\.com$/i.test(smtpUser);
const emailFrom = process.env.EMAIL_FROM || (smtpUser ? `MindMitra <${smtpUser}>` : 'MindMitra <onboarding@resend.dev>');
// Gmail rewrites/rejects the From header unless it matches the authenticated
// account (or a verified "Send mail as" alias), so fall back to SMTP_USER.
const smtpFrom = process.env.SMTP_FROM || (isGmailSmtp && smtpUser ? `MindMitra <${smtpUser}>` : emailFrom);

module.exports = {
  port: process.env.PORT || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  mongoUri: process.env.MONGO_URI,
  accessTokenSecret: process.env.ACCESS_TOKEN_SECRET,
  accessTokenExpiry: process.env.ACCESS_TOKEN_EXPIRY || '15m',
  refreshTokenSecret: process.env.REFRESH_TOKEN_SECRET,
  refreshTokenExpiry: process.env.REFRESH_TOKEN_EXPIRY || '7d',
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },
  email: {
    apiKey: process.env.RESEND_API_KEY || process.env.EMAIL_API_KEY || '',
    from: emailFrom,
    smtp: {
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      requireTLS: smtpPort === 587,
      user: smtpUser,
      pass: smtpPass,
      from: smtpFrom,
    },
  },
  geminiApiKey: process.env.GEMINI_API_KEY,
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  rateLimit: {
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
    max: Number(process.env.RATE_LIMIT_MAX) || 200,
  },
  xirsys: {
    ident: process.env.XIRSYS_USERNAME || '',
    secret: process.env.XIRSYS_API_KEY || '',
    channel: process.env.XIRSYS_CHANNEL || '',
  },
  iceServers: process.env.ICE_SERVERS || '',
};
