import { GspAdapter } from './GspAdapter.js';
import { ApiError } from '../../utils/apiError.js';

/**
 * Disabled Sandbox.co.in (Quicko Infosoft Private Limited GSP) adapter stub.
 * Remains strictly disabled until explicit approval and sandbox credentials are configured.
 */
export class SandboxGspAdapter extends GspAdapter {
  constructor() {
    super('SANDBOX');
  }

  _disabledError() {
    return new ApiError(
      503,
      'Sandbox GSP adapter (Sandbox.co.in / Quicko Infosoft Pvt Ltd) is disabled. Only MockGspAdapter is enabled in Phase 2B.'
    );
  }

  async requestTaxpayerOtp() {
    throw this._disabledError();
  }
  async verifyTaxpayerOtp() {
    throw this._disabledError();
  }
  async saveReturn() {
    throw this._disabledError();
  }
  async submitAndFileReturn() {
    throw this._disabledError();
  }
  async getFilingStatus() {
    throw this._disabledError();
  }
  async generateChallan() {
    throw this._disabledError();
  }
  async initiateMockPayment() {
    throw this._disabledError();
  }
  async checkChallanPaymentStatus() {
    throw this._disabledError();
  }
  async healthCheck() {
    return {
      providerCode: 'SANDBOX',
      environment: 'SANDBOX',
      healthy: false,
      disabled: true,
      note: 'Disabled pending explicit Phase 2C/Sandbox approval.'
    };
  }
}
