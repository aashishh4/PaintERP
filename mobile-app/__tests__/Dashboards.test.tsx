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
    defaults: { baseURL: 'http://10.0.2.2:5000/api/v1', headers: { common: {} } },
  },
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

import DashboardScreen from '../src/screens/main/DashboardScreen';
import { resolveWorkspaceRole } from '../src/utils/roleUtils';
import { formatCompactINR, formatINR } from '../src/components/DashboardShared';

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

const sampleDistributorSummary = {
  sellerType: 'DISTRIBUTOR',
  timezone: 'Asia/Kolkata',
  metrics: {
    todaySales: 48500,
    monthlySales: 312000,
    totalSales: 1450000,
    totalPurchases: 890000,
    totalReceivables: 125000,
    totalPayables: 64000,
    availableStockUnits: 420,
    availableStockValue: 540000,
    totalProducts: 18,
    lowStockCount: 2,
    totalDealers: 14,
    totalCustomers: 6,
    totalSuppliers: 2,
  },
  lowStockItems: [
    {
      _id: 'b1',
      productName: 'Nature Silk Interior Emulsion',
      packSize: '20L',
      batchNumber: 'NT-2026-01',
      availableQuantity: 2,
      reorderLevel: 5,
      status: 'LOW_STOCK',
    },
  ],
  salesChart: [
    { date: '2026-11-12', day: 'Thu', amount: 0, count: 0 },
    { date: '2026-11-13', day: 'Fri', amount: 450, count: 1 },
    { date: '2026-11-14', day: 'Sat', amount: 18500, count: 2 },
    { date: '2026-11-15', day: 'Sun', amount: 0, count: 0 },
    { date: '2026-11-16', day: 'Mon', amount: 22000, count: 3 },
    { date: '2026-11-17', day: 'Tue', amount: 120000, count: 4 },
    { date: '2026-11-18', day: 'Wed', amount: 48500, count: 2 },
  ],
  recentTransactions: [
    {
      _id: 't1',
      voucherNumber: 'REC-001',
      partyName: 'Shree Sai Paint Shop',
      paymentType: 'RECEIPT',
      amount: 25000,
      paymentMode: 'UPI',
    },
  ],
  recentInvoices: [
    {
      _id: 'inv-101',
      invoiceNumber: 'DIS/26-27/0012',
      grandTotal: 48500,
      paymentStatus: 'PAID',
      buyerDetails: { name: 'Shree Sai Paint Shop' },
    },
  ],
};

const sampleDealerSummary = {
  sellerType: 'DEALER',
  timezone: 'Asia/Kolkata',
  metrics: {
    todaySales: 14250,
    monthlySales: 186000,
    totalSales: 540000,
    totalPurchases: 320000,
    monthlyPurchases: 72000,
    totalReceivables: 28000,
    totalPayables: 41000,
    availableStockUnits: 135,
    availableStockValue: 175000,
    totalProducts: 12,
    lowStockCount: 1,
    totalCustomers: 38,
    totalSuppliers: 1,
  },
  lowStockItems: [
    {
      _id: 'b2',
      productName: 'Weather Guard Exterior',
      packSize: '10L',
      batchNumber: 'WG-88',
      availableQuantity: 0,
      reorderLevel: 5,
      status: 'OUT_OF_STOCK',
    },
  ],
  salesChart: [
    { date: '2026-11-12', day: 'Thu', amount: 0, count: 0 },
    { date: '2026-11-13', day: 'Fri', amount: 850, count: 1 },
    { date: '2026-11-14', day: 'Sat', amount: 0, count: 0 },
    { date: '2026-11-15', day: 'Sun', amount: 5400, count: 2 },
    { date: '2026-11-16', day: 'Mon', amount: 0, count: 0 },
    { date: '2026-11-17', day: 'Tue', amount: 9100, count: 3 },
    { date: '2026-11-18', day: 'Wed', amount: 14250, count: 4 },
  ],
  recentTransactions: [],
  recentInvoices: [
    {
      _id: 'inv-201',
      invoiceNumber: 'DLR/26-27/0045',
      grandTotal: 14250,
      paymentStatus: 'PARTIAL',
      buyerDetails: { name: 'Ramesh Contractor' },
    },
  ],
};

describe('Part 2.3 Separate Distributor & Dealer Dashboards', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('1. Role detection derives workspace strictly from seller.sellerType and handles STAFF safely', () => {
    expect(
      resolveWorkspaceRole({
        user: { role: 'DISTRIBUTOR' },
        seller: { sellerType: 'DISTRIBUTOR' },
      }),
    ).toMatchObject({ workspaceType: 'DISTRIBUTOR', isDistributor: true, isDealer: false, isStaff: false, roleBadgeText: 'DISTRIBUTOR' });

    expect(
      resolveWorkspaceRole({
        user: { role: 'DEALER' },
        seller: { sellerType: 'DEALER' },
      }),
    ).toMatchObject({ workspaceType: 'DEALER', isDistributor: false, isDealer: true, isStaff: false, roleBadgeText: 'DEALER' });

    // STAFF under DEALER must NEVER be classified as DISTRIBUTOR
    expect(
      resolveWorkspaceRole({
        user: { role: 'STAFF', permissions: ['billing:create'] },
        seller: { sellerType: 'DEALER' },
      }),
    ).toMatchObject({ workspaceType: 'DEALER', isDistributor: false, isDealer: true, isStaff: true, roleBadgeText: 'DEALER STAFF', permissions: ['billing:create'] });

    // STAFF under DISTRIBUTOR inherits DISTRIBUTOR
    expect(
      resolveWorkspaceRole({
        user: { role: 'STAFF', permissions: ['inventory:view'] },
        seller: { sellerType: 'DISTRIBUTOR' },
      }),
    ).toMatchObject({ workspaceType: 'DISTRIBUTOR', isDistributor: true, isDealer: false, isStaff: true, roleBadgeText: 'DISTRIBUTOR STAFF', permissions: ['inventory:view'] });

    // Invalid/missing sellerType handled safely
    expect(resolveWorkspaceRole({ user: { role: 'STAFF' }, seller: {} }).isValid).toBe(false);
    expect(resolveWorkspaceRole({ user: { role: 'MANUFACTURER' }, seller: { sellerType: 'MANUFACTURER' } }).isValid).toBe(false);
  });

  test('2. Chart & Indian currency formatters avoid ₹0k for sub-₹1,000 amounts', () => {
    expect(formatINR(124500)).toBe('₹1,24,500');
    expect(formatCompactINR(0)).toBe('₹0');
    expect(formatCompactINR(450)).toBe('₹450');
    expect(formatCompactINR(850)).toBe('₹850');
    expect(formatCompactINR(1500)).toBe('₹1.5k');
    expect(formatCompactINR(18500)).toBe('₹19k');
    expect(formatCompactINR(120000)).toBe('₹1.2L');
  });

  test('3. DISTRIBUTOR renders Distributor Dashboard (never Dealer Dashboard) with all required metrics & navigation', async () => {
    mockProfile = {
      user: { name: 'Vikram Joshi', role: 'DISTRIBUTOR' },
      seller: { businessName: 'Joshi Paint Distributors', sellerType: 'DISTRIBUTOR' },
    };
    mockApiGet.mockResolvedValue({ data: { success: true, data: sampleDistributorSummary } });

    const navigate = jest.fn();
    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <DashboardScreen navigation={{ navigate, addListener: jest.fn(() => jest.fn()) }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(renderer.root.findByProps({ testID: 'distributor-dashboard' })).toBeTruthy();
    expect(renderer.root.findAllByProps({ testID: 'dealer-dashboard' })).toHaveLength(0);

    const text = extractText(renderer).join(' ');
    expect(text).toContain('DISTRIBUTOR OVERVIEW');
    expect(text).toContain('₹48,500');
    expect(text).toContain('₹14,50,000');
    expect(text).toContain('₹8,90,000');
    expect(text).toContain('420 units');
    expect(text).toContain('₹5,40,000');
    expect(text).toContain('Total Dealers');
    expect(text).toContain('14');
    expect(text).toContain('Nature Silk Interior Emulsion');
    expect(text).toContain('Recent Transactions');
    expect(text).toContain('Shree Sai Paint Shop');
    expect(text).toContain('DIS/26-27/0012');
    // Chart sub-1000 label check & zero-bar check
    expect(text).toContain('₹450');
    expect(text).not.toContain('₹0k');
    expect(renderer.root.findByProps({ testID: 'chart-bar-zero-0' })).toBeTruthy();
    expect(renderer.root.findByProps({ testID: 'chart-bar-fill-1' })).toBeTruthy();

    // Navigation: Low Stock Alert -> Inventory, Recent Invoice -> InvoiceDetail
    const lowStockItem = renderer.root.findByProps({ testID: 'low-stock-item-0' });
    await ReactTestRenderer.act(() => lowStockItem.props.onPress());
    expect(navigate).toHaveBeenCalledWith('Inventory');

    const invoiceItem = renderer.root.findByProps({ testID: 'recent-invoice-item-0' });
    await ReactTestRenderer.act(() => invoiceItem.props.onPress());
    expect(navigate).toHaveBeenCalledWith('InvoiceDetail', { invoiceId: 'inv-101' });
  });

  test('4. DEALER renders Dealer Dashboard (never Distributor Dashboard) with Monthly Sales & Total Customers', async () => {
    mockProfile = {
      user: { name: 'Sunil Verma', role: 'DEALER' },
      seller: { businessName: 'Verma Paint Shoppe', sellerType: 'DEALER' },
    };
    mockApiGet.mockResolvedValue({ data: { success: true, data: sampleDealerSummary } });

    const navigate = jest.fn();
    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <DashboardScreen navigation={{ navigate, addListener: jest.fn(() => jest.fn()) }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(renderer.root.findByProps({ testID: 'dealer-dashboard' })).toBeTruthy();
    expect(renderer.root.findAllByProps({ testID: 'distributor-dashboard' })).toHaveLength(0);

    const text = extractText(renderer).join(' ');
    expect(text).toContain('DEALER STORE OVERVIEW');
    expect(text).toContain('₹14,250');
    expect(text).toContain('₹1,86,000');
    expect(text).toContain('₹3,20,000');
    expect(text).toContain('135 units');
    expect(text).toContain('₹1,75,000');
    expect(text).toContain('Total Customers');
    expect(text).toContain('38');
    expect(text).toContain('Weather Guard Exterior');
    expect(text).toContain('0 left');
    expect(text).toContain('DLR/26-27/0045');
    expect(text).not.toContain('Total Dealers');
    expect(text).toContain('₹850');
  });

  test('5. DEALER STAFF inherits DEALER Dashboard (never Distributor Dashboard)', async () => {
    mockProfile = {
      user: { name: 'Karan Clerk', role: 'STAFF', permissions: ['billing:create'] },
      seller: { businessName: 'Verma Paint Shoppe', sellerType: 'DEALER' },
    };
    mockApiGet.mockResolvedValue({ data: { success: true, data: sampleDealerSummary } });

    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <DashboardScreen navigation={{ navigate: jest.fn(), addListener: jest.fn(() => jest.fn()) }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(renderer.root.findByProps({ testID: 'dealer-dashboard' })).toBeTruthy();
    expect(renderer.root.findAllByProps({ testID: 'distributor-dashboard' })).toHaveLength(0);
    expect(extractText(renderer).join(' ')).toContain('DEALER STAFF');
  });

  test('6. DISTRIBUTOR STAFF inherits DISTRIBUTOR Dashboard', async () => {
    mockProfile = {
      user: { name: 'Neha Ops', role: 'STAFF', permissions: ['inventory:view'] },
      seller: { businessName: 'Joshi Paint Distributors', sellerType: 'DISTRIBUTOR' },
    };
    mockApiGet.mockResolvedValue({ data: { success: true, data: sampleDistributorSummary } });

    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <DashboardScreen navigation={{ navigate: jest.fn(), addListener: jest.fn(() => jest.fn()) }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(renderer.root.findByProps({ testID: 'distributor-dashboard' })).toBeTruthy();
    expect(extractText(renderer).join(' ')).toContain('DISTRIBUTOR STAFF');
  });

  test('7. API failure displays DashboardErrorState with Retry and NEVER renders misleading ₹0 cards', async () => {
    mockProfile = {
      user: { name: 'Vikram Joshi', role: 'DISTRIBUTOR' },
      seller: { businessName: 'Joshi Paint Distributors', sellerType: 'DISTRIBUTOR' },
    };
    mockApiGet.mockRejectedValue(new Error('Network timeout'));

    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <DashboardScreen navigation={{ navigate: jest.fn(), addListener: jest.fn(() => jest.fn()) }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(renderer.root.findByProps({ testID: 'dashboard-error-state' })).toBeTruthy();
    expect(renderer.root.findAllByProps({ testID: 'distributor-dashboard' })).toHaveLength(0);
    const text = extractText(renderer).join(' ');
    expect(text).toContain('Dashboard Unavailable');
    expect(text).toContain('Network timeout');
    expect(text).not.toContain('₹0');
  });

  test('8. Missing or invalid seller role renders safe fallback state', async () => {
    mockProfile = {
      user: { name: 'Unknown User', role: 'STAFF' },
      seller: null,
    };

    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <DashboardScreen navigation={{ navigate: jest.fn(), addListener: jest.fn(() => jest.fn()) }} />,
      );
      await Promise.resolve();
    });

    expect(renderer.root.findByProps({ testID: 'dashboard-invalid-role' })).toBeTruthy();
    expect(extractText(renderer).join(' ')).toContain('Unsupported Account Role');
  });
});
