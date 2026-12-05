import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Alert } from 'react-native';

import { canAccessRoute, resolveWorkspaceRole } from '../src/utils/roleUtils';
import MoreMenuScreen from '../src/screens/main/MoreMenuScreen';
import SalesReturnsScreen from '../src/screens/returns/SalesReturnsScreen';
import CreateSalesReturnScreen from '../src/screens/returns/CreateSalesReturnScreen';
import SalesReturnDetailScreen from '../src/screens/returns/SalesReturnDetailScreen';
import PurchaseReturnsScreen from '../src/screens/returns/PurchaseReturnsScreen';
import CreatePurchaseReturnScreen from '../src/screens/returns/CreatePurchaseReturnScreen';
import PurchaseReturnDetailScreen from '../src/screens/returns/PurchaseReturnDetailScreen';
import { apiClient } from '../src/services/apiClient';
import { useAuth } from '../src/auth/AuthContext';

jest.mock('../src/auth/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../src/services/apiClient', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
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
  seller: { _id: 's-dist', sellerType: 'DISTRIBUTOR', businessName: 'Nature Dist Co' },
};

const DEALER_PROFILE = {
  user: { _id: 'u-deal', name: 'Suresh Dealer', role: 'DEALER', permissions: [] },
  seller: { _id: 's-deal', sellerType: 'DEALER', businessName: 'Suresh Paint Shop' },
};

const STAFF_NO_PERMS = {
  user: { _id: 'u-s1', name: 'Helper', role: 'STAFF', permissions: ['party:view'] },
  seller: DISTRIBUTOR_PROFILE.seller,
};

const STAFF_VIEW_ONLY = {
  user: { _id: 'u-s2', name: 'Viewer', role: 'STAFF', permissions: ['billing:view', 'purchase:view'] },
  seller: DEALER_PROFILE.seller,
};

function makeNav() {
  return {
    navigate: jest.fn(),
    replace: jest.fn(),
    goBack: jest.fn(),
    addListener: jest.fn(() => jest.fn()),
  };
}

describe('Part 2.7 — Sales Return & Purchase Return Modules (Mobile)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('Role & permission matrix enforces Distributor, Dealer, and Staff access', () => {
    const dist = resolveWorkspaceRole(DISTRIBUTOR_PROFILE);
    const dealer = resolveWorkspaceRole(DEALER_PROFILE);
    const staffNone = resolveWorkspaceRole(STAFF_NO_PERMS);
    const staffView = resolveWorkspaceRole(STAFF_VIEW_ONLY);

    expect(canAccessRoute(dist, 'SalesReturns')).toBe(true);
    expect(canAccessRoute(dist, 'CreateSalesReturn')).toBe(true);
    expect(canAccessRoute(dist, 'PurchaseReturns')).toBe(true);
    expect(canAccessRoute(dist, 'CreatePurchaseReturn')).toBe(true);

    expect(canAccessRoute(dealer, 'SalesReturns')).toBe(true);
    expect(canAccessRoute(dealer, 'PurchaseReturns')).toBe(true);

    expect(canAccessRoute(staffNone, 'SalesReturns')).toBe(false);
    expect(canAccessRoute(staffNone, 'PurchaseReturns')).toBe(false);

    expect(canAccessRoute(staffView, 'SalesReturns')).toBe(true);
    expect(canAccessRoute(staffView, 'CreateSalesReturn')).toBe(false);
    expect(canAccessRoute(staffView, 'PurchaseReturns')).toBe(true);
    expect(canAccessRoute(staffView, 'CreatePurchaseReturn')).toBe(false);
  });

  test('MoreMenuScreen displays Sales Returns & Purchase Returns for owners and hides for unauthorized Staff', async () => {
    const nav = makeNav();
    (useAuth as jest.Mock).mockReturnValue({ profile: DISTRIBUTOR_PROFILE, signOut: jest.fn() });

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<MoreMenuScreen navigation={nav} />);
    });

    const srBtn = tree!.root.findByProps({ testID: 'more-item-sales-returns' });
    const prBtn = tree!.root.findByProps({ testID: 'more-item-purchase-returns' });
    await act(async () => {
      srBtn.props.onPress();
      prBtn.props.onPress();
    });
    expect(nav.navigate).toHaveBeenCalledWith('SalesReturns');
    expect(nav.navigate).toHaveBeenCalledWith('PurchaseReturns');

    (useAuth as jest.Mock).mockReturnValue({ profile: STAFF_NO_PERMS, signOut: jest.fn() });
    await act(async () => {
      tree = ReactTestRenderer.create(<MoreMenuScreen navigation={nav} />);
    });
    expect(tree!.root.findAllByProps({ testID: 'more-item-sales-returns' }).length).toBe(0);
    expect(tree!.root.findAllByProps({ testID: 'more-item-purchase-returns' }).length).toBe(0);
  });

  test('SalesReturnsScreen & CreateSalesReturnScreen compute GST and submit partial sales return', async () => {
    const nav = makeNav();
    (useAuth as jest.Mock).mockReturnValue({ profile: DISTRIBUTOR_PROFILE });

    (apiClient.get as jest.Mock).mockImplementation((url: string) => {
      if (url === '/sales/returns') {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              summary: { totalReturnValue: 2360, totalTaxReversed: 360, postedCount: 1 },
              returns: [
                {
                  _id: 'sr-1',
                  returnNumber: 'SR/26-27/0001',
                  invoiceNumber: 'DIS-26-27-0010',
                  partyName: 'Color House',
                  returnType: 'PARTIAL',
                  status: 'POSTED',
                  grandTotal: 2360,
                  returnDate: '2026-11-18T06:30:00.000Z',
                  items: [{}],
                },
              ],
            },
          },
        });
      }
      if (url === '/parties') {
        return Promise.resolve({ data: { success: true, data: [] } });
      }
      if (url === '/sales/returns/eligible-invoices') {
        return Promise.resolve({
          data: {
            success: true,
            data: [
              {
                invoiceId: 'inv-1',
                invoiceNumber: 'DIS-26-27-0010',
                customerName: 'Color House',
                invoiceDate: '2026-11-18T06:30:00.000Z',
                grandTotal: 5900,
                totalSoldQty: 5,
                totalRemainingReturnableQty: 5,
              },
            ],
          },
        });
      }
      if (url === '/sales/returns/eligible-invoices/inv-1') {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              invoiceId: 'inv-1',
              invoiceNumber: 'DIS-26-27-0010',
              partyId: 'party-1',
              customerName: 'Color House',
              isInterState: false,
              items: [
                {
                  invoiceItemId: 'item-1',
                  productId: 'prod-1',
                  productName: 'Royal Emulsion',
                  packSize: '20L',
                  shadeCode: 'NT-104',
                  shadeName: 'Ivory Mist',
                  batchNumber: 'BAT-01',
                  soldQuantity: 5,
                  previouslyReturnedQuantity: 0,
                  remainingReturnableQuantity: 5,
                  unitPrice: 1000,
                  discountPercent: 0,
                  gstRate: 18,
                  cgstRate: 9,
                  sgstRate: 9,
                  igstRate: 0,
                },
              ],
            },
          },
        });
      }
      return Promise.resolve({ data: { success: true, data: [] } });
    });

    (apiClient.post as jest.Mock).mockResolvedValue({
      data: {
        success: true,
        data: {
          salesReturn: {
            _id: 'sr-new',
            returnNumber: 'SR/26-27/0002',
            grandTotal: 2360,
            voucherNumber: 'CRN/26-27/0002',
          },
        },
      },
    });

    // List screen
    let listTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      listTree = ReactTestRenderer.create(<SalesReturnsScreen navigation={nav} />);
    });
    expect(listTree!.root.findByProps({ testID: 'sales-returns-add-btn' })).toBeTruthy();
    const row = listTree!.root.findByProps({ testID: 'sales-return-row-sr-1' });
    await act(async () => row.props.onPress());
    expect(nav.navigate).toHaveBeenCalledWith('SalesReturnDetail', {
      returnId: 'sr-1',
      returnNumber: 'SR/26-27/0001',
    });

    // Create screen
    let createTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      createTree = ReactTestRenderer.create(<CreateSalesReturnScreen navigation={nav} />);
    });
    const invOption = createTree!.root.findByProps({ testID: 'sr-invoice-option-inv-1' });
    await act(async () => {
      await invOption.props.onPress();
    });
    const renderedText = JSON.stringify(createTree!.toJSON());
    expect(renderedText).toContain('Ivory Mist');
    expect(renderedText).toContain('NT-104');
    const qtyInput = createTree!.root.findByProps({ testID: 'sr-qty-input-item-1' });
    await act(async () => {
      qtyInput.props.onChangeText('2');
    });
    expect(createTree!.root.findByProps({ testID: 'sr-grand-total' }).props.children).toContain('2,360');

    const submitBtns = createTree!.root
      .findAllByProps({ testID: 'sr-submit-btn' })
      .filter((n) => typeof n.props.onPress === 'function');
    await act(async () => {
      await submitBtns[0].props.onPress();
    });
    expect(apiClient.post).toHaveBeenCalledWith(
      '/sales/returns',
      expect.objectContaining({
        invoiceId: 'inv-1',
        items: [expect.objectContaining({ invoiceItemId: 'item-1', returnedQuantity: 2 })],
      }),
    );
  });

  test('PurchaseReturnsScreen & CreatePurchaseReturnScreen enforce batch stock cap and submit Debit Note', async () => {
    const nav = makeNav();
    (useAuth as jest.Mock).mockReturnValue({ profile: DEALER_PROFILE });

    (apiClient.get as jest.Mock).mockImplementation((url: string) => {
      if (url === '/purchases/lifecycle/returns') {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              summary: { totalReturnValue: 3304, totalTaxReversed: 504, postedCount: 1 },
              returns: [
                {
                  _id: 'pr-1',
                  returnNumber: 'PR/26-27/0001',
                  purchaseNumber: 'PUR-001',
                  supplierName: 'Nature Dist',
                  returnType: 'PARTIAL',
                  status: 'POSTED',
                  totalAmount: 3304,
                  returnDate: '2026-11-18T06:30:00.000Z',
                  items: [{}],
                },
              ],
            },
          },
        });
      }
      if (url === '/purchases/lifecycle/returns/eligible-purchases') {
        return Promise.resolve({
          data: {
            success: true,
            data: [
              {
                purchaseId: 'pur-1',
                purchaseNumber: 'PUR-001',
                supplierName: 'Nature Dist',
                purchaseDate: '2026-11-18T06:30:00.000Z',
                grandTotal: 8260,
                totalPurchasedQty: 10,
                totalMaxReturnableQty: 4,
              },
            ],
          },
        });
      }
      if (url === '/purchases/lifecycle/returns/eligible-purchases/pur-1') {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              purchaseId: 'pur-1',
              purchaseNumber: 'PUR-001',
              supplierId: 'sup-1',
              supplierName: 'Nature Dist',
              isInterState: false,
              items: [
                {
                  purchaseItemId: 'pitem-1',
                  productId: 'prod-1',
                  productName: 'Exterior Primer',
                  packSize: '20L',
                  batchNumber: 'BAT-P1',
                  purchasedQuantity: 10,
                  previouslyReturnedQuantity: 0,
                  batchAvailableQuantity: 4,
                  maxReturnableQuantity: 4,
                  unitPrice: 700,
                  gstRate: 18,
                  isInterState: false,
                },
              ],
            },
          },
        });
      }
      return Promise.resolve({ data: { success: true, data: [] } });
    });

    (apiClient.post as jest.Mock).mockResolvedValue({
      data: {
        success: true,
        data: {
          purchaseReturn: {
            _id: 'pr-new',
            returnNumber: 'PR/26-27/0002',
            totalAmount: 3304,
            debitNoteVoucherNumber: 'DBN/26-27/0002',
          },
        },
      },
    });

    let listTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      listTree = ReactTestRenderer.create(<PurchaseReturnsScreen navigation={nav} />);
    });
    expect(listTree!.root.findByProps({ testID: 'purchase-returns-add-btn' })).toBeTruthy();

    let createTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      createTree = ReactTestRenderer.create(<CreatePurchaseReturnScreen navigation={nav} />);
    });
    const purOption = createTree!.root.findByProps({ testID: 'pr-purchase-option-pur-1' });
    await act(async () => {
      await purOption.props.onPress();
    });
    // Typing 99 must clamp to maxReturnableQuantity = 4
    const qtyInput = createTree!.root.findByProps({ testID: 'pr-qty-input-pitem-1' });
    await act(async () => {
      qtyInput.props.onChangeText('99');
    });
    expect(createTree!.root.findByProps({ testID: 'pr-qty-input-pitem-1' }).props.value).toBe('4');
    expect(createTree!.root.findByProps({ testID: 'pr-grand-total' }).props.children).toContain('3,304');

    const submitBtns = createTree!.root
      .findAllByProps({ testID: 'pr-submit-btn' })
      .filter((n) => typeof n.props.onPress === 'function');
    await act(async () => {
      await submitBtns[0].props.onPress();
    });
    expect(apiClient.post).toHaveBeenCalledWith(
      '/purchases/lifecycle/returns',
      expect.objectContaining({
        purchaseId: 'pur-1',
        items: [expect.objectContaining({ purchaseItemId: 'pitem-1', quantity: 4 })],
      }),
    );
  });

  test('SalesReturnDetailScreen & PurchaseReturnDetailScreen render vouchers and execute controlled reversal', async () => {
    const nav = makeNav();
    (useAuth as jest.Mock).mockReturnValue({ profile: DISTRIBUTOR_PROFILE });

    (apiClient.get as jest.Mock).mockImplementation((url: string) => {
      if (url.startsWith('/sales/returns/')) {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              salesReturn: {
                _id: 'sr-det',
                returnNumber: 'SR/26-27/0003',
                invoiceNumber: 'INV-1',
                partyName: 'Retailer A',
                returnType: 'PARTIAL',
                status: 'POSTED',
                subTotal: 1000,
                cgstAmount: 90,
                sgstAmount: 90,
                igstAmount: 0,
                grandTotal: 1180,
                inventoryRestocked: true,
                stockCondition: 'SELLABLE',
                voucherNumber: 'CRN/26-27/0003',
                items: [{ _id: 'i1', productName: 'Paint', packSize: '10L', returnedQuantity: 1, unitPrice: 1000, batchNumber: 'B1', totalAmount: 1180 }],
              },
              voucherEntries: [{ _id: 'e1', entryType: 'DR', amount: 1000, ledgerId: { name: 'Sales Account' } }],
              reversalEntries: [],
            },
          },
        });
      }
      return Promise.resolve({
        data: {
          success: true,
          data: {
            purchaseReturn: {
              _id: 'pr-det',
              returnNumber: 'PR/26-27/0003',
              purchaseNumber: 'PUR-1',
              supplierName: 'Supplier B',
              returnType: 'PARTIAL',
              status: 'POSTED',
              taxableAmount: 1000,
              cgstAmount: 90,
              sgstAmount: 90,
              igstAmount: 0,
              totalAmount: 1180,
              debitNoteVoucherNumber: 'DBN/26-27/0003',
              items: [{ _id: 'p1', productName: 'Primer', packSize: '10L', quantity: 1, unitPrice: 1000, batchNumber: 'BP1', totalAmount: 1180 }],
            },
            voucherEntries: [{ _id: 'pe1', entryType: 'DR', amount: 1180, ledgerId: { name: 'Supplier B' } }],
            reversalEntries: [],
          },
        },
      });
    });

    (apiClient.post as jest.Mock).mockResolvedValue({ data: { success: true, message: 'Reversed' } });

    // Sales Return Detail reversal
    let srDet: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      srDet = ReactTestRenderer.create(
        <SalesReturnDetailScreen navigation={nav} route={{ params: { returnId: 'sr-det' } }} />,
      );
    });
    expect(srDet!.root.findByProps({ testID: 'sr-voucher-section' })).toBeTruthy();
    await act(async () => srDet!.root.findByProps({ testID: 'sr-reverse-btn' }).props.onPress());
    await act(async () =>
      srDet!.root.findByProps({ testID: 'sr-reverse-reason-input' }).props.onChangeText('Wrong entry'),
    );
    const srConfirm = srDet!.root
      .findAllByProps({ testID: 'sr-reverse-confirm-btn' })
      .filter((n) => typeof n.props.onPress === 'function')[0];
    await act(async () => srConfirm.props.onPress());
    expect(apiClient.post).toHaveBeenCalledWith('/sales/returns/sr-det/reverse', { reason: 'Wrong entry' });

    // Purchase Return Detail reversal
    let prDet: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      prDet = ReactTestRenderer.create(
        <PurchaseReturnDetailScreen navigation={nav} route={{ params: { returnId: 'pr-det' } }} />,
      );
    });
    expect(prDet!.root.findByProps({ testID: 'pr-voucher-section' })).toBeTruthy();
    await act(async () => prDet!.root.findByProps({ testID: 'pr-reverse-btn' }).props.onPress());
    await act(async () =>
      prDet!.root.findByProps({ testID: 'pr-reverse-reason-input' }).props.onChangeText('Supplier settled'),
    );
    const prConfirm = prDet!.root
      .findAllByProps({ testID: 'pr-reverse-confirm-btn' })
      .filter((n) => typeof n.props.onPress === 'function')[0];
    await act(async () => prConfirm.props.onPress());
    expect(apiClient.post).toHaveBeenCalledWith('/purchases/lifecycle/returns/pr-det/reverse', {
      reason: 'Supplier settled',
    });
  });
});
