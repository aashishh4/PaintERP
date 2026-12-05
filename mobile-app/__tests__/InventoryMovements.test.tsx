import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Alert, Text } from 'react-native';

import { canAccessRoute, resolveWorkspaceRole } from '../src/utils/roleUtils';
import InventoryScreen from '../src/screens/inventory/InventoryScreen';
import StockMovementHistoryScreen from '../src/screens/inventory/StockMovementHistoryScreen';
import { apiClient, verifyBackendHealth } from '../src/services/apiClient';
import { useAuth } from '../src/auth/AuthContext';

jest.mock('../src/auth/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../src/services/apiClient', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    defaults: { baseURL: 'http://127.0.0.1:5000/api/v1' },
  },
  verifyBackendHealth: jest.fn(),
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

const STAFF_INV_VIEW_ONLY = {
  user: { _id: 'u-s1', name: 'Viewer Staff', role: 'STAFF', permissions: ['inventory:view'] },
  seller: DISTRIBUTOR_PROFILE.seller,
};

const STAFF_NO_INV = {
  user: { _id: 'u-s2', name: 'Cashier', role: 'STAFF', permissions: ['billing:view'] },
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

function getAllText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAllByType(Text)
    .map((n) => {
      const c = n.props.children;
      return Array.isArray(c) ? c.join('') : String(c ?? '');
    })
    .join(' ');
}

const SAMPLE_BATCHES = [
  {
    _id: 'b-1',
    productId: { _id: 'p-1', name: 'Nature Shield Exterior Emulsion' },
    batchNumber: 'NT-2026-01',
    packSize: '10L',
    shadeCode: 'NT-104',
    shadeName: 'Ivory Mist',
    availableQuantity: 12,
    damagedQuantity: 2,
    unitCost: 1200,
    stockValuation: 14400,
    location: 'Main Godown',
  },
];

const SAMPLE_MOVEMENTS = [
  {
    _id: 'm-1',
    productId: { _id: 'p-1', name: 'Nature Shield Exterior Emulsion' },
    batchId: { _id: 'b-1', batchNumber: 'NT-2026-01', packSize: '10L' },
    batchNumber: 'NT-2026-01',
    packSize: '10L',
    shadeCode: 'NT-104',
    shadeName: 'Ivory Mist',
    movementType: 'SALE_OUT',
    quantity: 3,
    availableQuantityBefore: 15,
    availableQuantityAfter: 12,
    damagedQuantityBefore: 0,
    damagedQuantityAfter: 0,
    unitCost: 1200,
    referenceType: 'INVOICE',
    referenceNumber: 'INV/26-27/0010',
    remarks: 'Sales invoice dispatch',
    createdBy: { name: 'Rajesh Distributor' },
    createdAt: '2026-11-18T10:00:00.000Z',
  },
  {
    _id: 'm-2',
    productId: { _id: 'p-1', name: 'Nature Shield Exterior Emulsion' },
    batchId: { _id: 'b-1', batchNumber: 'NT-2026-01', packSize: '10L' },
    batchNumber: 'NT-2026-01',
    packSize: '10L',
    movementType: 'DAMAGE_IN',
    quantity: 2,
    availableQuantityBefore: 12,
    availableQuantityAfter: 12,
    damagedQuantityBefore: 0,
    damagedQuantityAfter: 2,
    unitCost: 1200,
    referenceType: 'SALES_RETURN',
    referenceNumber: 'SR/26-27/0003',
    remarks: 'Damaged tin returned',
    createdAt: '2026-11-18T11:00:00.000Z',
  },
];

describe('Part 2.9.3 — Mobile Inventory Valuation & Stock Movement History', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    (verifyBackendHealth as jest.Mock).mockResolvedValue({ connected: true });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('StockMovementHistory route enforces inventory:view RBAC', () => {
    expect(canAccessRoute(resolveWorkspaceRole(DISTRIBUTOR_PROFILE), 'StockMovementHistory')).toBe(true);
    expect(canAccessRoute(resolveWorkspaceRole(DEALER_PROFILE), 'StockMovementHistory')).toBe(true);
    expect(canAccessRoute(resolveWorkspaceRole(STAFF_INV_VIEW_ONLY), 'StockMovementHistory')).toBe(true);
    expect(canAccessRoute(resolveWorkspaceRole(STAFF_NO_INV), 'StockMovementHistory')).toBe(false);
  });

  test('InventoryScreen renders valuation, damaged qty, shade, and navigates to movement history', async () => {
    (useAuth as jest.Mock).mockReturnValue({ profile: DISTRIBUTOR_PROFILE });
    (apiClient.get as jest.Mock).mockResolvedValue({
      data: { success: true, data: SAMPLE_BATCHES },
    });

    const nav = makeNav();
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<InventoryScreen navigation={nav} />);
    });

    const renderedText = getAllText(tree);
    expect(renderedText).toContain('Nature Shield Exterior Emulsion');
    expect(renderedText).toContain('NT-2026-01');
    expect(renderedText).toContain('10L');
    expect(renderedText).toContain('Ivory Mist');
    expect(renderedText).toContain('12 sellable');
    expect(renderedText).toContain('2 damaged');
    expect(renderedText).toContain('14,400');

    // Distributor owner sees Adjust Stock button
    const adjustBtn = tree.root.findByProps({ testID: 'batch-adjust-btn-b-1' });
    expect(adjustBtn).toBeTruthy();

    // Tapping per-batch History navigates with batch params
    const batchHistBtn = tree.root.findByProps({ testID: 'batch-history-btn-b-1' });
    await act(async () => {
      batchHistBtn.props.onPress();
    });
    expect(nav.navigate).toHaveBeenCalledWith('StockMovementHistory', {
      batchId: 'b-1',
      batchNumber: 'NT-2026-01',
      productName: 'Nature Shield Exterior Emulsion',
    });

    // Tapping top Movements button opens full history
    const topHistBtn = tree.root.findByProps({ testID: 'inventory-history-btn' });
    await act(async () => {
      topHistBtn.props.onPress();
    });
    expect(nav.navigate).toHaveBeenCalledWith('StockMovementHistory');

    await act(async () => {
      tree.unmount();
    });
  });

  test('InventoryScreen hides Adjust Stock button for STAFF with inventory:view only', async () => {
    (useAuth as jest.Mock).mockReturnValue({ profile: STAFF_INV_VIEW_ONLY });
    (apiClient.get as jest.Mock).mockResolvedValue({
      data: { success: true, data: SAMPLE_BATCHES },
    });

    const nav = makeNav();
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(<InventoryScreen navigation={nav} />);
    });

    const adjustButtons = tree.root.findAllByProps({ testID: 'batch-adjust-btn-b-1' });
    expect(adjustButtons.length).toBe(0);

    // History button remains accessible with inventory:view
    const historyBtn = tree.root.findByProps({ testID: 'batch-history-btn-b-1' });
    expect(historyBtn).toBeTruthy();

    await act(async () => {
      tree.unmount();
    });
  });

  test('StockMovementHistoryScreen renders movements, before->after balances, and filters by movementType', async () => {
    (useAuth as jest.Mock).mockReturnValue({ profile: DEALER_PROFILE });
    (apiClient.get as jest.Mock).mockResolvedValue({
      data: { success: true, data: { movements: SAMPLE_MOVEMENTS, total: 2 } },
    });

    const nav = makeNav();
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <StockMovementHistoryScreen
          navigation={nav}
          route={{ params: { batchId: 'b-1', batchNumber: 'NT-2026-01', productName: 'Nature Shield' } }}
        />,
      );
    });

    const text = getAllText(tree);
    expect(text).toContain('Sale Out');
    expect(text).toContain('15 → 12');
    expect(text).toContain('Damage In');
    expect(text).toContain('0 → 2');
    expect(text).toContain('INV/26-27/0010');

    // Pressing SALE_OUT filter pill re-queries API with movementType=SALE_OUT
    const saleOutFilter = tree.root.findByProps({ testID: 'movement-filter-SALE_OUT' });
    await act(async () => {
      saleOutFilter.props.onPress();
    });

    expect(apiClient.get).toHaveBeenCalledWith('/inventory/movements', {
      params: { limit: 100, batchId: 'b-1', movementType: 'SALE_OUT' },
    });

    await act(async () => {
      tree.unmount();
    });
  });

  test('StockMovementHistoryScreen displays clear error state when API fails', async () => {
    (useAuth as jest.Mock).mockReturnValue({ profile: DEALER_PROFILE });
    (apiClient.get as jest.Mock).mockRejectedValue({
      response: { data: { message: 'Inventory service unreachable' } },
    });

    const nav = makeNav();
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <StockMovementHistoryScreen navigation={nav} route={{ params: {} }} />,
      );
    });

    const text = getAllText(tree);
    expect(text).toContain('Inventory service unreachable');

    await act(async () => {
      tree.unmount();
    });
  });
});
