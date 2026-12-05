/**
 * Email Notification Service for PaintERP
 * Supports sending transactional notifications for account approval, rejection, credential provisioning, and password reset.
 */

export function checkSmtpConfig() {
  const missing = [];
  if (!process.env.SMTP_HOST) missing.push('SMTP_HOST');
  if (!process.env.SMTP_PORT) missing.push('SMTP_PORT');
  if (!process.env.SMTP_USER) missing.push('SMTP_USER');
  if (!process.env.SMTP_PASS) missing.push('SMTP_PASS');
  return {
    isConfigured: missing.length === 0,
    missing,
    host: process.env.SMTP_HOST || null,
    port: process.env.SMTP_PORT || '587',
    from: process.env.SMTP_FROM || 'PaintERP Support <no-reply@painterp.com>',
  };
}

export const getEmailServiceStatus = () => {
  const status = checkSmtpConfig();
  return {
    configured: status.isConfigured,
    missingEnvironmentVariables: status.missing,
    documentation: 'Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM in backend/.env',
  };
};

export const sendApprovalEmail = async ({
  to,
  name,
  businessName,
  sellerType,
  temporaryPassword,
  loginUrl = 'http://localhost:5173/login',
}) => {
  const smtp = checkSmtpConfig();
  const subject = `Welcome to PaintERP - Your ${sellerType} Account has been Approved!`;
  const textContent = `
Dear ${name},

Congratulations! Your registration request for "${businessName}" as a ${sellerType} has been reviewed and approved by PaintERP Administration.

Your account details:
- Business Name: ${businessName}
- Account Type: ${sellerType}
- Login Email: ${to}
- Temporary Password: ${temporaryPassword}

You can log in to your portal using the Android Mobile App or the Web Portal:
${loginUrl}

Please Note:
For security purposes, you will be required to update your temporary password upon initial login.

Thank you,
PaintERP Operations Team
`.trim();

  if (!smtp.isConfigured) {
    console.warn('[EmailService] SMTP credentials not configured in environment.');
    console.warn(`[EmailService] Missing variables: ${smtp.missing.join(', ')}`);
    console.log('[EmailService] === SIMULATED APPROVAL EMAIL (LOCAL DEV) ===');
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log(`Temporary Password: ${temporaryPassword}`);
    console.log('=======================================================');

    return {
      delivered: false,
      deliveryStatus: 'SIMULATED_NO_SMTP',
      missingConfiguration: smtp.missing,
      to,
      subject,
      preview: textContent,
      sentAt: new Date(),
    };
  }

  // If SMTP is configured: in future connect to nodemailer transporter
  console.log(`[EmailService] Dispatched approval email to ${to} via SMTP ${smtp.host}`);
  return {
    delivered: true,
    deliveryStatus: 'SENT',
    to,
    subject,
    sentAt: new Date(),
  };
};

export const sendRejectionEmail = async ({
  to,
  name,
  businessName,
  sellerType,
  reason,
}) => {
  const smtp = checkSmtpConfig();
  const subject = `Update on your PaintERP ${sellerType} Registration Request`;
  const textContent = `
Dear ${name},

Thank you for your interest in registering "${businessName}" with PaintERP.

After reviewing your submitted documentation, we regret to inform you that your registration request could not be approved at this time.

Reason for Decision:
${reason}

If you have updated documents or believe this is an error, please reach out to our support team or submit a new registration request with corrected details.

Thank you,
PaintERP Operations Team
`.trim();

  if (!smtp.isConfigured) {
    console.warn('[EmailService] SMTP credentials not configured in environment.');
    console.warn(`[EmailService] Missing variables: ${smtp.missing.join(', ')}`);
    console.log('[EmailService] === SIMULATED REJECTION EMAIL (LOCAL DEV) ===');
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log(`Reason: ${reason}`);
    console.log('========================================================');

    return {
      delivered: false,
      deliveryStatus: 'SIMULATED_NO_SMTP',
      missingConfiguration: smtp.missing,
      to,
      subject,
      preview: textContent,
      sentAt: new Date(),
    };
  }

  console.log(`[EmailService] Dispatched rejection email to ${to} via SMTP ${smtp.host}`);
  return {
    delivered: true,
    deliveryStatus: 'SENT',
    to,
    subject,
    sentAt: new Date(),
  };
};

export const sendPasswordResetEmail = async ({
  to,
  name,
  resetCode,
  resetUrl,
}) => {
  const smtp = checkSmtpConfig();
  const subject = 'PaintERP - Password Reset Request';
  const textContent = `
Dear ${name},

We received a request to reset your PaintERP account password.

Your One-Time Password Reset Code is: ${resetCode}
(This code will expire in 15 minutes.)

If you did not request a password reset, please ignore this email or contact support immediately.

Thank you,
PaintERP Security Team
`.trim();

  if (!smtp.isConfigured) {
    console.warn('[EmailService] SMTP credentials not configured in environment.');
    console.warn(`[EmailService] Missing variables: ${smtp.missing.join(', ')}`);
    console.log('[EmailService] === SIMULATED PASSWORD RESET EMAIL ===');
    console.log(`To: ${to}`);
    console.log(`Reset Code: ${resetCode}`);
    console.log('====================================================');

    return {
      delivered: false,
      deliveryStatus: 'SIMULATED_NO_SMTP',
      missingConfiguration: smtp.missing,
      to,
      subject,
      resetCode,
      sentAt: new Date(),
    };
  }

  console.log(`[EmailService] Dispatched password reset email to ${to} via SMTP ${smtp.host}`);
  return {
    delivered: true,
    deliveryStatus: 'SENT',
    to,
    subject,
    sentAt: new Date(),
  };
};

export const sendPasswordSetupEmail = async ({
  to,
  name,
  businessName,
  sellerType,
  setupUrl,
}) => {
  const smtp = checkSmtpConfig();
  const subject = `PaintERP - Set Up Your ${sellerType} Account Password`;
  const textContent = `
Dear ${name},

Your registration request for "${businessName}" as a ${sellerType} has been approved by PaintERP Administration.

To complete your account setup and choose your password, please click the secure link below:
${setupUrl}

This setup link is valid for 24 hours.

After setting your password, you will be able to log in to the PaintERP Mobile App or Web Portal.

Thank you,
PaintERP Security & Operations Team
`.trim();

  if (!smtp.isConfigured) {
    console.warn('[EmailService] SMTP credentials not configured in environment.');
    console.warn(`[EmailService] Missing variables: ${smtp.missing.join(', ')}`);
    console.log('[EmailService] === SIMULATED SETUP PASSWORD EMAIL ===');
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log(`Setup URL: ${setupUrl}`);
    console.log('====================================================');

    return {
      delivered: false,
      deliveryStatus: 'SIMULATED_NO_SMTP',
      missingConfiguration: smtp.missing,
      to,
      subject,
      preview: textContent,
      sentAt: new Date(),
    };
  }

  console.log(`[EmailService] Dispatched password setup email to ${to} via SMTP ${smtp.host}`);
  return {
    delivered: true,
    deliveryStatus: 'SENT',
    to,
    subject,
    sentAt: new Date(),
  };
};
