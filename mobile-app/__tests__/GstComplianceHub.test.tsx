import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import GstComplianceHubScreen from '../src/screens/gst/GstComplianceHubScreen';
import { canAccessRoute, resolveWorkspaceRole } from '../src/utils/roleUtils';

jest.mock('lucide-react-native', () => {
  const ReactLib = require('react');
  const { Text: RNText } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, prop) => (props: any) =>
        ReactLib.createElement(RNText, props, String(prop)),
    },
  );
});

const mockApiGet = jest.fn();
const mockApiPost = jest.fn();

jest.mock('../src/services/apiClient', () => ({
  apiClient: {
    get: (...args) => mockApiGet(...args),
    post: (...args) => mockApiPost(...args),
  },
}));

const collectText = (tree: any) =>
  tree.root
    .findAllByType(Text)
    .map((n: any) => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')))
    .join(' ');

describe('GstComplianceHubScreen & RBAC', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockApiGet.mockImplementation((url: string) => {
      if (url === '/gst/registration') {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              seller: {
                businessName: 'Sunrise Paints',
                sellerType: 'DEALER',
                gstin: '27AABCP3333A1Z5',
                stateCode: '27',
                stateName: 'Maharashtra',
              },
              validation: { isValid: true, errors: [] },
            },
          },
        });
      }
      if (url === '/gst/gsp/health') {
        return Promise.resolve({
          data: { success: true, data: { active: { providerCode: 'MOCK', environment: 'MOCK' } } },
        });
      }
      if (url === '/gst/gstr-1') {
        return Promise.resolve({
          data: { success: true, data: { b2b: [], b2cl: [], b2cs: [], validation: { isValid: true, errors: [] } } },
        });
      }
      if (url === '/gst/gstr-3b') {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              table61_taxPayable: { totalPayable: 180 },
              table4_eligibleItc: { totalItc: 90 },
              validation: { isValid: true, errors: [], warnings: [] },
            },
          },
        });
      }
      if (url === '/gst/returns') {
        return Promise.resolve({
          data: {
            success: true,
            data: [
              {
                _id: 'ret1',
                returnType: 'GSTR1',
                returnPeriod: '122026',
                status: 'FILED',
                arn: 'MOCKARN2712202601',
                summary: { taxableValue: 2000, netPayable: 360 },
              },
            ],
          },
        });
      }
      if (url === '/gst/filings') {
        return Promise.resolve({
          data: {
            success: true,
            data: [
              {
                _id: 'fil1',
                returnType: 'GSTR1',
                returnPeriod: '122026',
                attemptNumber: 1,
                status: 'FILED',
                gspProvider: 'MOCK',
                gspReferenceId: 'MOCK-REF-1',
                arn: 'MOCKARN2712202601',
              },
            ],
          },
        });
      }
      if (url === '/gst/challans') {
        return Promise.resolve({
          data: {
            success: true,
            data: {
              challans: [
                {
                  _id: 'ch1',
                  cpin: 'MOCK1234567890',
                  returnPeriod: '122026',
                  totalAmount: 180,
                  paymentMode: 'UPI',
                  status: 'PAID',
                },
              ],
              payments: [{ _id: 'pay1', challanId: 'ch1', cin: 'MOCKCIN9999' }],
            },
          },
        });
      }
      if (url === '/gst/audit-logs') {
        return Promise.resolve({
          data: {
            success: true,
            data: [
              {
                _id: 'aud1',
                action: 'FILING_SUCCEEDED',
                entityType: 'GSTFiling',
                returnPeriod: '122026',
                userRole: 'DEALER',
                status: 'SUCCESS',
                createdAt: '2026-12-10T10:00:00.000Z',
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { success: true, data: {} } });
    });
  });

  it('renders MOCK banner, GSTIN profile, and switches tabs cleanly', async () => {
    const nav = { goBack: jest.fn() };
    let renderer: any;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<GstComplianceHubScreen navigation={nav} />);
    });

    const overviewText = collectText(renderer);
    expect(overviewText).toContain('MOCK / DEMO MODE');
    expect(overviewText).toContain('27AABCP3333A1Z5');
    expect(overviewText).toContain('GSTIN VALIDATED');

    await ReactTestRenderer.act(async () => {
      renderer.root.findByProps({ testID: 'gst-tab-filings' }).props.onPress();
    });
    expect(collectText(renderer)).toContain('MOCKARN2712202601');

    await ReactTestRenderer.act(async () => {
      renderer.root.findByProps({ testID: 'gst-tab-challans' }).props.onPress();
    });
    const challanText = collectText(renderer);
    expect(challanText).toContain('MOCK1234567890');
    expect(challanText).toContain('MOCKCIN9999');

    await ReactTestRenderer.act(async () => {
      renderer.root.findByProps({ testID: 'gst-tab-audit' }).props.onPress();
    });
    expect(collectText(renderer)).toContain('FILING_SUCCEEDED');
  });

  it('enforces GstComplianceHub RBAC rules for Dealer, Distributor, and Staff', () => {
    const dealerRole = resolveWorkspaceRole({
      user: { role: 'DEALER', permissions: [] },
      seller: { sellerType: 'DEALER' },
    });
    const distRole = resolveWorkspaceRole({
      user: { role: 'DISTRIBUTOR', permissions: [] },
      seller: { sellerType: 'DISTRIBUTOR' },
    });
    const staffAllowed = resolveWorkspaceRole({
      user: { role: 'STAFF', permissions: ['gst:view'] },
      seller: { sellerType: 'DEALER' },
    });
    const staffDenied = resolveWorkspaceRole({
      user: { role: 'STAFF', permissions: ['billing:view'] },
      seller: { sellerType: 'DEALER' },
    });

    expect(canAccessRoute(dealerRole, 'GstComplianceHub')).toBe(true);
    expect(canAccessRoute(distRole, 'GstComplianceHub')).toBe(true);
    expect(canAccessRoute(staffAllowed, 'GstComplianceHub')).toBe(true);
    expect(canAccessRoute(staffDenied, 'GstComplianceHub')).toBe(false);
  });

  it('surfaces network/API failure banner instead of swallowing errors silently', async () => {
    mockApiGet.mockRejectedValue(new Error('Network Error: Backend unreachable'));
    const nav = { goBack: jest.fn() };
    let renderer: any;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<GstComplianceHubScreen navigation={nav} />);
    });

    expect(collectText(renderer)).toContain('Network Error: Backend unreachable');
  });
});
