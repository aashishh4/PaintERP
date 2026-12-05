import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';

let mockProfile = null;
const mockSignOut = jest.fn();

jest.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    profile: mockProfile,
    signOut: mockSignOut,
  }),
}));

const mockApiGet = jest.fn();
jest.mock('../src/services/apiClient', () => ({
  apiClient: {
    get: (...args) => mockApiGet(...args),
    post: jest.fn(),
    defaults: { baseURL: 'http://10.0.2.2:5000/api/v1', headers: { common: {} } },
  },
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

import MoreMenuScreen from '../src/screens/main/MoreMenuScreen';
import MyDealersScreen from '../src/screens/parties/MyDealersScreen';
import BillingScreen from '../src/screens/billing/BillingScreen';
import { withRoleGuard } from '../src/components/RoleGuard';
import {
  canAccessRoute,
  hasPermission,
  resolveWorkspaceRole,
} from '../src/utils/roleUtils';

const GuardedMyDealers = withRoleGuard(MyDealersScreen, 'MyDealers', 'My Dealers');
const GuardedPurchase = withRoleGuard(
  () => <Text>Purchase Form</Text>,
  'PurchaseEntry',
  'Purchase',
);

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

describe('Part 2.4 Role-Based Mobile Navigation, More Menu & Focus Refresh', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('1. Role & permission matrix enforces Distributor, Dealer, and STAFF boundaries', () => {
    const dist = resolveWorkspaceRole({
      user: { role: 'DISTRIBUTOR' },
      seller: { sellerType: 'DISTRIBUTOR' },
    });
    const dealer = resolveWorkspaceRole({
      user: { role: 'DEALER' },
      seller: { sellerType: 'DEALER' },
    });
    const distStaff = resolveWorkspaceRole({
      user: { role: 'STAFF', permissions: ['party:view', 'billing:view'] },
      seller: { sellerType: 'DISTRIBUTOR' },
    });
    const dealerStaffWildcard = resolveWorkspaceRole({
      user: { role: 'STAFF', permissions: ['*:*'] },
      seller: { sellerType: 'DEALER' },
    });

    expect(canAccessRoute(dist, 'MyDealers')).toBe(true);
    expect(canAccessRoute(dist, 'PurchaseEntry')).toBe(true);

    expect(canAccessRoute(dealer, 'MyDealers')).toBe(false);
    expect(canAccessRoute(dealer, 'CustomerList')).toBe(true);
    expect(canAccessRoute(dealer, 'PurchaseEntry')).toBe(true);

    expect(canAccessRoute(distStaff, 'MyDealers')).toBe(true);
    expect(canAccessRoute(distStaff, 'PurchaseEntry')).toBe(false);
    expect(canAccessRoute(distStaff, 'CreateInvoice')).toBe(false);
    expect(hasPermission(distStaff, 'billing:view')).toBe(true);
    expect(hasPermission(distStaff, 'billing:create')).toBe(false);

    // Dealer STAFF even with wildcard cannot access Distributor-only MyDealers
    expect(canAccessRoute(dealerStaffWildcard, 'MyDealers')).toBe(false);
    expect(canAccessRoute(dealerStaffWildcard, 'PurchaseEntry')).toBe(true);
  });

  test('2. DISTRIBUTOR More Menu shows My Dealers, Customers, Suppliers, Purchase, Payments, GST & Business Reports', async () => {
    mockProfile = {
      user: { name: 'Vikram Joshi', role: 'DISTRIBUTOR' },
      seller: { businessName: 'Joshi Paint Distributors', sellerType: 'DISTRIBUTOR', gstin: '23ABCDE1234F1Z5' },
    };

    const navigate = jest.fn();
    let renderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <MoreMenuScreen navigation={{ navigate }} />,
      );
    });

    const text = extractText(renderer).join(' ');
    expect(text).toContain('Distributor Modules');
    expect(text).toContain('My Dealers');
    expect(text).toContain('Customers');
    expect(text).toContain('Suppliers');
    expect(text).toContain('Purchase');
    expect(text).toContain('Payments');
    expect(text).toContain('Ledger');
    expect(text).toContain('Expenses');
    expect(text).toContain('Sales Returns');
    expect(text).toContain('Purchase Returns');
    expect(text).toContain('GST & Business Reports');
    expect(text).toContain('Profile & Business Details');

    // No fake placeholder entries for unimplemented modules
    expect(text).not.toContain('Quotations');

    const myDealersBtn = renderer.root.findByProps({ testID: 'more-item-my-dealers' });
    await ReactTestRenderer.act(() => myDealersBtn.props.onPress());
    expect(navigate).toHaveBeenCalledWith('MyDealers');

    const suppliersBtn = renderer.root.findByProps({ testID: 'more-item-suppliers' });
    await ReactTestRenderer.act(() => suppliersBtn.props.onPress());
    expect(navigate).toHaveBeenCalledWith('CustomerList', {
      initialFilter: 'SUPPLIER',
      title: 'Suppliers',
    });
  });

  test('3. DEALER More Menu hides My Dealers and labels Dealer modules accurately', async () => {
    mockProfile = {
      user: { name: 'Sunil Verma', role: 'DEALER' },
      seller: { businessName: 'Verma Paint Shoppe', sellerType: 'DEALER' },
    };

    const navigate = jest.fn();
    let renderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <MoreMenuScreen navigation={{ navigate }} />,
      );
    });

    const text = extractText(renderer).join(' ');
    expect(text).toContain('Dealer Modules');
    expect(text).not.toContain('My Dealers');
    expect(renderer.root.findAllByProps({ testID: 'more-item-my-dealers' })).toHaveLength(0);
    expect(text).toContain('Customers');
    expect(text).toContain('Suppliers');
    expect(text).toContain('Purchase');
    expect(text).toContain('Payments');
    expect(text).toContain('GST & Business Reports');
  });

  test('4. DEALER STAFF More Menu filters strictly by inherited sellerType and assigned permissions', async () => {
    mockProfile = {
      user: { name: 'Karan Clerk', role: 'STAFF', permissions: ['billing:view', 'inventory:view'] },
      seller: { businessName: 'Verma Paint Shoppe', sellerType: 'DEALER' },
    };

    let renderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <MoreMenuScreen navigation={{ navigate: jest.fn() }} />,
      );
    });

    const text = extractText(renderer).join(' ');
    expect(text).toContain('DEALER STAFF');
    expect(renderer.root.findAllByProps({ testID: 'more-item-my-dealers' })).toHaveLength(0);
    expect(renderer.root.findAllByProps({ testID: 'more-item-purchase' })).toHaveLength(0);
    expect(renderer.root.findAllByProps({ testID: 'more-item-payments' })).toHaveLength(0);
    expect(renderer.root.findAllByProps({ testID: 'more-item-gst-reports' })).toHaveLength(0);
    expect(renderer.root.findByProps({ testID: 'more-item-profile' })).toBeTruthy();
  });

  test('5. Direct navigation to restricted MyDealers screen by DEALER is blocked by RoleGuard', async () => {
    mockProfile = {
      user: { name: 'Sunil Verma', role: 'DEALER' },
      seller: { businessName: 'Verma Paint Shoppe', sellerType: 'DEALER' },
    };

    const goBack = jest.fn();
    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <GuardedMyDealers navigation={{ goBack, canGoBack: () => true }} />,
      );
      await Promise.resolve();
    });

    expect(renderer.root.findByProps({ testID: 'access-denied-MyDealers' })).toBeTruthy();
    expect(mockApiGet).not.toHaveBeenCalled();
  });

  test('6. DISTRIBUTOR opens MyDealers screen and loads assigned dealers from /distributor/dealers', async () => {
    mockProfile = {
      user: { name: 'Vikram Joshi', role: 'DISTRIBUTOR' },
      seller: { businessName: 'Joshi Paint Distributors', sellerType: 'DISTRIBUTOR' },
    };
    mockApiGet.mockResolvedValue({
      data: {
        success: true,
        data: [
          {
            _id: 'dlr1',
            businessName: 'Shree Sai Paints',
            tradeName: 'Sai Paints',
            gstin: '23AAACT2727Q1Z4',
            stateName: 'Madhya Pradesh',
            address: { city: 'Indore' },
            contact: { phone: '9826011111' },
            status: 'ACTIVE',
          },
        ],
      },
    });

    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <GuardedMyDealers navigation={{ goBack: jest.fn(), addListener: jest.fn(() => jest.fn()) }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockApiGet).toHaveBeenCalledWith('/distributor/dealers');
    expect(extractText(renderer).join(' ')).toContain('Shree Sai Paints');
    expect(extractText(renderer).join(' ')).toContain('Indore, Madhya Pradesh');
  });

  test('7. STAFF without purchase:manage is blocked from direct navigation to PurchaseEntry', async () => {
    mockProfile = {
      user: { name: 'Neha Staff', role: 'STAFF', permissions: ['billing:view'] },
      seller: { businessName: 'Joshi Paint Distributors', sellerType: 'DISTRIBUTOR' },
    };

    let renderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <GuardedPurchase navigation={{ goBack: jest.fn(), canGoBack: () => true }} />,
      );
    });

    expect(renderer.root.findByProps({ testID: 'access-denied-PurchaseEntry' })).toBeTruthy();
  });

  test('8. BillingScreen refreshes on focus return without duplicate initial fetch', async () => {
    mockProfile = {
      user: { name: 'Sunil Verma', role: 'DEALER' },
      seller: { businessName: 'Verma Paint Shoppe', sellerType: 'DEALER' },
    };
    mockApiGet.mockResolvedValue({ data: { success: true, data: [] } });

    let focusCallback = null;
    const addListener = jest.fn((event, cb) => {
      if (event === 'focus') focusCallback = cb;
      return jest.fn();
    });

    let dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(10000);

    await ReactTestRenderer.act(async () => {
      ReactTestRenderer.create(
        <BillingScreen navigation={{ navigate: jest.fn(), addListener }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockApiGet).toHaveBeenCalledTimes(1);

    // Immediate focus within 600ms is deduplicated
    dateNowSpy.mockReturnValue(10100);
    await ReactTestRenderer.act(async () => {
      focusCallback?.();
      await Promise.resolve();
    });
    expect(mockApiGet).toHaveBeenCalledTimes(1);

    // Returning later (after creating an invoice) refreshes automatically
    dateNowSpy.mockReturnValue(12000);
    await ReactTestRenderer.act(async () => {
      focusCallback?.();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockApiGet).toHaveBeenCalledTimes(2);

    dateNowSpy.mockRestore();
  });
});
