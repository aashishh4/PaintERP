import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';

const mockReadToken = jest.fn();
const mockReadCachedProfile = jest.fn();
const mockSaveSession = jest.fn(() => Promise.resolve());
const mockClearSession = jest.fn(() => Promise.resolve());

jest.mock('../src/services/sessionStore', () => ({
  readToken: (...args) => mockReadToken(...args),
  readCachedProfile: (...args) => mockReadCachedProfile(...args),
  saveSession: (...args) => mockSaveSession(...args),
  clearSession: (...args) => mockClearSession(...args),
}));

const mockGetCurrentUser = jest.fn();
jest.mock('../src/services/authService', () => ({
  getCurrentUser: (...args) => mockGetCurrentUser(...args),
  isMobileSellerProfile: profile => {
    const allowedRoles = ['DISTRIBUTOR', 'DEALER', 'STAFF'];
    const allowedSellerTypes = ['DISTRIBUTOR', 'DEALER'];
    return (
      allowedRoles.includes(profile?.user?.role) &&
      allowedSellerTypes.includes(profile?.seller?.sellerType)
    );
  },
  forceChangePassword: jest.fn(),
}));

const mockApiGet = jest.fn();
jest.mock('../src/services/apiClient', () => ({
  apiClient: {
    get: (...args) => mockApiGet(...args),
    post: jest.fn(),
    defaults: { baseURL: 'http://10.0.2.2:5000/api/v1', headers: { common: {} } },
  },
  setUnauthorizedHandler: jest.fn(),
  getActiveBaseUrl: jest.fn(() => 'http://10.0.2.2:5000/api/v1'),
  verifyBackendHealth: jest.fn(() => Promise.resolve({ connected: true })),
}));

jest.mock('lucide-react-native', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '__esModule') return true;
        return props => ReactModule.createElement(View, { ...props, testID: props.testID || `icon-${String(prop)}` });
      },
    },
  );
});

import { AuthProvider, useAuth } from '../src/auth/AuthContext';
import ReportsScreen from '../src/screens/reports/ReportsScreen';

function extractText(renderer) {
  return renderer.root
    .findAllByType(Text)
    .map(n => {
      const c = n.props.children;
      if (Array.isArray(c)) {
        return c.filter(x => typeof x === 'string' || typeof x === 'number').join('');
      }
      return typeof c === 'string' || typeof c === 'number' ? String(c) : '';
    });
}

function AuthProbe({ onState }) {
  const state = useAuth();
  onState(state);
  return <Text testID="auth-status">{state.status}</Text>;
}

describe('Part 2.2 Critical Security & GST API Fixes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('FIX 1: On app restart, /auth/me returning mustChangePassword=true keeps user flagged for ForceChangePasswordScreen', async () => {
    mockReadToken.mockResolvedValue('valid-temp-jwt');
    mockReadCachedProfile.mockResolvedValue({
      user: { role: 'DISTRIBUTOR', status: 'ACTIVE', mustChangePassword: true },
      seller: { sellerType: 'DISTRIBUTOR' },
    });
    mockGetCurrentUser.mockResolvedValue({
      user: {
        id: 'u1',
        name: 'Temp Dist',
        role: 'DISTRIBUTOR',
        status: 'ACTIVE',
        mustChangePassword: true,
        isTemporaryPassword: true,
      },
      seller: { id: 's1', sellerType: 'DISTRIBUTOR', status: 'ACTIVE' },
    });

    let latestState = null;
    await ReactTestRenderer.act(async () => {
      ReactTestRenderer.create(
        <AuthProvider>
          <AuthProbe onState={s => { latestState = s; }} />
        </AuthProvider>,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(latestState.status).toBe('authenticated');
    expect(latestState.profile.user.mustChangePassword).toBe(true);
    expect(latestState.profile.user.isTemporaryPassword).toBe(true);
  });

  test('FIX 2a: On HTTP 403 (BLOCKED user) from /auth/me, AuthContext clears session and NEVER restores cached profile', async () => {
    mockReadToken.mockResolvedValue('blocked-jwt');
    mockReadCachedProfile.mockResolvedValue({
      user: { role: 'DISTRIBUTOR', status: 'ACTIVE', name: 'Blocked User' },
      seller: { sellerType: 'DISTRIBUTOR' },
    });

    const err403 = new Error('Your account has been blocked.');
    err403.status = 403;
    err403.response = { status: 403 };
    mockGetCurrentUser.mockRejectedValue(err403);

    let latestState = null;
    await ReactTestRenderer.act(async () => {
      ReactTestRenderer.create(
        <AuthProvider>
          <AuthProbe onState={s => { latestState = s; }} />
        </AuthProvider>,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockClearSession).toHaveBeenCalled();
    expect(latestState.status).toBe('unauthenticated');
    expect(latestState.profile).toBeNull();
    expect(latestState.startupError).toContain('blocked');
  });

  test('FIX 2b: On HTTP 401 from /auth/me, AuthContext clears session and redirects to unauthenticated', async () => {
    mockReadToken.mockResolvedValue('expired-jwt');
    mockReadCachedProfile.mockResolvedValue({
      user: { role: 'DEALER', status: 'ACTIVE' },
      seller: { sellerType: 'DEALER' },
    });

    const err401 = new Error('Token expired');
    err401.status = 401;
    err401.response = { status: 401 };
    mockGetCurrentUser.mockRejectedValue(err401);

    let latestState = null;
    await ReactTestRenderer.act(async () => {
      ReactTestRenderer.create(
        <AuthProvider>
          <AuthProbe onState={s => { latestState = s; }} />
        </AuthProvider>,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockClearSession).toHaveBeenCalled();
    expect(latestState.status).toBe('unauthenticated');
    expect(latestState.profile).toBeNull();
  });

  test('FIX 5a: ReportsScreen calls /reports/gst-summary (not /reports/gst) and renders live GST numbers', async () => {
    mockApiGet.mockImplementation(url => {
      if (url === '/reports/gst-summary') {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              totalTaxableValue: 120000,
              totalCGST: 10800,
              totalSGST: 10800,
              totalIGST: 0,
              totalTax: 21600,
              b2bCount: 5,
              b2cCount: 3,
            },
          },
        });
      }
      if (url === '/reports/dashboard') {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              metrics: {
                cashInHand: 25000,
                bankBalance: 85000,
                upiCollections: 15000,
                totalReceivables: 42000,
                totalPayables: 18000,
              },
              sales: { count: 8 },
              salesChart: [],
            },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected endpoint: ${url}`));
    });

    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ReportsScreen navigation={{ goBack: jest.fn() }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockApiGet).toHaveBeenCalledWith('/reports/gst-summary');
    expect(mockApiGet).not.toHaveBeenCalledWith('/reports/gst');
    expect(mockApiGet).toHaveBeenCalledWith('/reports/dashboard');

    const text = extractText(renderer).join(' ');
    expect(text).toContain('1,20,000');
    expect(text).toContain('21,600');
    expect(text).toContain('B2B Registered Invoices: 5');
  });

  test('FIX 5b: ReportsScreen displays visible error and Retry button on API failure (never silently shows ₹0)', async () => {
    mockApiGet.mockRejectedValue(new Error('Server temporarily unavailable'));

    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ReportsScreen navigation={{ goBack: jest.fn() }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    const errState = renderer.root.findByProps({ testID: 'reports-error-state' });
    expect(errState).toBeTruthy();

    const text = extractText(renderer).join(' ');
    expect(text).toContain('Unable to Load Reports');
    expect(text).toContain('Server temporarily unavailable');
    expect(text).not.toContain('GST Compliance & Tax Summary');
    expect(text).not.toContain('₹0');

    const retryBtn = renderer.root
      .findAllByProps({ testID: 'reports-retry-button' })
      .find(node => typeof node.props.onPress === 'function');
    expect(retryBtn).toBeTruthy();
  });
});
