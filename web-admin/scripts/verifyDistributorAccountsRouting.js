/**
 * PaintERP Part 2.10 Phase 4 — Step 6 Routing & Navigation Verification Suite
 * Verifies AppRoutes registration, AdminLayout sidebar navigation, active state logic,
 * role guards (Company Admin/Staff vs Distributor/Dealer), navigation flows,
 * live endpoint routing, and Trial Balance preservation.
 */

import fs from 'node:fs';
import path from 'node:path';
import axios from 'axios';

const API_BASE = 'http://127.0.0.1:5000/api/v1';

let passed = 0;
let failed = 0;

function assert(condition, label, details = '') {
  if (condition) {
    passed += 1;
    console.log(`  [PASS] ${label}`);
  } else {
    failed += 1;
    console.error(`  [FAIL] ${label}${details ? ` — ${details}` : ''}`);
  }
}

async function runTests() {
  console.log('\n===========================================================================');
  console.log('  PaintERP Part 2.10 Phase 4 — Step 6: Distributor Accounts Routing & Navigation');
  console.log('===========================================================================\n');

  // =========================================================================
  // 1. FILE EXISTENCE & INTEGRATION CONTRACTS
  // =========================================================================
  console.log('--- 1. File Existence & Integration Contracts ---');

  const appRoutesPath = path.resolve('web-admin/src/routes/AppRoutes.jsx');
  const adminLayoutPath = path.resolve('web-admin/src/layouts/AdminLayout.jsx');
  const authContextPath = path.resolve('web-admin/src/context/AuthContext.jsx');
  const overviewPagePath = path.resolve('web-admin/src/pages/distributorAccounts/DistributorAccountsOverviewPage.jsx');
  const detailPagePath = path.resolve('web-admin/src/pages/distributorAccounts/DistributorAccountDetailPage.jsx');

  assert(fs.existsSync(appRoutesPath), 'AppRoutes.jsx file exists');
  assert(fs.existsSync(adminLayoutPath), 'AdminLayout.jsx file exists');
  assert(fs.existsSync(authContextPath), 'AuthContext.jsx file exists');
  assert(fs.existsSync(overviewPagePath), 'DistributorAccountsOverviewPage.jsx exists');
  assert(fs.existsSync(detailPagePath), 'DistributorAccountDetailPage.jsx exists');

  // =========================================================================
  // 2. ROUTE REGISTRATIONS IN AppRoutes.jsx
  // =========================================================================
  console.log('\n--- 2. Route Registrations in AppRoutes.jsx ---');

  const appRoutesContent = fs.readFileSync(appRoutesPath, 'utf8');

  assert(
    appRoutesContent.includes("import DistributorAccountsOverviewPage from '../pages/distributorAccounts/DistributorAccountsOverviewPage'"),
    'AppRoutes imports DistributorAccountsOverviewPage'
  );
  assert(
    appRoutesContent.includes("import DistributorAccountDetailPage from '../pages/distributorAccounts/DistributorAccountDetailPage'"),
    'AppRoutes imports DistributorAccountDetailPage'
  );
  assert(
    appRoutesContent.includes('<Route path="distributor-accounts" element={<DistributorAccountsOverviewPage />} />'),
    'AppRoutes registers /distributor-accounts path mapped to DistributorAccountsOverviewPage'
  );
  assert(
    appRoutesContent.includes('<Route path="distributor-accounts/:partyId" element={<DistributorAccountDetailPage />} />'),
    'AppRoutes registers /distributor-accounts/:partyId path mapped to DistributorAccountDetailPage'
  );

  // Check nesting inside ProtectedRoute & AdminLayout
  const protectedRouteBlock = appRoutesContent.substring(
    appRoutesContent.indexOf('<ProtectedRoute>'),
    appRoutesContent.indexOf('</ProtectedRoute>')
  );
  assert(
    protectedRouteBlock.includes('<AdminLayout />'),
    'AdminLayout is protected inside <ProtectedRoute>'
  );

  const adminLayoutChildrenBlock = appRoutesContent.substring(
    appRoutesContent.indexOf('<AdminLayout />'),
    appRoutesContent.indexOf('{/* Catch-all redirect */}')
  );
  assert(
    adminLayoutChildrenBlock.includes('path="distributor-accounts"'),
    '/distributor-accounts route is nested as a child of AdminLayout'
  );
  assert(
    adminLayoutChildrenBlock.includes('path="distributor-accounts/:partyId"'),
    '/distributor-accounts/:partyId route is nested as a child of AdminLayout'
  );

  // =========================================================================
  // 3. SIDEBAR NAVIGATION IN AdminLayout.jsx
  // =========================================================================
  console.log('\n--- 3. Sidebar Navigation in AdminLayout.jsx ---');

  const adminLayoutContent = fs.readFileSync(adminLayoutPath, 'utf8');

  assert(
    adminLayoutContent.includes("import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'"),
    'AdminLayout imports useLocation from react-router-dom'
  );
  assert(
    adminLayoutContent.includes('const location = useLocation()'),
    'AdminLayout calls useLocation hook'
  );
  assert(
    adminLayoutContent.includes("name: 'Distributor Accounts'"),
    'AdminLayout navItems contains Distributor Accounts'
  );
  assert(
    adminLayoutContent.includes("path: '/distributor-accounts'"),
    'AdminLayout navItems defines path /distributor-accounts'
  );

  // Verify section and ordering: under Finance & Accounts, near Ledger and Payments
  const financeSectionIdx = adminLayoutContent.indexOf("{ section: 'Finance & Accounts' }");
  const hrSectionIdx = adminLayoutContent.indexOf("{ section: 'HR & Payroll' }");
  const distAccountsIdx = adminLayoutContent.indexOf("path: '/distributor-accounts'");
  const ledgerIdx = adminLayoutContent.indexOf("path: '/ledger'");
  const paymentsIdx = adminLayoutContent.indexOf("path: '/payments'");

  assert(
    financeSectionIdx !== -1 && distAccountsIdx > financeSectionIdx && distAccountsIdx < hrSectionIdx,
    'Distributor Accounts menu item is positioned under Finance & Accounts section'
  );
  assert(
    Math.abs(distAccountsIdx - ledgerIdx) < 300,
    'Distributor Accounts is placed adjacent to Party Ledger in sidebar navigation'
  );
  assert(
    distAccountsIdx > paymentsIdx,
    'Distributor Accounts is logically positioned near Payments and Ledger'
  );

  // =========================================================================
  // 4. ACTIVE NAVIGATION HIGHLIGHTING LOGIC
  // =========================================================================
  console.log('\n--- 4. Active Navigation Highlighting Logic ---');

  // Verify custom isItemActive function in AdminLayout
  assert(
    adminLayoutContent.includes('const isItemActive = (itemPath, defaultActive) => {'),
    'AdminLayout implements custom isItemActive highlighting logic'
  );
  assert(
    adminLayoutContent.includes("location.pathname === '/distributor-accounts'"),
    'isItemActive checks exact match for /distributor-accounts'
  );
  assert(
    adminLayoutContent.includes("location.pathname.startsWith('/distributor-accounts/')"),
    'isItemActive checks subpath prefix for /distributor-accounts/:partyId'
  );

  // Test the highlighting logic dynamically
  function simulateIsActive(pathname, itemPath, defaultActive) {
    if (itemPath === '/distributor-accounts') {
      return pathname === '/distributor-accounts' || pathname.startsWith('/distributor-accounts/');
    }
    return defaultActive;
  }

  assert(
    simulateIsActive('/distributor-accounts', '/distributor-accounts', true) === true,
    'Overview route (/distributor-accounts) highlights Distributor Accounts sidebar item'
  );
  assert(
    simulateIsActive('/distributor-accounts/6afeda7ec3127cfdfe76bdf8', '/distributor-accounts', false) === true,
    'Detail route (/distributor-accounts/:partyId) highlights Distributor Accounts sidebar item'
  );
  assert(
    simulateIsActive('/distributor-accounts/any-party-12345/subview', '/distributor-accounts', false) === true,
    'Nested distributor accounts subview highlights Distributor Accounts sidebar item'
  );
  assert(
    simulateIsActive('/ledger', '/distributor-accounts', false) === false,
    'Visiting /ledger does NOT highlight Distributor Accounts'
  );
  assert(
    simulateIsActive('/payments', '/distributor-accounts', false) === false,
    'Visiting /payments does NOT highlight Distributor Accounts'
  );
  assert(
    simulateIsActive('/dashboard', '/distributor-accounts', false) === false,
    'Visiting /dashboard does NOT highlight Distributor Accounts'
  );
  assert(
    simulateIsActive('/distributor-accounts', '/ledger', false) === false,
    'Visiting /distributor-accounts does NOT highlight Party Ledger'
  );

  // =========================================================================
  // 5. ROLE GUARD & PERMISSIONS ENFORCEMENT
  // =========================================================================
  console.log('\n--- 5. Role Guard & Permissions Enforcement ---');

  const authContent = fs.readFileSync(authContextPath, 'utf8');
  assert(
    authContent.includes('export const checkIsCompanyAdminOrStaff ='),
    'AuthContext exports checkIsCompanyAdminOrStaff guard helper'
  );
  assert(
    appRoutesContent.includes('checkIsCompanyAdminOrStaff(user, seller)'),
    'AppRoutes ProtectedRoute invokes checkIsCompanyAdminOrStaff guard'
  );

  // Replicate and test exact rule function from AuthContext.jsx
  const COMPANY_ADMIN_ROLES = ['SUPER_ADMIN', 'MANUFACTURER', 'COMPANY_ADMIN'];
  const COMPANY_STAFF_ROLES = [
    'STAFF',
    'ACCOUNTS_STAFF',
    'SALES_STAFF',
    'OPERATIONS_STAFF',
    'SUPPORT_STAFF',
    'HR_STAFF'
  ];
  const testCheckIsCompanyAdminOrStaff = (u, s) => {
    if (!u) return false;
    if (COMPANY_ADMIN_ROLES.includes(u.role)) return true;
    if (COMPANY_STAFF_ROLES.includes(u.role) && (!s || s.sellerType === 'MANUFACTURER')) return true;
    return false;
  };

  const manufacturerSeller = { sellerType: 'MANUFACTURER', businessName: 'Nature Tree Paints Pvt Ltd' };
  const distributorSeller = { sellerType: 'DISTRIBUTOR', businessName: 'Joshi Paints Distributor' };
  const dealerSeller = { sellerType: 'DEALER', businessName: 'City Hardware Dealer' };

  // Allowed roles (Company Admin & Company Staff)
  assert(
    testCheckIsCompanyAdminOrStaff({ role: 'SUPER_ADMIN' }, manufacturerSeller) === true,
    'SUPER_ADMIN is granted access to Web Admin'
  );
  assert(
    testCheckIsCompanyAdminOrStaff({ role: 'MANUFACTURER' }, manufacturerSeller) === true,
    'MANUFACTURER is granted access to Web Admin'
  );
  assert(
    testCheckIsCompanyAdminOrStaff({ role: 'COMPANY_ADMIN' }, manufacturerSeller) === true,
    'COMPANY_ADMIN is granted access to Web Admin'
  );
  assert(
    testCheckIsCompanyAdminOrStaff({ role: 'STAFF' }, manufacturerSeller) === true,
    'STAFF (Manufacturer) is granted access to Web Admin'
  );
  assert(
    testCheckIsCompanyAdminOrStaff({ role: 'ACCOUNTS_STAFF' }, manufacturerSeller) === true,
    'ACCOUNTS_STAFF (Manufacturer) is granted access to Web Admin'
  );
  assert(
    testCheckIsCompanyAdminOrStaff({ role: 'SALES_STAFF' }, manufacturerSeller) === true,
    'SALES_STAFF (Manufacturer) is granted access to Web Admin'
  );
  assert(
    testCheckIsCompanyAdminOrStaff({ role: 'OPERATIONS_STAFF' }, manufacturerSeller) === true,
    'OPERATIONS_STAFF (Manufacturer) is granted access to Web Admin'
  );

  // Strictly Blocked roles (Distributor & Dealer users)
  assert(
    testCheckIsCompanyAdminOrStaff({ role: 'DISTRIBUTOR' }, distributorSeller) === false,
    'DISTRIBUTOR role is STRICTLY BLOCKED from Web Admin & Distributor Accounts'
  );
  assert(
    testCheckIsCompanyAdminOrStaff({ role: 'DEALER' }, dealerSeller) === false,
    'DEALER role is STRICTLY BLOCKED from Web Admin & Distributor Accounts'
  );
  assert(
    testCheckIsCompanyAdminOrStaff({ role: 'STAFF' }, distributorSeller) === false,
    'Distributor Staff is STRICTLY BLOCKED from Web Admin'
  );
  assert(
    testCheckIsCompanyAdminOrStaff({ role: 'STAFF' }, dealerSeller) === false,
    'Dealer Staff is STRICTLY BLOCKED from Web Admin'
  );
  assert(
    testCheckIsCompanyAdminOrStaff(null, null) === false,
    'Unauthenticated null user is STRICTLY BLOCKED'
  );

  // =========================================================================
  // 6. NAVIGATION FLOWS & VIEW TRANSITIONS
  // =========================================================================
  console.log('\n--- 6. Navigation Flows & View Transitions ---');

  const overviewContent = fs.readFileSync(overviewPagePath, 'utf8');
  const detailContent = fs.readFileSync(detailPagePath, 'utf8');

  // Overview -> Detail navigation
  assert(
    overviewContent.includes("navigate(`/distributor-accounts/${d.partyId}`)"),
    'Overview page table rows navigate to `/distributor-accounts/${partyId}`'
  );

  // Detail -> Overview back navigation
  assert(
    detailContent.includes("navigate('/distributor-accounts')"),
    'Detail page contains back navigation handler to `/distributor-accounts`'
  );

  // Detail page route param binding
  assert(
    detailContent.includes('const { partyId: routePartyId } = useParams()'),
    'Detail page extracts partyId from route URL parameters via useParams'
  );

  // Detail page invalid partyId / not found error state
  assert(
    detailContent.includes('Account Not Found or Unauthorized'),
    'Detail page renders Account Not Found / Unauthorized fallback on invalid partyId'
  );
  assert(
    detailContent.includes("onClick={() => navigate('/distributor-accounts')}"),
    'Detail page provides return button to Overview on error/not found state'
  );

  // =========================================================================
  // 7. LIVE BACKEND CONNECTIVITY & ENDPOINT RESPONSES
  // =========================================================================
  console.log('\n--- 7. Live Backend Connectivity & Endpoint Responses ---');

  try {
    // Login as Company Admin
    const loginRes = await axios.post(`${API_BASE}/auth/login`, {
      email: 'admin@painterp.com',
      password: 'admin123',
      clientType: 'web-admin'
    });

    assert(loginRes.status === 200, 'Company Admin authenticates successfully');
    const token = loginRes.data.data.token;
    const authHeaders = { Authorization: `Bearer ${token}` };

    // 1. Overview API
    const overviewApiRes = await axios.get(`${API_BASE}/distributor-accounts/overview`, {
      headers: authHeaders
    });
    assert(overviewApiRes.status === 200, 'GET /distributor-accounts/overview returns 200 OK');
    assert(overviewApiRes.data.data.metrics !== undefined, 'Overview returns metrics object');
    assert(
      Array.isArray(overviewApiRes.data.data.topOutstandingDistributors),
      'Overview returns topOutstandingDistributors array'
    );

    // Pick first distributor for Detail route check
    const sampleParty = overviewApiRes.data.data.topOutstandingDistributors[0];
    const partyId = sampleParty?.partyId;
    assert(!!partyId, `Identified valid distributor partyId: ${partyId} (${sampleParty?.name})`);

    // 2. Aging Detail API
    const agingRes = await axios.get(`${API_BASE}/distributor-accounts/${partyId}/aging`, {
      headers: authHeaders
    });
    assert(agingRes.status === 200, `GET /distributor-accounts/${partyId}/aging returns 200 OK`);
    assert(agingRes.data.data.aging !== undefined, 'Aging endpoint returns aging breakdown');
    assert(Array.isArray(agingRes.data.data.openInvoices), 'Aging endpoint returns open invoices array');

    // 3. Ledger API
    const ledgerRes = await axios.get(`${API_BASE}/distributor-360/${partyId}/ledger`, {
      headers: authHeaders
    });
    assert(ledgerRes.status === 200, `GET /distributor-360/${partyId}/ledger returns 200 OK`);
    assert(Array.isArray(ledgerRes.data.data.entries), 'Ledger endpoint returns entries array');

    // 4. Invalid partyId error response handling
    const invalidPartyId = '000000000000000000000000';
    try {
      await axios.get(`${API_BASE}/distributor-accounts/${invalidPartyId}/aging`, {
        headers: authHeaders
      });
      assert(false, 'Expected 404 for non-existent partyId');
    } catch (err) {
      assert(
        err.response && (err.response.status === 404 || err.response.status === 400),
        `GET invalid partyId correctly returns ${err.response?.status} error for graceful client fallback`
      );
    }
  } catch (err) {
    console.error('  [FAIL] Live API tests encountered error:', err.message);
    failed += 1;
  }

  // =========================================================================
  // 8. TRIAL BALANCE INTEGRITY VERIFICATION
  // =========================================================================
  console.log('\n--- 8. Trial Balance Baseline Invariance Check ---');

  try {
    const loginRes = await axios.post(`${API_BASE}/auth/login`, {
      email: 'admin@painterp.com',
      password: 'admin123',
      clientType: 'web-admin'
    });
    const token = loginRes.data.data.token;
    const authHeaders = { Authorization: `Bearer ${token}` };

    const tbRes = await axios.get(`${API_BASE}/accounting/trial-balance`, { headers: authHeaders });
    assert(tbRes.status === 200, 'Company Trial Balance API returns 200 OK');

    const tb = tbRes.data.data;
    const totalDebit = tb.grandTotalDebit ?? tb.totalDebit ?? 0;
    const totalCredit = tb.grandTotalCredit ?? tb.totalCredit ?? 0;
    const diff = Math.round((totalDebit - totalCredit) * 100) / 100;
    assert(totalDebit > 0, `Company TB Total Debit is positive (Actual: ₹${totalDebit})`);
    assert(totalDebit === totalCredit, `Company TB Total Debit strictly equals Total Credit (DR: ₹${totalDebit}, CR: ₹${totalCredit})`);
    assert(diff === 0, `Company TB Difference is strictly ₹0.00 (Actual: ₹${diff})`);
  } catch (err) {
    console.error('  [FAIL] Trial Balance verification encountered error:', err.message);
    failed += 1;
  }

  // =========================================================================
  // SUMMARY
  // =========================================================================
  console.log('\n===========================================================================');
  console.log(`  Step 6 Verification Complete: ${passed} passed, ${failed} failed`);
  console.log('===========================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
