import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';

jest.mock('lucide-react-native', () => {
  const MockIcon = () => null;
  return new Proxy({}, { get: () => MockIcon });
});

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => null),
    removeItem: jest.fn(async () => null),
  },
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: any) => children,
}));

import LoginScreen from '../src/screens/auth/LoginScreen';
import { useAuth } from '../src/auth/AuthContext';
import { loginWithGoogleMall } from '../src/services/authService';
import { verifyBackendHealth } from '../src/services/apiClient';

jest.mock('../src/auth/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../src/services/authService', () => ({
  login: jest.fn(),
  loginWithGoogleMall: jest.fn(),
  isMobileSellerProfile: jest.fn(
    (p) =>
      ['DEALER', 'DISTRIBUTOR', 'STAFF'].includes(p?.user?.role) &&
      ['DEALER', 'DISTRIBUTOR'].includes(p?.seller?.sellerType),
  ),
}));

jest.mock('../src/services/apiClient', () => ({
  getActiveBaseUrl: jest.fn(() => 'http://10.0.2.2:5000/api/v1'),
  verifyBackendHealth: jest.fn(async () => ({ connected: true })),
}));

describe('Mobile Passwordless Google Mall SSO', () => {
  const mockAcceptSession = jest.fn();
  const mockNav = { navigate: jest.fn(), goBack: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({
      acceptSession: mockAcceptSession,
      startupError: '',
    });
    (verifyBackendHealth as jest.Mock).mockResolvedValue({ connected: true });
  });

  test('renders Continue with Google button and signs in Dealer', async () => {
    (GoogleSignin.signIn as jest.Mock).mockResolvedValueOnce({
      type: 'success',
      data: { idToken: 'mock_google_idtok_mall.dealer@naturetreemall.test' },
    });
    (loginWithGoogleMall as jest.Mock).mockResolvedValueOnce({
      user: { id: 'u1', role: 'DEALER', email: 'mall.dealer@naturetreemall.test' },
      seller: { id: 's1', sellerType: 'DEALER', businessName: 'Verma Colour World' },
      token: 'painterp-jwt-token',
    });

    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <LoginScreen route={{}} navigation={mockNav} />,
      );
    });

    const googleBtn = renderer.root.findByProps({ testID: 'login-google-button' });
    await ReactTestRenderer.act(async () => {
      await googleBtn.props.onPress();
    });

    expect(loginWithGoogleMall).toHaveBeenCalledWith(
      'mock_google_idtok_mall.dealer@naturetreemall.test',
    );
    expect(mockAcceptSession).toHaveBeenCalledTimes(1);
  });

  test('handles Google sign-in cancellation gracefully without error', async () => {
    (GoogleSignin.signIn as jest.Mock).mockRejectedValueOnce({
      code: statusCodes.SIGN_IN_CANCELLED,
    });

    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <LoginScreen route={{}} navigation={mockNav} />,
      );
    });

    const googleBtn = renderer.root.findByProps({ testID: 'login-google-button' });
    await ReactTestRenderer.act(async () => {
      await googleBtn.props.onPress();
    });

    expect(loginWithGoogleMall).not.toHaveBeenCalled();
    expect(mockAcceptSession).not.toHaveBeenCalled();
    expect(renderer.root.findAllByProps({ accessibilityRole: 'alert' })).toHaveLength(0);
  });

  test('displays server rejection message for unlinked Google account', async () => {
    (GoogleSignin.signIn as jest.Mock).mockResolvedValueOnce({
      type: 'success',
      data: { idToken: 'mock_google_idtok_unlinked@naturetreemall.test' },
    });
    (loginWithGoogleMall as jest.Mock).mockRejectedValueOnce({
      response: {
        data: {
          message: 'This Google account is not linked to an existing Nature Tree Mall Firebase account.',
        },
      },
    });

    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <LoginScreen route={{}} navigation={mockNav} />,
      );
    });

    const googleBtn = renderer.root.findByProps({ testID: 'login-google-button' });
    await ReactTestRenderer.act(async () => {
      await googleBtn.props.onPress();
    });

    const alert = renderer.root.findByProps({ accessibilityRole: 'alert' });
    expect(alert.props.children).toContain('not linked');
  });
});
