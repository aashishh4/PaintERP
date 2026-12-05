import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';

let mockProfile = null;

jest.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    profile: mockProfile,
    signOut: jest.fn(),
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

import LedgerScreen from '../src/screens/ledger/LedgerScreen';
import PartyLedgerDetailScreen from '../src/screens/ledger/PartyLedgerDetailScreen';
import MoreMenuScreen from '../src/screens/main/MoreMenuScreen';
import { withRoleGuard } from '../src/components/RoleGuard';
import {
  computeDateRangeForPreset,
  formatBalanceLabel,
  isValidIsoDate,
} from '../src/utils/dateFilters';

const GuardedLedger = withRoleGuard(LedgerScreen, 'Ledger', 'Party Ledger');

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

describe('Part 2.5 Complete Mobile Ledger Module', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('1. IST date filter helpers compute Today, This Month, Prev Month, and Financial Year accurately', () => {
    const refDate = new Date('2026-11-18T10:00:00.000Z'); // 2026-11-18 15:30 IST
    expect(computeDateRangeForPreset('TODAY', refDate)).toEqual({
      fromDate: '2026-11-18',
      toDate: '2026-11-18',
    });
    expect(computeDateRangeForPreset('THIS_MONTH', refDate)).toEqual({
      fromDate: '2026-11-01',
      toDate: '2026-11-18',
    });
    expect(computeDateRangeForPreset('PREVIOUS_MONTH', refDate)).toEqual({
      fromDate: '2026-10-01',
      toDate: '2026-10-31',
    });
    expect(computeDateRangeForPreset('FINANCIAL_YEAR', refDate)).toEqual({
      fromDate: '2026-04-01',
      toDate: '2027-03-31',
    });

    expect(isValidIsoDate('2026-11-18')).toBe(true);
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('18-11-2026')).toBe(false);

    expect(formatBalanceLabel(15000)).toBe('₹15,000 Dr');
    expect(formatBalanceLabel(-8500)).toBe('₹8,500 Cr');
    expect(formatBalanceLabel(0)).toBe('₹0');
  });

  test('2. DISTRIBUTOR LedgerScreen shows Dealers & Mfg/Suppliers filters, live figures, and navigates to PartyLedgerDetail', async () => {
    mockProfile = {
      user: { name: 'Vikram Joshi', role: 'DISTRIBUTOR' },
      seller: { businessName: 'Joshi Paint Distributors', sellerType: 'DISTRIBUTOR' },
    };
    mockApiGet.mockResolvedValue({
      data: {
        success: true,
        data: {
          summary: { partyCount: 2, totalReceivable: 45000, totalPayable: 12000, netBalance: 33000 },
          ledgers: [
            {
              partyId: 'p1',
              name: 'Shree Sai Paints',
              partyType: 'DEALER',
              phone: '9826011111',
              openingBalance: 10000,
              totalDebit: 50000,
              totalCredit: 15000,
              closingBalance: 45000,
              balanceType: 'RECEIVABLE',
            },
            {
              partyId: 'p2',
              name: 'Nature Tree Paints Mfg',
              partyType: 'SUPPLIER',
              openingBalance: 0,
              totalDebit: 38000,
              totalCredit: 50000,
              closingBalance: -12000,
              balanceType: 'PAYABLE',
            },
          ],
        },
      },
    });

    const navigate = jest.fn();
    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <LedgerScreen navigation={{ navigate, goBack: jest.fn(), addListener: jest.fn(() => jest.fn()) }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockApiGet).toHaveBeenCalledWith('/ledger', { params: {} });
    expect(renderer.root.findByProps({ testID: 'ledger-type-filter-DEALER' })).toBeTruthy();
    expect(renderer.root.findByProps({ testID: 'ledger-type-filter-SUPPLIER' })).toBeTruthy();

    const text = extractText(renderer).join(' ');
    expect(text).toContain('Shree Sai Paints');
    expect(text).toContain('RECEIVABLE');
    expect(text).toContain('PAYABLE');
    expect(text).toContain('₹45,000 Dr');
    expect(text).toContain('₹12,000 Cr');

    // Open party ledger detail
    const card = renderer.root.findByProps({ testID: 'ledger-party-card-p1' });
    await ReactTestRenderer.act(() => card.props.onPress());
    expect(navigate).toHaveBeenCalledWith('PartyLedgerDetail', expect.objectContaining({
      partyId: 'p1',
      partyName: 'Shree Sai Paints',
    }));
  });

  test('3. DEALER LedgerScreen omits Distributor-only Dealers filter pill', async () => {
    mockProfile = {
      user: { name: 'Sunil Verma', role: 'DEALER' },
      seller: { businessName: 'Verma Paint Shoppe', sellerType: 'DEALER' },
    };
    mockApiGet.mockResolvedValue({
      data: {
        success: true,
        data: { summary: { partyCount: 0, totalReceivable: 0, totalPayable: 0 }, ledgers: [] },
      },
    });

    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <LedgerScreen navigation={{ navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => jest.fn()) }} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(renderer.root.findAllByProps({ testID: 'ledger-type-filter-DEALER' })).toHaveLength(0);
    expect(renderer.root.findByProps({ testID: 'ledger-type-filter-CUSTOMER' })).toBeTruthy();
    expect(renderer.root.findByProps({ testID: 'ledger-type-filter-SUPPLIER' })).toBeTruthy();
  });

  test('4. PartyLedgerDetailScreen renders party info, opening/closing balance, debit/credit, and running balances', async () => {
    mockProfile = {
      user: { name: 'Sunil Verma', role: 'DEALER' },
      seller: { businessName: 'Verma Paint Shoppe', sellerType: 'DEALER' },
    };
    mockApiGet.mockResolvedValue({
      data: {
        success: true,
        data: {
          party: {
            id: 'p1',
            name: 'Ramesh Contractor',
            partyType: 'CONTRACTOR',
            phone: '9826055555',
            gstin: '23AAACT2727Q1Z4',
            stateName: 'Madhya Pradesh',
          },
          summary: {
            openingBalance: 5000,
            openingBalanceType: 'RECEIVABLE',
            totalDebit: 12000,
            totalCredit: 7000,
            closingBalance: 10000,
            closingBalanceType: 'RECEIVABLE',
            entryCount: 2,
          },
          entries: [
            {
              _id: 'e1',
              date: '2026-11-16T08:00:00.000Z',
              voucherNumber: 'DLR/26-27/0010',
              transactionType: 'INVOICE',
              particulars: 'Sales Invoice #DLR/26-27/0010',
              debit: 12000,
              credit: 0,
              runningBalance: 17000,
            },
            {
              _id: 'e2',
              date: '2026-11-18T08:00:00.000Z',
              voucherNumber: 'REC-0012',
              transactionType: 'PAYMENT',
              particulars: 'Received via UPI',
              debit: 0,
              credit: 7000,
              runningBalance: 10000,
            },
          ],
        },
      },
    });

    let renderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <PartyLedgerDetailScreen
          route={{ params: { partyId: 'p1', partyName: 'Ramesh Contractor' } }}
          navigation={{ navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => jest.fn()) }}
        />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockApiGet).toHaveBeenCalledWith('/ledger/p1', { params: {} });
    const text = extractText(renderer).join(' ');
    expect(text).toContain('Ramesh Contractor');
    expect(text).toContain('₹5,000 Dr');
    expect(text).toContain('₹12,000');
    expect(text).toContain('₹7,000');
    expect(text).toContain('₹17,000 Dr');
    expect(text).toContain('₹10,000 Dr');
    expect(text).toContain('DLR/26-27/0010');
    expect(text).toContain('REC-0012');
  });

  test('5. STAFF without accounting:view is blocked from Ledger in both MoreMenu and RoleGuard', async () => {
    mockProfile = {
      user: { name: 'Karan Clerk', role: 'STAFF', permissions: ['billing:view'] },
      seller: { businessName: 'Verma Paint Shoppe', sellerType: 'DEALER' },
    };

    let menuRenderer;
    await ReactTestRenderer.act(() => {
      menuRenderer = ReactTestRenderer.create(
        <MoreMenuScreen navigation={{ navigate: jest.fn() }} />,
      );
    });
    expect(menuRenderer.root.findAllByProps({ testID: 'more-item-ledger' })).toHaveLength(0);

    let guardedRenderer;
    await ReactTestRenderer.act(() => {
      guardedRenderer = ReactTestRenderer.create(
        <GuardedLedger navigation={{ goBack: jest.fn(), canGoBack: () => true }} />,
      );
    });
    expect(guardedRenderer.root.findByProps({ testID: 'access-denied-Ledger' })).toBeTruthy();
    expect(mockApiGet).not.toHaveBeenCalled();
  });
});
