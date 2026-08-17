const nodemailer = require('nodemailer');
const { decrypt } = require('./encryption');

const getTransporter = (adminUser, allowFallback = false) => {
  // Use admin's own Gmail if configured
  if (adminUser && adminUser.smtpUser && adminUser.smtpPassEncrypted) {
    const pass = decrypt(adminUser.smtpPassEncrypted);
    if (pass) {
      return nodemailer.createTransport({
        host: 'smtp.gmail.com', port: 587, secure: false,
        auth: { user: adminUser.smtpUser, pass }
      });
    }
  }
  // Fallback to .env SMTP — only allowed for OTP/forgot-password emails
  if (!allowFallback) {
    throw new Error('SMTP_NOT_CONFIGURED');
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: parseInt(process.env.SMTP_PORT),
    secure: false, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
};

const getFromAddress = (adminUser) => {
  if (adminUser && adminUser.smtpUser) return `Meeting Scheduler <${adminUser.smtpUser}>`;
  return process.env.EMAIL_FROM || 'Meeting Scheduler <noreply@meetingscheduler.app>';
};

const sendMail = async (adminUser, { to, subject, html, replyTo, allowFallback = false }) => {
  const transporter = getTransporter(adminUser, allowFallback);
  const from = getFromAddress(adminUser);
  await transporter.sendMail({ from, to, subject, html, replyTo: replyTo || from });
};
// Verify SMTP credentials (called at registration)
const verifySmtp = async (smtpUser, smtpPass) => {
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 587, secure: false,
    auth: { user: smtpUser, pass: smtpPass }
  });
  await transporter.verify();
  return true;
};

module.exports = { sendMail, verifySmtp, getTransporter, getFromAddress };
