import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ApiResponse } from '../utils/apiResponse.js';
import { ApiError } from '../utils/apiError.js';
import { RegistrationPolicy } from '../models/RegistrationPolicy.js';
import { RegistrationRequest } from '../models/RegistrationRequest.js';
import { User } from '../models/User.js';
import { Seller } from '../models/Seller.js';
import { seedDefaultChartOfAccounts } from '../services/chartOfAccountsService.js';
import { ALL_PERMISSIONS } from '../constants/roles.js';
import { GST_STATE_CODES } from '../constants/gstConstants.js';
import { validateGSTIN } from '../utils/gstinValidator.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import {
  sendApprovalEmail,
  sendRejectionEmail,
  sendPasswordSetupEmail,
  checkSmtpConfig,
} from '../utils/emailService.js';
import {
  MAX_DOCUMENT_SIZE,
  STORAGE_DIRECTORY,
  removeUploadedFiles,
} from '../middleware/registrationDocumentUpload.js';

const DOCUMENT_TYPES = {
  gstCertificate: 'GST_CERTIFICATE',
  gumastaCertificate: 'GUMASTA_CERTIFICATE',
};

function getUploadedFiles(req) {
  return {
    gstCertificate: req.files?.gstCertificate?.[0],
    gumastaCertificate: req.files?.gumastaCertificate?.[0],
  };
}

function parseBoolean(value) {
  if (value === 'true' || value === true) {
    return true;
  }
  if (value === 'false' || value === false) {
    return false;
  }
  return null;
}

function safeOriginalName(name) {
  return path
    .basename(name)
    .replace(/[^\w.-]/g, '_')
    .slice(0, 120);
}

const STATE_ABBREVIATIONS = {
  mp: '23',
  'm.p.': '23',
  'm.p': '23',
  'madhya pradesh': '23',
  cg: '22',
  'c.g.': '22',
  'c.g': '22',
  chhattisgarh: '22',
  up: '09',
  'u.p.': '09',
  'u.p': '09',
  'uttar pradesh': '09',
  dl: '07',
  delhi: '07',
  'nct of delhi': '07',
  mh: '27',
  maharashtra: '27',
  rj: '08',
  rajasthan: '08',
  gj: '24',
  gujarat: '24',
  ka: '29',
  karnataka: '29',
  kl: '32',
  kerala: '32',
  tn: '33',
  'tamil nadu': '33',
  wb: '19',
  'west bengal': '19',
  br: '10',
  bihar: '10',
  hr: '06',
  haryana: '06',
  pb: '03',
  punjab: '03',
  uk: '05',
  ua: '05',
  uttarakhand: '05',
  hp: '02',
  'himachal pradesh': '02',
  jk: '01',
  'jammu & kashmir': '01',
  'jammu and kashmir': '01',
  jh: '20',
  jharkhand: '20',
  or: '21',
  od: '21',
  odisha: '21',
  orissa: '21',
  ts: '36',
  tg: '36',
  telangana: '36',
  ap: '37',
  'andhra pradesh': '37',
  ga: '30',
  goa: '30',
  as: '18',
  assam: '18',
  ch: '04',
  chandigarh: '04',
  sk: '11',
  sikkim: '11',
  ar: '12',
  'arunachal pradesh': '12',
  nl: '13',
  nagaland: '13',
  mn: '14',
  manipur: '14',
  mz: '15',
  mizoram: '15',
  tr: '16',
  tripura: '16',
  ml: '17',
  meghalaya: '17',
  dn: '26',
  dd: '26',
  'dadra and nagar haveli and daman and diu': '26',
  'dadra & nagar haveli and daman & diu': '26',
  ld: '31',
  lakshadweep: '31',
  py: '34',
  puducherry: '34',
  pondicherry: '34',
  an: '35',
  'andaman and nicobar islands': '35',
  'andaman & nicobar islands': '35',
  la: '38',
  ladakh: '38',
};

function resolveStateCodeAndName(stateInput) {
  if (!stateInput) {
    return { stateCode: '27', stateName: 'Maharashtra' };
  }
  const clean = stateInput.trim().toLowerCase();
  const normalizedClean = clean.replace(/&/g, 'and').replace(/\s+/g, ' ');
  if (STATE_ABBREVIATIONS[clean]) {
    const code = STATE_ABBREVIATIONS[clean];
    return { stateCode: code, stateName: GST_STATE_CODES[code] };
  }
  if (STATE_ABBREVIATIONS[normalizedClean]) {
    const code = STATE_ABBREVIATIONS[normalizedClean];
    return { stateCode: code, stateName: GST_STATE_CODES[code] };
  }
  for (const [code, name] of Object.entries(GST_STATE_CODES)) {
    const normalizedName = name.toLowerCase().replace(/&/g, 'and').replace(/\s+/g, ' ');
    if (
      normalizedName === normalizedClean ||
      normalizedName.includes(normalizedClean) ||
      normalizedClean.includes(normalizedName)
    ) {
      return { stateCode: code, stateName: name };
    }
  }
  return { stateCode: '27', stateName: 'Maharashtra' };
}

async function identifyDocument(file) {
  const bytes = await fs.promises.readFile(file.path);
  let extension = path.extname(file.originalname).toLowerCase();
  if (!extension) {
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      extension = '.jpg';
    } else if (
      bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ) {
      extension = '.png';
    } else if (bytes.subarray(0, 5).toString() === '%PDF-') {
      extension = '.pdf';
    }
  }

  const signatureMatches =
    (extension === '.pdf' && bytes.subarray(0, 5).toString() === '%PDF-') ||
    (extension === '.png' &&
      bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    ((extension === '.jpg' || extension === '.jpeg') &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8);

  if (!signatureMatches) {
    throw ApiError.badRequest('A document does not contain valid PDF, JPG, JPEG, or PNG data.');
  }

  const rawMime = (file.mimetype || '').toLowerCase();
  const resolvedMime =
    rawMime === 'application/octet-stream' || !rawMime
      ? extension === '.pdf'
        ? 'application/pdf'
        : extension === '.png'
          ? 'image/png'
          : 'image/jpeg'
      : rawMime === 'image/jpg'
        ? 'image/jpeg'
        : rawMime;

  return {
    storageName: path.basename(file.path),
    originalName: safeOriginalName(file.originalname || `document${extension}`),
    mimeType: resolvedMime,
    size: file.size,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    verificationStatus: 'PENDING',
    uploadedAt: new Date(),
  };
}

async function readPolicy() {
  try {
    const policy = await RegistrationPolicy.findOne({ key: 'global' }).lean();
    return {
      gumastaRequired: policy?.gumastaRequired ?? true,
      maxDocumentSizeBytes: MAX_DOCUMENT_SIZE,
    };
  } catch (error) {
    return {
      gumastaRequired: true,
      maxDocumentSizeBytes: MAX_DOCUMENT_SIZE,
    };
  }
}

export async function getRegistrationPolicy(req, res, next) {
  try {
    return ApiResponse.success(
      res,
      await readPolicy(),
      'Registration requirements loaded successfully.',
    );
  } catch (error) {
    return next(error);
  }
}

export async function updateRegistrationPolicy(req, res, next) {
  try {
    if (typeof req.body?.gumastaRequired !== 'boolean') {
      throw ApiError.badRequest('gumastaRequired must be a boolean value.');
    }

    const policy = await RegistrationPolicy.findOneAndUpdate(
      { key: 'global' },
      {
        $set: {
          gumastaRequired: req.body.gumastaRequired,
          updatedBy: req.user?._id || null,
        },
        $setOnInsert: { key: 'global' },
      },
      { new: true, upsert: true, runValidators: true },
    ).lean();

    return ApiResponse.success(
      res,
      {
        gumastaRequired: policy.gumastaRequired,
        maxDocumentSizeBytes: MAX_DOCUMENT_SIZE,
      },
      'Registration requirements updated successfully.',
    );
  } catch (error) {
    return next(error);
  }
}

export async function createRegistrationRequest(req, res, next) {
  const uploaded = getUploadedFiles(req);
  console.log(
    `[RegistrationController] Incoming registration request. sellerType="${req.body.sellerType}", ownerName="${req.body.ownerName}", mobile="${req.body.mobile}", email="${req.body.email}", businessName="${req.body.businessName}", state="${req.body.state}", gstRegistered=${req.body.gstRegistered}, gstin="${req.body.gstin}"`
  );
  try {
    const sellerType = String(req.body.sellerType || '').toUpperCase();
    const ownerName = String(req.body.ownerName || '').trim();
    const mobile = String(req.body.mobile || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const businessName = String(req.body.businessName || '').trim();
    const address = String(req.body.address || '').trim();
    const city = String(req.body.city || '').trim();
    const state = String(req.body.state || '').trim();
    const pincode = String(req.body.pincode || '').trim();
    const explicitGstRegistered = parseBoolean(req.body.gstRegistered);
    const gstin = String(req.body.gstin || '').trim().toUpperCase();
    const declarationAccepted = parseBoolean(req.body.declarationAccepted);

    if (!['DISTRIBUTOR', 'DEALER'].includes(sellerType)) {
      throw ApiError.badRequest('Only Distributor and Dealer registration requests are accepted.');
    }
    if (
      !ownerName ||
      !mobile ||
      !email ||
      !businessName ||
      !address ||
      !city ||
      !state ||
      !pincode
    ) {
      throw ApiError.badRequest('Complete all required owner and business details.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw ApiError.badRequest('Enter a valid email address.');
    }
    const mobileDigits = mobile.replace(/\D/g, '');
    if (mobileDigits.length < 10 || mobileDigits.length > 13) {
      throw ApiError.badRequest('Enter a valid mobile number.');
    }
    if (!/^\d{6}$/.test(pincode)) {
      throw ApiError.badRequest('Enter a valid 6-digit PIN code.');
    }
    if (declarationAccepted !== true) {
      throw ApiError.badRequest('Please accept the declaration before submitting.');
    }

    const hasGstin = gstin.length > 0;

    if (explicitGstRegistered === true && !hasGstin) {
      throw ApiError.badRequest('Enter a valid 15-character GSTIN.');
    }
    if (explicitGstRegistered === false && hasGstin) {
      throw ApiError.badRequest('GSTIN must be empty when the business is not GST registered.');
    }

    if (hasGstin) {
      if (!/^\d{2}[A-Z0-9]{13}$/.test(gstin)) {
        throw ApiError.badRequest('Enter a valid 15-character GSTIN.');
      }
      const gstinResult = validateGSTIN(gstin);
      if (!gstinResult.isValid) {
        throw ApiError.badRequest(gstinResult.message);
      }
      const resolvedState = resolveStateCodeAndName(state);
      if (resolvedState.stateCode !== gstinResult.stateCode) {
        throw ApiError.badRequest(
          `State code mismatch: GSTIN "${gstin}" starts with state code ${gstinResult.stateCode} (${gstinResult.stateName}), which does not match your business state "${state}" (${resolvedState.stateName} - code ${resolvedState.stateCode}). Please enter a valid GSTIN for ${resolvedState.stateName} or correct the business state.`
        );
      }
    }

    const policy = await readPolicy();
    if (explicitGstRegistered === true && !uploaded.gstCertificate) {
      throw ApiError.badRequest('Upload the GST certificate for a GST-registered business.');
    }
    if (policy.gumastaRequired && !uploaded.gumastaCertificate) {
      throw ApiError.badRequest('Upload the required Gumasta or alternate business proof.');
    }

    // Do not mark a business as GST registered without verified GST details & certificate
    // when the legacy explicit Yes/No toggle is omitted.
    const gstRegistered =
      explicitGstRegistered !== null
        ? explicitGstRegistered
        : Boolean(hasGstin && uploaded.gstCertificate);

    const existingUser = await User.findOne({ email }).select('_id').lean();
    if (existingUser) {
      throw ApiError.conflict('An account already uses this email address.');
    }
    const pendingRequest = await RegistrationRequest.findOne({
      email,
      status: 'PENDING',
    })
      .select('_id')
      .lean();
    if (pendingRequest) {
      throw ApiError.conflict('A registration request for this email is already awaiting review.');
    }

    const documents = [];
    for (const [fieldName, type] of Object.entries(DOCUMENT_TYPES)) {
      const file = uploaded[fieldName];
      if (file) {
        documents.push({ type, ...(await identifyDocument(file)) });
      }
    }

    const reference = `PER-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
      .randomBytes(4)
      .toString('hex')
      .toUpperCase()}`;
    const verificationMethod = uploaded.gstCertificate
      ? 'GST_CERTIFICATE'
      : uploaded.gumastaCertificate
        ? 'GUMASTA_CERTIFICATE'
        : 'MANUAL_REVIEW';

    const request = await RegistrationRequest.create({
      reference,
      sellerType,
      ownerName,
      mobile,
      email,
      businessName,
      address,
      city,
      state,
      pincode,
      gstRegistered,
      gstin: hasGstin ? gstin : '',
      verificationMethod,
      status: 'PENDING',
      declarationAccepted: true,
      documents,
      history: [{ status: 'PENDING', reason: 'Registration submitted from mobile app.' }],
    });

    console.log(
      `[RegistrationController] Successfully saved RegistrationRequest with ID: ${request._id}, Reference: ${request.reference}, Status: ${request.status}`
    );

    return ApiResponse.created(
      res,
      {
        id: request._id,
        requestId: request._id,
        reference: request.reference,
        status: request.status,
        submittedAt: request.submittedAt,
      },
      'Your registration request has been submitted successfully.',
    );
  } catch (error) {
    try {
      await removeUploadedFiles(req.files);
    } catch (cleanupError) {
      return next(cleanupError);
    }
    if (error.code === 11000) {
      return next(
        ApiError.conflict('A registration request with these details is already awaiting review.'),
      );
    }
    return next(error);
  }
}

/**
 * Get registration requests with search, filtering, and pagination
 */
export async function getRegistrationRequests(req, res, next) {
  try {
    const {
      status,
      sellerType,
      search,
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = req.query;

    const filter = {};

    if (status && status !== 'ALL') {
      if (status === 'BLOCKED_DEACTIVATED') {
        filter.status = { $in: ['BLOCKED', 'DEACTIVATED'] };
      } else {
        filter.status = status.toUpperCase();
      }
    }

    if (sellerType && sellerType !== 'ALL') {
      filter.sellerType = sellerType.toUpperCase();
    }

    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim(), 'i');
      filter.$or = [
        { reference: searchRegex },
        { businessName: searchRegex },
        { ownerName: searchRegex },
        { email: searchRegex },
        { mobile: searchRegex },
        { gstin: searchRegex },
        { city: searchRegex },
        { state: searchRegex },
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;
    const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

    const [requests, total] = await Promise.all([
      RegistrationRequest.find(filter)
        .populate('approvedBy', 'name email')
        .populate('createdUserId', 'name email role status isActive')
        .populate('createdSellerId', 'businessName gstin status sellerType')
        .populate('assignedDistributorId', 'businessName tradeName contact')
        .sort(sort)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      RegistrationRequest.countDocuments(filter),
    ]);

    return ApiResponse.success(
      res,
      {
        requests,
        pagination: {
          total,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.ceil(total / limitNum) || 1,
        },
      },
      'Registration requests retrieved successfully.',
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Get count summary for badges and tab stats
 */
export async function getRegistrationCounts(req, res, next) {
  try {
    const [
      total,
      pending,
      activeDistributors,
      activeDealers,
      rejected,
      blocked,
    ] = await Promise.all([
      RegistrationRequest.countDocuments({}),
      RegistrationRequest.countDocuments({ status: 'PENDING' }),
      RegistrationRequest.countDocuments({ status: 'ACTIVE', sellerType: 'DISTRIBUTOR' }),
      RegistrationRequest.countDocuments({ status: 'ACTIVE', sellerType: 'DEALER' }),
      RegistrationRequest.countDocuments({ status: 'REJECTED' }),
      RegistrationRequest.countDocuments({ status: { $in: ['BLOCKED', 'DEACTIVATED'] } }),
    ]);

    return ApiResponse.success(
      res,
      {
        total,
        pending,
        activeDistributors,
        activeDealers,
        rejected,
        blocked,
      },
      'Registration counts retrieved successfully.',
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Get a single registration request by ID with full details and history
 */
export async function getRegistrationRequestById(req, res, next) {
  try {
    const request = await RegistrationRequest.findById(req.params.id)
      .populate('approvedBy', 'name email')
      .populate('createdUserId', 'name email phone role status isActive mustChangePassword isTemporaryPassword tempPasswordExpires lastLogin createdAt updatedAt')
      .populate('createdSellerId', 'businessName tradeName gstin stateCode stateName status address contact')
      .populate('assignedDistributorId', 'businessName tradeName contact address gstin')
      .populate('temporaryPasswordGeneratedBy', 'name email')
      .populate('history.changedBy', 'name email role')
      .lean();

    if (!request) {
      throw ApiError.notFound('Registration request was not found.');
    }

    // Security: never leak password hashes or plaintext credentials
    delete request.temporaryPassword;

    return ApiResponse.success(res, request, 'Registration request details loaded.');
  } catch (error) {
    return next(error);
  }
}

/**
 * Approve a registration request: creates Seller, User, seeds CoA, logs audit, sends email
 */
export async function approveRegistrationRequest(req, res, next) {
  try {
    const request = await RegistrationRequest.findById(req.params.id);
    if (!request) {
      throw ApiError.notFound('Registration request was not found.');
    }

    if (request.status === 'ACTIVE') {
      throw ApiError.badRequest('This registration request is already approved and active.');
    }

    // Resolve GSTIN, State code and State name
    let resolvedStateCode = '27';
    let resolvedStateName = 'Maharashtra';
    let resolvedPan = '';

    if (request.gstRegistered && request.gstin) {
      const gstinResult = validateGSTIN(request.gstin);
      if (gstinResult.isValid) {
        resolvedStateCode = gstinResult.stateCode;
        resolvedStateName = gstinResult.stateName;
        resolvedPan = gstinResult.pan;
      }
    } else {
      const resolved = resolveStateCodeAndName(request.state);
      resolvedStateCode = resolved.stateCode;
      resolvedStateName = resolved.stateName;
    }

    // Check if user already exists
    let user = await User.findOne({ email: request.email.toLowerCase() });
    let seller = null;

    if (user && user.sellerId) {
      seller = await Seller.findById(user.sellerId);
    }

    // Optional Dealer -> Distributor assignment
    let parentDistributorId = null;
    if (request.sellerType === 'DEALER' && req.body?.assignedDistributorId) {
      const dist = await Seller.findOne({
        _id: req.body.assignedDistributorId,
        sellerType: 'DISTRIBUTOR',
        status: 'ACTIVE',
      });
      if (!dist) {
        throw ApiError.badRequest('Selected assigned distributor does not exist or is not active.');
      }
      parentDistributorId = dist._id;
    }

    // Generate secure temporary credential & expiring one-time setup token
    const rawRandom = crypto.randomBytes(4).toString('hex').toUpperCase();
    const temporaryPassword = `Paint@${rawRandom}`;
    const setupToken = crypto.randomBytes(32).toString('hex');
    const hashedSetupToken = crypto.createHash('sha256').update(setupToken).digest('hex');

    // Create Seller if not already created
    if (!seller) {
      seller = await Seller.create({
        businessName: request.businessName,
        tradeName: request.businessName,
        sellerType: request.sellerType,
        gstin: request.gstin ? request.gstin.trim().toUpperCase() : undefined,
        pan: resolvedPan || undefined,
        stateCode: resolvedStateCode,
        stateName: resolvedStateName,
        parentDistributorId: parentDistributorId || undefined,
        address: {
          street: request.address,
          city: request.city,
          state: request.state,
          pincode: request.pincode,
        },
        contact: {
          email: request.email.toLowerCase(),
          phone: request.mobile,
        },
        invoiceSettings: {
          prefix: request.sellerType === 'DISTRIBUTOR' ? 'DIS' : 'DLR',
          financialYear: '26-27',
        },
        status: 'ACTIVE',
      });

      // Seed Default Chart of Accounts for new seller organization
      try {
        await seedDefaultChartOfAccounts(seller._id);
      } catch (coaError) {
        console.error('[ApproveRegistration] CoA seed error:', coaError.message);
      }
    } else {
      if (parentDistributorId) {
        seller.parentDistributorId = parentDistributorId;
      }
      seller.status = 'ACTIVE';
      await seller.save();
    }

    // Create or update User
    if (!user) {
      user = await User.create({
        name: request.ownerName,
        email: request.email.toLowerCase(),
        phone: request.mobile,
        passwordHash: temporaryPassword,
        role: request.sellerType,
        sellerId: seller._id,
        permissions: ALL_PERMISSIONS,
        isActive: true,
        status: 'ACTIVE',
        mustChangePassword: true,
        passwordResetToken: hashedSetupToken,
        passwordResetExpires: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
      });
    } else {
      user.sellerId = seller._id;
      user.role = request.sellerType;
      user.isActive = true;
      user.status = 'ACTIVE';
      user.mustChangePassword = true;
      user.passwordHash = temporaryPassword;
      user.passwordResetToken = hashedSetupToken;
      user.passwordResetExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await user.save();
    }

    // Update RegistrationRequest record
    request.status = 'ACTIVE';
    request.createdUserId = user._id;
    request.createdSellerId = seller._id;
    if (parentDistributorId) {
      request.assignedDistributorId = parentDistributorId;
    }
    request.passwordSetupStatus = 'PENDING';
    request.approvedAt = new Date();
    request.approvedBy = req.user?._id || null;
    request.history.push({
      status: 'ACTIVE',
      changedBy: req.user?._id || null,
      reason: req.body?.reason || 'Account registration approved by administrator.',
      changedAt: new Date(),
    });
    await request.save();

    // Log in Audit Trail
    await logAuditEvent({
      sellerId: req.sellerId || seller._id,
      userId: req.user?._id || null,
      userName: req.user?.name || 'Administrator',
      userRole: req.user?.role || 'ADMIN',
      action: 'APPROVE',
      module: 'USER_MANAGEMENT',
      entityType: 'RegistrationRequest',
      entityId: String(request._id),
      description: `Approved ${request.sellerType} registration for "${request.businessName}" (${request.reference}). Generated initial temporary credentials.`,
    });

    // Send Approval Email Notification
    const emailDelivery = await sendApprovalEmail({
      to: request.email,
      name: request.ownerName,
      businessName: request.businessName,
      sellerType: request.sellerType,
      temporaryPassword,
    });

    const isTestOrDev = process.env.NODE_ENV !== 'production';

    return ApiResponse.success(
      res,
      {
        requestId: request._id,
        reference: request.reference,
        status: request.status,
        sellerId: seller._id,
        userId: user._id,
        temporaryPassword: isTestOrDev ? temporaryPassword : undefined,
        setupToken: isTestOrDev ? setupToken : undefined,
        emailDelivery,
        businessName: seller.businessName,
        sellerType: seller.sellerType,
      },
      emailDelivery.delivered
        ? `Registration request ${request.reference} has been approved. Credentials dispatched to ${request.email}.`
        : `Registration request ${request.reference} approved. (Email delivery skipped: SMTP not configured in .env).`,
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Dispatch secure password setup link to user's registered email
 */
export async function sendPasswordSetupLink(req, res, next) {
  try {
    const request = await RegistrationRequest.findById(req.params.id);
    if (!request) {
      throw ApiError.notFound('Registration request not found.');
    }
    if (request.status !== 'ACTIVE') {
      throw ApiError.badRequest('Password setup link can only be sent for approved ACTIVE accounts.');
    }

    const user = await User.findOne({ email: request.email.toLowerCase() });
    if (!user) {
      throw ApiError.notFound('No user account found linked to this registration.');
    }

    const smtp = checkSmtpConfig();
    if (!smtp.isConfigured) {
      throw ApiError.badRequest(
        `Email delivery failed: SMTP is not configured in backend environment (Missing: ${smtp.missing.join(', ')}). Please configure SMTP settings in .env before dispatching emails.`,
      );
    }

    const setupToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = crypto.createHash('sha256').update(setupToken).digest('hex');

    user.passwordResetToken = hashedToken;
    user.passwordResetExpires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
    user.mustChangePassword = true;
    await user.save();

    request.passwordSetupStatus = 'PENDING';
    await request.save();

    const setupUrl = `http://localhost:5173/setup-password?token=${setupToken}&email=${encodeURIComponent(user.email)}`;
    await sendPasswordSetupEmail({
      to: user.email,
      name: user.name,
      businessName: request.businessName,
      sellerType: request.sellerType,
      setupUrl,
    });

    await logAuditEvent({
      sellerId: req.sellerId || request.createdSellerId || null,
      userId: req.user?._id || null,
      userName: req.user?.name || 'Administrator',
      userRole: req.user?.role || 'ADMIN',
      action: 'UPDATE',
      module: 'USER_MANAGEMENT',
      entityType: 'RegistrationRequest',
      entityId: String(request._id),
      description: `Sent password setup link to ${user.email} for ${request.sellerType} account.`,
    });

    return ApiResponse.success(
      res,
      {
        email: user.email,
        setupExpires: user.passwordResetExpires,
      },
      `A secure password setup link has been dispatched to ${user.email}.`,
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Admin triggers password reset for an approved user
 */
export async function resetUserPasswordByAdmin(req, res, next) {
  try {
    const request = await RegistrationRequest.findById(req.params.id);
    if (!request) {
      throw ApiError.notFound('Registration request not found.');
    }
    if (request.status !== 'ACTIVE') {
      throw ApiError.badRequest('Password can only be reset for approved ACTIVE accounts.');
    }

    const user = await User.findOne({ email: request.email.toLowerCase() }).select('+passwordHash');
    if (!user) {
      throw ApiError.notFound('No user account found linked to this registration.');
    }

    const newPassword = String(req.body?.newPassword || req.body?.temporaryPassword || '').trim();
    const tempPassword = newPassword || `Paint@${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    if (tempPassword.length < 6) {
      throw ApiError.badRequest('Password must be at least 6 characters long.');
    }

    user.passwordHash = tempPassword;
    user.mustChangePassword = true;
    user.passwordResetToken = null;
    user.passwordResetExpires = null;
    await user.save();

    request.passwordSetupStatus = 'PENDING';
    await request.save();

    await logAuditEvent({
      sellerId: req.sellerId || request.createdSellerId || null,
      userId: req.user?._id || null,
      userName: req.user?.name || 'Administrator',
      userRole: req.user?.role || 'ADMIN',
      action: 'UPDATE',
      module: 'USER_MANAGEMENT',
      entityType: 'RegistrationRequest',
      entityId: String(request._id),
      description: `Admin initiated password reset for ${request.sellerType} account (${user.email}).`,
    });

    return ApiResponse.success(
      res,
      {
        email: user.email,
        mustChangePassword: true,
      },
      `Password for ${user.email} has been reset. The user must choose their new password upon signing in.`,
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Company Admin generates a 24-hour temporary login password for an approved account.
 * Plaintext temporary password is returned to Admin ONLY ONCE in this response.
 * Never stored in MongoDB in plaintext; only secure bcrypt hash is stored.
 */
export async function generateTemporaryPassword(req, res, next) {
  try {
    const request = await RegistrationRequest.findById(req.params.id);
    if (!request) {
      throw ApiError.notFound('Registration request was not found.');
    }

    if (request.status !== 'ACTIVE') {
      throw ApiError.badRequest('Temporary password can only be generated for approved, ACTIVE accounts.');
    }

    let user = await User.findOne({ email: request.email.toLowerCase() }).select('+passwordHash');
    if (!user && request.createdUserId) {
      user = await User.findById(request.createdUserId).select('+passwordHash');
    }
    if (!user) {
      throw ApiError.notFound('No user account linked to this approved registration request.');
    }

    if (user.status === 'BLOCKED' || !user.isActive || user.status === 'DEACTIVATED') {
      throw ApiError.forbidden('Cannot generate temporary credentials for a blocked or deactivated account.');
    }

    // Cryptographically secure temporary password generation
    // Generates high-entropy clean password, e.g. Paint#7X9kP2
    const randomHex = crypto.randomBytes(3).toString('hex').toUpperCase();
    const symbolSet = ['#', '$', '@', '!'];
    const sym = symbolSet[crypto.randomInt(0, symbolSet.length)];
    const numPart = crypto.randomInt(10, 99);
    const temporaryPassword = `Paint${sym}${randomHex.slice(0, 3)}${numPart}${randomHex.slice(3)}`;

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    // Store only bcrypt hash in MongoDB - userSchema.pre('save') hashes passwordHash with bcrypt
    user.passwordHash = temporaryPassword;
    user.mustChangePassword = true;
    user.isTemporaryPassword = true;
    user.tempPasswordExpires = expiresAt;
    user.passwordResetToken = null;
    user.passwordResetExpires = null;
    await user.save();

    request.passwordSetupStatus = 'PENDING';
    request.temporaryPasswordExpiry = expiresAt;
    request.temporaryPasswordGeneratedAt = new Date();
    request.temporaryPasswordGeneratedBy = req.user?._id || null;
    request.history.push({
      status: 'ACTIVE',
      changedBy: req.user?._id || null,
      reason: 'Administrator generated 24-hour temporary login credentials.',
      changedAt: new Date(),
    });
    await request.save();

    // Audit log without password
    await logAuditEvent({
      sellerId: req.sellerId || request.createdSellerId || null,
      userId: req.user?._id || null,
      userName: req.user?.name || 'Administrator',
      userRole: req.user?.role || 'SUPER_ADMIN',
      action: 'UPDATE',
      module: 'USER_MANAGEMENT',
      entityType: 'RegistrationRequest',
      entityId: String(request._id),
      description: `Generated 24-hour temporary login password for ${request.sellerType} "${request.businessName}" (${request.email}). Expiring at ${expiresAt.toISOString()}.`,
    });

    // Return the plaintext temporary password to authorized Admin ONLY ONCE
    return ApiResponse.success(
      res,
      {
        temporaryPassword,
        expiresAt,
        email: user.email,
        mobile: request.mobile,
        ownerName: request.ownerName,
        businessName: request.businessName,
        sellerType: request.sellerType,
        passwordSetupStatus: 'PENDING',
      },
      'Temporary password generated successfully. It expires in 24 hours.'
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Company Admin generates a 24-hour temporary login password by User ID directly.
 */
export async function generateTemporaryPasswordForUser(req, res, next) {
  try {
    const user = await User.findById(req.params.userId).select('+passwordHash');
    if (!user) {
      throw ApiError.notFound('User account was not found.');
    }

    if (user.status === 'BLOCKED' || !user.isActive || user.status === 'DEACTIVATED') {
      throw ApiError.forbidden('Cannot generate temporary credentials for a blocked or deactivated account.');
    }

    const request = await RegistrationRequest.findOne({
      $or: [{ createdUserId: user._id }, { email: user.email }],
    });

    const randomHex = crypto.randomBytes(3).toString('hex').toUpperCase();
    const symbolSet = ['#', '$', '@', '!'];
    const sym = symbolSet[crypto.randomInt(0, symbolSet.length)];
    const numPart = crypto.randomInt(10, 99);
    const temporaryPassword = `Paint${sym}${randomHex.slice(0, 3)}${numPart}${randomHex.slice(3)}`;
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    user.passwordHash = temporaryPassword;
    user.mustChangePassword = true;
    user.isTemporaryPassword = true;
    user.tempPasswordExpires = expiresAt;
    user.passwordResetToken = null;
    user.passwordResetExpires = null;
    await user.save();

    if (request) {
      request.passwordSetupStatus = 'PENDING';
      request.temporaryPasswordExpiry = expiresAt;
      request.temporaryPasswordGeneratedAt = new Date();
      request.temporaryPasswordGeneratedBy = req.user?._id || null;
      await request.save();
    }

    await logAuditEvent({
      sellerId: req.sellerId || user.sellerId || null,
      userId: req.user?._id || null,
      userName: req.user?.name || 'Administrator',
      userRole: req.user?.role || 'SUPER_ADMIN',
      action: 'UPDATE',
      module: 'USER_MANAGEMENT',
      entityType: 'User',
      entityId: String(user._id),
      description: `Generated 24-hour temporary login password for User (${user.email}). Expiring at ${expiresAt.toISOString()}.`,
    });

    return ApiResponse.success(
      res,
      {
        temporaryPassword,
        expiresAt,
        email: user.email,
        mobile: user.phone || request?.mobile || '',
        ownerName: user.name,
        businessName: request?.businessName || '',
        sellerType: user.role,
        passwordSetupStatus: 'PENDING',
      },
      'Temporary password generated successfully. It expires in 24 hours.'
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Reject a registration request with required reason
 */
export async function rejectRegistrationRequest(req, res, next) {
  try {
    const reason = String(req.body?.reason || req.body?.rejectionReason || '').trim();
    if (!reason) {
      throw ApiError.badRequest('A rejection reason is required to reject a registration request.');
    }

    const request = await RegistrationRequest.findById(req.params.id);
    if (!request) {
      throw ApiError.notFound('Registration request was not found.');
    }

    if (request.status === 'REJECTED') {
      throw ApiError.badRequest('This registration request is already rejected.');
    }

    request.status = 'REJECTED';
    request.rejectionReason = reason;
    request.history.push({
      status: 'REJECTED',
      changedBy: req.user?._id || null,
      reason,
      changedAt: new Date(),
    });
    await request.save();

    // If an associated user already existed, deactivate
    if (request.createdUserId) {
      await User.findByIdAndUpdate(request.createdUserId, {
        isActive: false,
        status: 'DEACTIVATED',
      });
    }
    if (request.createdSellerId) {
      await Seller.findByIdAndUpdate(request.createdSellerId, {
        status: 'INACTIVE',
      });
    }

    // Record audit event
    await logAuditEvent({
      sellerId: req.sellerId || request.createdSellerId || null,
      userId: req.user?._id || null,
      userName: req.user?.name || 'Administrator',
      userRole: req.user?.role || 'ADMIN',
      action: 'REJECT',
      module: 'USER_MANAGEMENT',
      entityType: 'RegistrationRequest',
      entityId: String(request._id),
      description: `Rejected registration request ${request.reference} for "${request.businessName}". Reason: ${reason}`,
    });

    // Send Rejection Email Notification
    const emailDelivery = await sendRejectionEmail({
      to: request.email,
      name: request.ownerName,
      businessName: request.businessName,
      sellerType: request.sellerType,
      reason,
    });

    return ApiResponse.success(
      res,
      {
        requestId: request._id,
        reference: request.reference,
        status: request.status,
        rejectionReason: reason,
        emailDelivery,
      },
      emailDelivery.delivered
        ? `Registration request ${request.reference} has been rejected. Notification sent to ${request.email}.`
        : `Registration request ${request.reference} has been rejected. (Email delivery skipped: SMTP not configured in .env).`,
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Change status of an approved account: DEACTIVATE, REACTIVATE, BLOCK, UNBLOCK
 */
export async function updateAccountStatus(req, res, next) {
  try {
    const action = String(req.body?.action || '').toUpperCase();
    const reason = String(req.body?.reason || '').trim();

    const allowedActions = ['DEACTIVATE', 'REACTIVATE', 'BLOCK', 'UNBLOCK'];
    if (!allowedActions.includes(action)) {
      throw ApiError.badRequest(
        `Invalid action "${action}". Allowed actions: ${allowedActions.join(', ')}`,
      );
    }

    const request = await RegistrationRequest.findById(req.params.id);
    if (!request) {
      throw ApiError.notFound('Registration request was not found.');
    }

    let targetStatus = 'ACTIVE';
    let userActive = true;
    let userStatus = 'ACTIVE';
    let sellerStatus = 'ACTIVE';

    if (action === 'DEACTIVATE') {
      targetStatus = 'DEACTIVATED';
      userActive = false;
      userStatus = 'DEACTIVATED';
      sellerStatus = 'INACTIVE';
    } else if (action === 'BLOCK') {
      targetStatus = 'BLOCKED';
      userActive = false;
      userStatus = 'BLOCKED';
      sellerStatus = 'SUSPENDED';
    } else if (action === 'REACTIVATE' || action === 'UNBLOCK') {
      targetStatus = 'ACTIVE';
      userActive = true;
      userStatus = 'ACTIVE';
      sellerStatus = 'ACTIVE';
    }

    request.status = targetStatus;
    request.history.push({
      status: targetStatus,
      changedBy: req.user?._id || null,
      reason: reason || `Account ${action.toLowerCase()}d by administrator.`,
      changedAt: new Date(),
    });
    await request.save();

    // Update User
    if (request.createdUserId) {
      await User.findByIdAndUpdate(request.createdUserId, {
        isActive: userActive,
        status: userStatus,
      });
    }

    // Update Seller
    if (request.createdSellerId) {
      await Seller.findByIdAndUpdate(request.createdSellerId, {
        status: sellerStatus,
      });
    }

    // Log Audit Event
    await logAuditEvent({
      sellerId: req.sellerId || request.createdSellerId || null,
      userId: req.user?._id || null,
      userName: req.user?.name || 'Administrator',
      userRole: req.user?.role || 'ADMIN',
      action: 'UPDATE',
      module: 'USER_MANAGEMENT',
      entityType: 'RegistrationRequest',
      entityId: String(request._id),
      description: `Performed action "${action}" on account ${request.reference} ("${request.businessName}"). Reason: ${reason || 'N/A'}`,
    });

    return ApiResponse.success(
      res,
      {
        requestId: request._id,
        reference: request.reference,
        status: request.status,
        action,
      },
      `Account has been successfully ${action.toLowerCase()}d.`,
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Stream/download document securely for authorized administrators
 */
export async function getRegistrationDocument(req, res, next) {
  try {
    const request = await RegistrationRequest.findById(req.params.id).lean();
    if (!request) {
      throw ApiError.notFound('Registration request was not found.');
    }

    const documentType = String(req.params.documentType || '').toUpperCase();
    const document = request.documents.find(item => item.type === documentType);
    if (!document || !/^[0-9a-f-]+\.(pdf|jpg|jpeg|png)$/i.test(document.storageName)) {
      throw ApiError.notFound('Registration document was not found.');
    }

    const documentPath = path.resolve(STORAGE_DIRECTORY, document.storageName);
    if (!documentPath.startsWith(`${STORAGE_DIRECTORY}${path.sep}`)) {
      throw ApiError.notFound('Registration document was not found.');
    }

    const isDownload = req.query?.download === 'true' || req.query?.download === '1';
    const disposition = isDownload ? 'attachment' : 'inline';

    res.set({
      'Cache-Control': 'private, no-store',
      'Content-Type': document.mimeType,
      'Content-Disposition': `${disposition}; filename="${document.originalName}"`,
      'X-Content-Type-Options': 'nosniff',
    });

    return res.sendFile(documentPath, error => {
      if (error && !res.headersSent) {
        next(error);
      }
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Public endpoint to check registration request status using reference ID and verified contact
 */
export async function checkRegistrationStatus(req, res, next) {
  try {
    const reference = String(req.query?.reference || req.body?.reference || '').trim().toUpperCase();
    const contact = String(req.query?.contact || req.body?.contact || '').trim().toLowerCase();

    if (!reference || !contact) {
      throw ApiError.badRequest('Both registration reference ID and contact email/mobile are required.');
    }

    const contactDigits = contact.replace(/\D/g, '');
    const filter = {
      reference,
      $or: [{ email: contact }, { mobile: contact }],
    };

    if (contactDigits.length >= 10) {
      filter.$or.push({ mobile: contactDigits });
    }

    const request = await RegistrationRequest.findOne(filter)
      .select('reference status sellerType businessName ownerName submittedAt approvedAt rejectionReason')
      .lean();

    if (!request) {
      throw ApiError.notFound('No registration request found matching the provided reference ID and contact details.');
    }

    return ApiResponse.success(
      res,
      {
        reference: request.reference,
        status: request.status,
        sellerType: request.sellerType,
        businessName: request.businessName,
        ownerName: request.ownerName,
        submittedAt: request.submittedAt,
        approvedAt: request.status === 'ACTIVE' ? request.approvedAt : undefined,
        rejectionReason: request.status === 'REJECTED' ? request.rejectionReason : undefined,
      },
      'Registration status retrieved successfully.',
    );
  } catch (error) {
    return next(error);
  }
}

/**
 * Get active distributors for dealer assignment dropdown
 */
export async function getActiveDistributors(req, res, next) {
  try {
    const distributors = await Seller.find({
      sellerType: 'DISTRIBUTOR',
      status: 'ACTIVE',
    })
      .select('_id businessName tradeName contact address stateCode stateName gstin')
      .sort({ businessName: 1 })
      .lean();

    return ApiResponse.success(res, distributors, 'Active distributors retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

/**
 * Admin action to update an applicant's email address
 */
export async function updateApplicantEmail(req, res, next) {
  try {
    const { id } = req.params;
    const newEmail = String(req.body?.email || '').trim().toLowerCase();

    if (!newEmail || !/^\S+@\S+\.\S+$/.test(newEmail)) {
      throw ApiError.badRequest('A valid email address is required.');
    }

    const request = await RegistrationRequest.findById(id);
    if (!request) {
      throw ApiError.notFound('Registration request was not found.');
    }

    // Check if new email conflicts with another user or pending registration
    const existingUser = await User.findOne({ email: newEmail });
    if (existingUser && String(existingUser._id) !== String(request.createdUserId)) {
      throw ApiError.conflict('A user account with this email address already exists.');
    }

    const existingPending = await RegistrationRequest.findOne({
      _id: { $ne: id },
      email: newEmail,
      status: 'PENDING',
    });
    if (existingPending) {
      throw ApiError.conflict('Another pending registration request exists with this email.');
    }

    const oldEmail = request.email;
    request.email = newEmail;
    request.history.push({
      status: request.status,
      changedBy: req.user?._id || null,
      reason: `Applicant email updated from ${oldEmail} to ${newEmail} by Admin.`,
      changedAt: new Date(),
    });
    await request.save();

    if (request.createdUserId) {
      await User.findByIdAndUpdate(request.createdUserId, { email: newEmail });
    }
    if (request.createdSellerId) {
      await Seller.findByIdAndUpdate(request.createdSellerId, { 'contact.email': newEmail });
    }

    await logAuditEvent({
      sellerId: req.sellerId || request.createdSellerId,
      userId: req.user?._id || null,
      userName: req.user?.name || 'Administrator',
      userRole: req.user?.role || 'ADMIN',
      action: 'UPDATE',
      module: 'USER_MANAGEMENT',
      description: `Updated applicant email for ${request.reference} from ${oldEmail} to ${newEmail}`,
    });

    return ApiResponse.success(
      res,
      { reference: request.reference, email: newEmail },
      'Applicant email updated successfully.'
    );
  } catch (error) {
    return next(error);
  }
}
