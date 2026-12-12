/**
 * Provider-independent GSP Adapter Interface.
 * All GSP implementations (Mock, Sandbox/Quicko, WhiteBooks, MasterGST, etc.)
 * must extend this class and implement these methods.
 */
export class GspAdapter {
  constructor(providerCode = 'BASE') {
    this.providerCode = providerCode;
  }

  async requestTaxpayerOtp() {
    throw new Error(`${this.providerCode}: requestTaxpayerOtp() is not implemented`);
  }

  async verifyTaxpayerOtp() {
    throw new Error(`${this.providerCode}: verifyTaxpayerOtp() is not implemented`);
  }

  async saveReturn() {
    throw new Error(`${this.providerCode}: saveReturn() is not implemented`);
  }

  async submitAndFileReturn() {
    throw new Error(`${this.providerCode}: submitAndFileReturn() is not implemented`);
  }

  async getFilingStatus() {
    throw new Error(`${this.providerCode}: getFilingStatus() is not implemented`);
  }

  async generateChallan() {
    throw new Error(`${this.providerCode}: generateChallan() is not implemented`);
  }

  async initiateMockPayment() {
    throw new Error(`${this.providerCode}: initiateMockPayment() is not implemented`);
  }

  async checkChallanPaymentStatus() {
    throw new Error(`${this.providerCode}: checkChallanPaymentStatus() is not implemented`);
  }

  async healthCheck() {
    throw new Error(`${this.providerCode}: healthCheck() is not implemented`);
  }
}
