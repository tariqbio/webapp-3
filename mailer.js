const nodemailer = require('nodemailer');

// Configure via env vars. Works with Gmail, SendGrid SMTP, Mailgun, etc.
// For Gmail: enable "App Passwords" in Google Account → Security
// Set SMTP_USER=you@gmail.com  SMTP_PASS=your-app-password
// For local dev with no email: set SKIP_EMAIL=true and OTP is logged to console

const transporter = nodemailer.createTransport({
  host:   process.env.SMTP_HOST   || 'smtp.gmail.com',
  port:   parseInt(process.env.SMTP_PORT || '587'),
  secure: process.env.SMTP_SECURE === 'true',
  auth: {
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
  },
});

async function sendOTP(to, name, otp) {
  if (process.env.SKIP_EMAIL === 'true' || !process.env.SMTP_USER) {
    // Dev mode — just log it
    console.log(`\n📧  OTP for ${to}: ${otp}\n`);
    return true;
  }

  const html = `
<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#0f1117;font-family:'Segoe UI',sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0">
<tr><td align="center" style="padding:40px 20px">
<table width="480" cellpadding="0" cellspacing="0" style="background:linear-gradient(135deg,#1a1f2e,#16213e);border-radius:16px;border:1px solid #2d3550;overflow:hidden;">
  <tr><td style="padding:40px 40px 32px">
    <div style="font-size:24px;font-weight:700;color:#f0f2f8;margin-bottom:8px">💰 ExpenseShare</div>
    <div style="font-size:14px;color:#7a82a0;margin-bottom:32px">Verify your email</div>
    <div style="font-size:15px;color:#c9cee0;margin-bottom:24px">Hi ${name}, enter this code to verify your account:</div>
    <div style="background:linear-gradient(135deg,#1e3a6e,#2d1b69);border:1px solid #3b5bdb;border-radius:12px;padding:24px;text-align:center;margin-bottom:24px">
      <span style="font-size:40px;font-weight:800;letter-spacing:12px;color:#60a5fa;font-family:monospace">${otp}</span>
    </div>
    <div style="font-size:13px;color:#555e7a">This code expires in <strong style="color:#c9cee0">15 minutes</strong>. If you didn't request this, ignore this email.</div>
  </td></tr>
  <tr><td style="padding:16px 40px 24px;border-top:1px solid #2d3550">
    <div style="font-size:12px;color:#555e7a">ExpenseShare — Track together</div>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  await transporter.sendMail({
    from: `"ExpenseShare" <${process.env.SMTP_USER}>`,
    to,
    subject: `${otp} — Your ExpenseShare verification code`,
    html,
  });
  return true;
}

async function sendInvite(to, inviterName, groupName, inviteCode, appUrl) {
  if (process.env.SKIP_EMAIL === 'true' || !process.env.SMTP_USER) {
    console.log(`\n📧  Invite link for ${to}: ${appUrl}/join/${inviteCode}\n`);
    return true;
  }

  const link = `${appUrl}/join/${inviteCode}`;
  const html = `
<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#0f1117;font-family:'Segoe UI',sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0">
<tr><td align="center" style="padding:40px 20px">
<table width="480" cellpadding="0" cellspacing="0" style="background:linear-gradient(135deg,#1a1f2e,#16213e);border-radius:16px;border:1px solid #2d3550;overflow:hidden;">
  <tr><td style="padding:40px">
    <div style="font-size:24px;font-weight:700;color:#f0f2f8;margin-bottom:32px">💰 ExpenseShare</div>
    <div style="font-size:17px;color:#c9cee0;margin-bottom:8px"><strong style="color:#f0f2f8">${inviterName}</strong> invited you to join</div>
    <div style="font-size:24px;font-weight:700;color:#60a5fa;margin-bottom:24px">${groupName}</div>
    <a href="${link}" style="display:block;background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;text-decoration:none;padding:14px 28px;border-radius:10px;font-size:15px;font-weight:600;text-align:center;margin-bottom:20px">Join the group →</a>
    <div style="font-size:13px;color:#555e7a;margin-bottom:8px">Or use this invite code manually:</div>
    <div style="background:#1e2a40;border:1px solid #3b5bdb;border-radius:8px;padding:12px;text-align:center;font-size:22px;font-weight:700;letter-spacing:6px;color:#60a5fa;font-family:monospace;margin-bottom:20px">${inviteCode}</div>
    <div style="font-size:12px;color:#555e7a">This invite doesn't expire. Sign up at <a href="${appUrl}" style="color:#60a5fa">${appUrl}</a> if you don't have an account.</div>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  await transporter.sendMail({
    from: `"${inviterName} via ExpenseShare" <${process.env.SMTP_USER}>`,
    to,
    subject: `${inviterName} invited you to "${groupName}" on ExpenseShare`,
    html,
  });
  return true;
}

module.exports = { sendOTP, sendInvite };
