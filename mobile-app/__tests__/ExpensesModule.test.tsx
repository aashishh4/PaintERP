import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';

import {
  canAccessRoute,
  resolveWorkspaceRole,
} from '../src/utils/roleUtils';
import MoreMenuScreen from '../src/screens/main/MoreMenuScreen';
import ExpensesScreen from '../src/screens/expenses/ExpensesScreen';
import AddExpenseScreen from '../src/screens/expenses/AddExpenseScreen';
import ExpenseDetailScreen from '../src/screens/expenses/ExpenseDetailScreen';
import { apiClient } from '../src/services/apiClient';
import { useAuth } from '../src/auth/AuthContext';

jest.mock('../src/auth/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../src/services/apiClient', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
  },
}));

jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  types: { images: 'image/*', pdf: 'application/pdf' },
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
  isErrorWithCode: jest.fn(() => false),
}));

jest.mock('lucide-react-native', () => {
  const ReactModule = require('react');
  const { View } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '__esModule') return true;
        return (props: any) =>
          ReactModule.createElement(View, {
            ...props,
            testID: props.testID || `icon-${String(prop)}`,
          });
      },
    },
  );
});

const DISTRIBUTOR_PROFILE = {
  user: { _id: 'u-dist', name: 'Rajesh Distributor', role: 'DISTRIBUTOR', permissions: [] },
  seller: {
    _id: 's-dist',
    sellerType: 'DISTRIBUTOR',
    businessName: 'Nature Dist Co',
    gstin: '27AAAAN1111A1Z1',
  },
};

const DEALER_PROFILE = {
  user: { _id: 'u-deal', name: 'Suresh Dealer', role: 'DEALER', permissions: [] },
  seller: {
    _id: 's-deal',
    sellerType: 'DEALER',
    businessName: 'Suresh Paint Shop',
    gstin: '27AAAAD2222A1Z1',
  },
};

const STAFF_NO_EXPENSE_PROFILE = {
  user: { _id: 'u-stf1', name: 'Billing Clerk', role: 'STAFF', permissions: ['billing:view'] },
  seller: DISTRIBUTOR_PROFILE.seller,
};

const STAFF_VIEW_ONLY_PROFILE = {
  user: { _id: 'u-stf2', name: 'Audit Clerk', role: 'STAFF', permissions: ['expenses:view'] },
  seller: DEALER_PROFILE.seller,
};

function makeNavigation() {
  return {
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
    addListener: jest.fn(() => jest.fn()),
  };
}

describe('Part 2.6 — Expense Management Module (Mobile)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('Role & permission matrix enforces Distributor, Dealer, and Staff expense access', () => {
    const distRole = resolveWorkspaceRole(DISTRIBUTOR_PROFILE);
    const dealerRole = resolveWorkspaceRole(DEALER_PROFILE);
    const staffNoPerm = resolveWorkspaceRole(STAFF_NO_EXPENSE_PROFILE);
    const staffViewOnly = resolveWorkspaceRole(STAFF_VIEW_ONLY_PROFILE);

    expect(canAccessRoute(distRole, 'Expenses')).toBe(true);
    expect(canAccessRoute(distRole, 'AddExpense')).toBe(true);
    expect(canAccessRoute(distRole, 'ExpenseDetail')).toBe(true);

    expect(canAccessRoute(dealerRole, 'Expenses')).toBe(true);
    expect(canAccessRoute(dealerRole, 'AddExpense')).toBe(true);
    expect(canAccessRoute(dealerRole, 'ExpenseDetail')).toBe(true);

    expect(canAccessRoute(staffNoPerm, 'Expenses')).toBe(false);
    expect(canAccessRoute(staffNoPerm, 'AddExpense')).toBe(false);

    expect(canAccessRoute(staffViewOnly, 'Expenses')).toBe(true);
    expect(canAccessRoute(staffViewOnly, 'ExpenseDetail')).toBe(true);
    expect(canAccessRoute(staffViewOnly, 'AddExpense')).toBe(false);
  });

  test('MoreMenuScreen displays Expenses for Distributor & Dealer and hides it for unauthorized Staff', async () => {
    const nav = makeNavigation();

    // Distributor sees Expenses
    (useAuth as jest.Mock).mockReturnValue({
      profile: DISTRIBUTOR_PROFILE,
      signOut: jest.fn(),
    });
    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<MoreMenuScreen navigation={nav} />);
    });
    const distExpBtn = tree!.root.findByProps({ testID: 'more-item-expenses' });
    expect(distExpBtn).toBeTruthy();
    await act(async () => {
      distExpBtn.props.onPress();
    });
    expect(nav.navigate).toHaveBeenCalledWith('Expenses');

    // Restricted Staff does NOT see Expenses
    (useAuth as jest.Mock).mockReturnValue({
      profile: STAFF_NO_EXPENSE_PROFILE,
      signOut: jest.fn(),
    });
    await act(async () => {
      tree = ReactTestRenderer.create(<MoreMenuScreen navigation={nav} />);
    });
    const hiddenItems = tree!.root.findAllByProps({ testID: 'more-item-expenses' });
    expect(hiddenItems.length).toBe(0);
  });

  test('ExpensesScreen renders live KPIs, category filter, expense rows, and hides Add for view-only Staff', async () => {
    const nav = makeNavigation();
    (useAuth as jest.Mock).mockReturnValue({ profile: DISTRIBUTOR_PROFILE });

    (apiClient.get as jest.Mock).mockImplementation((url: string) => {
      if (url === '/expenses/categories') {
        return Promise.resolve({
          data: {
            success: true,
            data: [
              { code: 'OFFICE_RENT', label: 'Office Rent', groupName: 'Indirect Expenses' },
              { code: 'FUEL', label: 'Fuel', groupName: 'Indirect Expenses' },
            ],
          },
        });
      }
      return Promise.resolve({
        data: {
          success: true,
          data: {
            summary: {
              totalExpenses: 17500,
              todayExpenses: 2500,
              monthlyExpenses: 17500,
              totalPaid: 14500,
              totalOutstanding: 3000,
              count: 2,
            },
            expenses: [
              {
                _id: 'exp-1',
                expenseNumber: 'EXP/26-27/0001',
                expenseDate: '2026-11-18T06:30:00.000Z',
                categoryCode: 'OFFICE_RENT',
                categoryLabel: 'Office Rent',
                title: 'Godown Rent November',
                amount: 15000,
                paidAmount: 15000,
                outstandingAmount: 0,
                paymentMode: 'BANK',
                paymentStatus: 'PAID',
                status: 'POSTED',
                payeeName: 'Patel Properties',
              },
            ],
          },
        },
      });
    });

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<ExpensesScreen navigation={nav} />);
    });

    expect(tree!.root.findByProps({ testID: 'expenses-add-btn' })).toBeTruthy();
    const row = tree!.root.findByProps({ testID: 'expense-row-exp-1' });
    await act(async () => {
      row.props.onPress();
    });
    expect(nav.navigate).toHaveBeenCalledWith('ExpenseDetail', {
      expenseId: 'exp-1',
      expenseNumber: 'EXP/26-27/0001',
    });

    // View-only Staff does NOT see Add button
    (useAuth as jest.Mock).mockReturnValue({ profile: STAFF_VIEW_ONLY_PROFILE });
    await act(async () => {
      tree = ReactTestRenderer.create(<ExpensesScreen navigation={nav} />);
    });
    expect(tree!.root.findAllByProps({ testID: 'expenses-add-btn' }).length).toBe(0);
  });

  test('AddExpenseScreen validates required fields and posts partial payment expense', async () => {
    const nav = makeNavigation();
    (useAuth as jest.Mock).mockReturnValue({ profile: DEALER_PROFILE });

    (apiClient.get as jest.Mock).mockImplementation((url: string) => {
      if (url === '/expenses/categories') {
        return Promise.resolve({
          data: {
            success: true,
            data: [{ code: 'ELECTRICITY', label: 'Electricity', groupName: 'Indirect Expenses' }],
          },
        });
      }
      return Promise.resolve({ data: { success: true, data: [] } });
    });

    (apiClient.post as jest.Mock).mockResolvedValue({
      data: {
        success: true,
        data: {
          expense: {
            _id: 'exp-new',
            expenseNumber: 'EXP/26-27/0009',
            amount: 2400,
            voucherNumber: 'PAY/26-27/0012',
          },
          voucher: { voucherNumber: 'PAY/26-27/0012' },
        },
      },
    });

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<AddExpenseScreen navigation={nav} />);
    });

    // Attempt submit without category/title/amount -> shows inline error
    const submitBtns = tree!.root
      .findAllByProps({ testID: 'add-expense-submit-btn' })
      .filter((n) => typeof n.props.onPress === 'function');
    await act(async () => {
      await submitBtns[0].props.onPress();
    });
    expect(tree!.root.findByProps({ testID: 'add-expense-error' })).toBeTruthy();
    expect(apiClient.post).not.toHaveBeenCalled();

    // Fill category via SearchableSelectModal prop, title, amount=2400, paid=1000, UPI
    const catSelect = tree!.root.findAll((n) => n.props?.testID === 'add-expense-category' && typeof n.props?.onSelect === 'function')[0];
    await act(async () => {
      catSelect.props.onSelect('ELECTRICITY', { value: 'ELECTRICITY', label: 'Electricity' });
    });

    const titleInput = tree!.root.findByProps({ testID: 'add-expense-title' });
    const amountInput = tree!.root.findByProps({ testID: 'add-expense-amount' });
    const paidInput = tree!.root.findByProps({ testID: 'add-expense-paid-amount' });
    const upiBtn = tree!.root.findByProps({ testID: 'add-expense-mode-UPI' });

    await act(async () => {
      titleInput.props.onChangeText('Shop Electricity Bill');
      amountInput.props.onChangeText('2400');
      paidInput.props.onChangeText('1000');
      upiBtn.props.onPress();
    });

    const outstandingNode = tree!.root.findByProps({ testID: 'add-expense-outstanding' });
    expect(outstandingNode.props.children).toContain('1,400');

    await act(async () => {
      await submitBtns[0].props.onPress();
    });

    expect(apiClient.post).toHaveBeenCalledWith(
      '/expenses',
      expect.objectContaining({
        categoryCode: 'ELECTRICITY',
        title: 'Shop Electricity Bill',
        amount: 2400,
        paidAmount: 1000,
        paymentMode: 'UPI',
      }),
    );
  });

  test('ExpenseDetailScreen renders voucher DR/CR lines and triggers controlled reversal', async () => {
    const nav = makeNavigation();
    (useAuth as jest.Mock).mockReturnValue({ profile: DISTRIBUTOR_PROFILE });

    (apiClient.get as jest.Mock).mockResolvedValue({
      data: {
        success: true,
        data: {
          expense: {
            _id: 'exp-det-1',
            expenseNumber: 'EXP/26-27/0004',
            expenseDate: '2026-11-18T06:30:00.000Z',
            categoryCode: 'FUEL',
            categoryLabel: 'Fuel',
            accountGroupName: 'Indirect Expenses',
            title: 'Field Sales Petrol',
            amount: 1200,
            paidAmount: 1200,
            outstandingAmount: 0,
            paymentMode: 'CASH',
            paymentStatus: 'PAID',
            status: 'POSTED',
            voucherId: {
              voucherNumber: 'PAY/26-27/0004',
              voucherType: 'PAYMENT',
              totalDebit: 1200,
              totalCredit: 1200,
            },
            attachment: {
              originalName: 'petrol_slip.jpg',
              storedName: 'abc.jpg',
              mimeType: 'image/jpeg',
              size: 42000,
            },
          },
          voucherEntries: [
            { _id: 've-1', entryType: 'DR', amount: 1200, ledgerId: { name: 'Fuel & Conveyance' } },
            { _id: 've-2', entryType: 'CR', amount: 1200, ledgerId: { name: 'Cash' } },
          ],
          reversalEntries: [],
        },
      },
    });

    (apiClient.post as jest.Mock).mockResolvedValue({
      data: { success: true, message: 'Reversed cleanly' },
    });

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <ExpenseDetailScreen
          navigation={nav}
          route={{ params: { expenseId: 'exp-det-1', expenseNumber: 'EXP/26-27/0004' } }}
        />,
      );
    });

    expect(tree!.root.findByProps({ testID: 'expense-voucher-section' })).toBeTruthy();
    expect(tree!.root.findByProps({ testID: 'expense-attachment-section' })).toBeTruthy();

    // Open reversal modal & confirm reversal
    const reverseBtn = tree!.root.findByProps({ testID: 'expense-reverse-btn' });
    await act(async () => {
      reverseBtn.props.onPress();
    });

    const reasonInput = tree!.root.findByProps({ testID: 'expense-reverse-reason-input' });
    await act(async () => {
      reasonInput.props.onChangeText('Wrong amount posted');
    });

    const confirmBtns = tree!.root
      .findAllByProps({ testID: 'expense-reverse-confirm-btn' })
      .filter((n) => typeof n.props.onPress === 'function');
    await act(async () => {
      await confirmBtns[0].props.onPress();
    });

    expect(apiClient.post).toHaveBeenCalledWith('/expenses/exp-det-1/reverse', {
      reason: 'Wrong amount posted',
    });
  });
});
