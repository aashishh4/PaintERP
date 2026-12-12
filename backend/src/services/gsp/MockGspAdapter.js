import crypto from 'node:crypto';
import { GspAdapter } from './GspAdapter.js';
import { ApiError } from '../../utils/apiError.js';

const ACCEPTED_MOCK_OTPS = new Set(['575757', '123456']);

/**
 * Deterministic offline Mock GSP Adapter.
 * Never connects to GSTN or external payment/banking networks.
 * Never stores OTPs or GST portal passwords.
 */
export class MockGspAdapter extends GspAdapter {
  constructor() {
    super('MOCK');
    this._otpSessions = new Map();
    this._testOutcomes = new Map();
    this._challanStatuses = new Map();
  }

  /**
   * Test-only helper to simulate FAILED or TIMEOUT_UNCERTAIN GSP responses.
   */
  setMockOutcomeForTest(key, outcome) {
    if (!outcome) {
      this._testOutcomes.delete(key);
    } else {
      this._testOutcomes.set(key, outcome);
    }
  }

  clearTestOverrides() {
    this._testOutcomes.clear();
    this._otpSessions.clear();
    this._challanStatuses.clear();
  }

  async requestTaxpayerOtp({ gstin, username = '' }) {
    const sessionRef = `MOCK-OTP-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    this._otpSessions.set(sessionRef, {
      gstin,
      username,
      createdAt: Date.now(),
      expiresAt: Date.now() + 5 * 60 * 1000
    });
    return {
      providerCode: this.providerCode,
      mode: 'MOCK',
      sessionRef,
      maskedContact: '******7890 (MOCK)',
      expiresInSeconds: 300
    };
  }

  async verifyTaxpayerOtp({ gstin, sessionRef, otp }) {
    const session = this._otpSessions.get(sessionRef);
    if (!session || session.gstin !== gstin || Date.now() > session.expiresAt) {
      throw ApiError.badRequest('Mock OTP session is invalid or expired. Please request a new OTP.');
    }
    const cleanOtp = String(otp || '').trim();
    if (!ACCEPTED_MOCK_OTPS.has(cleanOtp)) {
      throw ApiError.badRequest('Invalid mock OTP/EVC. Use mock test OTP 575757.');
    }
    // Consume session immediately so OTP cannot be replayed
    this._otpSessions.delete(sessionRef);

    const authorizationToken = `MOCK-AUTH-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    return {
      providerCode: this.providerCode,
      mode: 'MOCK',
      authorized: true,
      authorizationToken
    };
  }

  async saveReturn({ gstin, returnType, returnPeriod }) {
    return {
      providerCode: this.providerCode,
      mode: 'MOCK',
      saved: true,
      referenceId: `MOCK-SAVE-${returnType}-${returnPeriod}-${gstin.slice(0, 4)}`
    };
  }

  async submitAndFileReturn({ gstin, returnType, returnPeriod, idempotencyKey }) {
    const testKey = `${gstin}:${returnType}:${returnPeriod}`;
    const override = this._testOutcomes.get(testKey);

    const gspReferenceId = `MOCK-REF-${crypto
      .createHash('sha256')
      .update(`${testKey}:${idempotencyKey}`)
      .digest('hex')
      .slice(0, 12)
      .toUpperCase()}`;

    if (override === 'FAIL') {
      return {
        providerCode: this.providerCode,
        mode: 'MOCK',
        status: 'FAILED',
        gspReferenceId,
        arn: '',
        errorCode: 'MOCK_GSP_REJECTED',
        errorMessage: 'Simulated mock GSP submission rejection for retry testing.'
      };
    }

    if (override === 'TIMEOUT') {
      return {
        providerCode: this.providerCode,
        mode: 'MOCK',
        status: 'TIMEOUT_UNCERTAIN',
        gspReferenceId,
        arn: '',
        errorCode: 'MOCK_GSP_TIMEOUT',
        errorMessage: 'Simulated mock GSP timeout. Reconcile status before retrying.'
      };
    }

    const arn = `MOCKARN${gstin.slice(0, 2)}${returnPeriod}${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;

    return {
      providerCode: this.providerCode,
      mode: 'MOCK',
      status: 'FILED',
      gspReferenceId,
      arn,
      filedAt: new Date().toISOString()
    };
  }

  async getFilingStatus({ gstin, returnType, returnPeriod, gspReferenceId, arn }) {
    const testKey = `${gstin}:${returnType}:${returnPeriod}:reconcile`;
    const override = this._testOutcomes.get(testKey);

    if (override === 'FAILED') {
      return {
        providerCode: this.providerCode,
        mode: 'MOCK',
        status: 'FAILED',
        gspReferenceId,
        arn: '',
        errorCode: 'MOCK_RECONCILE_FAILED',
        errorMessage: 'Mock reconciliation confirmed submission did not complete.'
      };
    }

    const resolvedArn =
      arn ||
      `MOCKARN${gstin.slice(0, 2)}${returnPeriod}${crypto
        .randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;

    return {
      providerCode: this.providerCode,
      mode: 'MOCK',
      status: 'FILED',
      gspReferenceId,
      arn: resolvedArn,
      filedAt: new Date().toISOString()
    };
  }

  async generateChallan({ gstin, returnPeriod, totalAmount, paymentMode, idempotencyKey }) {
    const hash = crypto
      .createHash('sha256')
      .update(`${gstin}:${returnPeriod}:${idempotencyKey}`)
      .digest('hex')
      .slice(0, 10)
      .toUpperCase();
    const cpin = `MOCK${hash}`;
    const expiresAt = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);

    this._challanStatuses.set(cpin, {
      gstin,
      totalAmount,
      paymentMode,
      status: 'GENERATED',
      cin: '',
      brn: ''
    });

    return {
      providerCode: this.providerCode,
      mode: 'MOCK',
      cpin,
      status: 'GENERATED',
      generatedAt: new Date(),
      expiresAt
    };
  }

  async initiateMockPayment({ gstin, cpin, paymentMode, amount }) {
    const brn = `MOCKBRN${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const cin = `MOCKCIN${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    this._challanStatuses.set(cpin, {
      gstin,
      totalAmount: amount,
      paymentMode,
      status: 'PAID',
      brn,
      cin,
      paidAt: new Date()
    });

    return {
      providerCode: this.providerCode,
      mode: 'MOCK',
      status: 'PENDING',
      cpin,
      brn
    };
  }

  async checkChallanPaymentStatus({ gstin, cpin }) {
    const record = this._challanStatuses.get(cpin);
    if (!record || record.gstin !== gstin) {
      return {
        providerCode: this.providerCode,
        mode: 'MOCK',
        cpin,
        status: 'PAYMENT_PENDING',
        cin: '',
        brn: ''
      };
    }

    if (record.status === 'PAID') {
      return {
        providerCode: this.providerCode,
        mode: 'MOCK',
        cpin,
        status: 'PAID',
        cin: record.cin,
        brn: record.brn,
        paidAt: record.paidAt
      };
    }

    return {
      providerCode: this.providerCode,
      mode: 'MOCK',
      cpin,
      status: record.status,
      cin: '',
      brn: ''
    };
  }

  async healthCheck() {
    return {
      providerCode: this.providerCode,
      environment: 'MOCK',
      healthy: true,
      note: 'Offline deterministic MockGspAdapter (no GSTN/payment network calls).'
    };
  }
}
