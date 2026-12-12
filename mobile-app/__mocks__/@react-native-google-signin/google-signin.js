const statusCodes = {
  SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
  IN_PROGRESS: 'IN_PROGRESS',
  PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
};

const GoogleSignin = {
  configure: jest.fn(),
  hasPlayServices: jest.fn(async () => true),
  signIn: jest.fn(async () => ({
    type: 'success',
    data: { idToken: 'mock_google_idtok_mall.dealer@naturetreemall.test' },
  })),
  signOut: jest.fn(async () => null),
};

module.exports = {
  GoogleSignin,
  statusCodes,
};
