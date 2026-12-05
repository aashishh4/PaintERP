import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth, checkIsCompanyAdminOrStaff } from '../context/AuthContext';
import AdminLayout from '../layouts/AdminLayout';
import logo from '../assets/logo.jpg';
import LoginPage from '../pages/auth/LoginPage';
import RegisterSellerPage from '../pages/auth/RegisterSellerPage';
import DashboardPage from '../pages/dashboard/DashboardPage';
import BusinessProfilePage from '../pages/business/BusinessProfilePage';
import UserManagementPage from '../pages/users/UserManagementPage';
import RegistrationRequestsPage from '../pages/users/RegistrationRequestsPage';
import ProductListPage from '../pages/products/ProductListPage';
import PricingSchemesPage from '../pages/pricing/PricingSchemesPage';
import InventoryPage from '../pages/inventory/InventoryPage';
import PurchasesPage from '../pages/purchases/PurchasesPage';
import BillingPosPage from '../pages/billing/BillingPosPage';
import InvoicesHistoryPage from '../pages/invoices/InvoicesHistoryPage';
import PartyListPage from '../pages/parties/PartyListPage';
import PaymentsPage from '../pages/payments/PaymentsPage';
import LedgerPage from '../pages/ledger/LedgerPage';
import ReportsPage from '../pages/reports/ReportsPage';
import BranchesPage from '../pages/business/BranchesPage';
import AuditLogPage from '../pages/business/AuditLogPage';
import ChartOfAccountsPage from '../pages/accounting/ChartOfAccountsPage';
import VouchersPage from '../pages/accounting/VouchersPage';
import FinancialReportsPage from '../pages/accounting/FinancialReportsPage';
import QuotationsPage from '../pages/sales/QuotationsPage';
import SalesOrdersPage from '../pages/sales/SalesOrdersPage';
import SalesReturnsPage from '../pages/sales/SalesReturnsPage';
import GodownsPage from '../pages/inventory/GodownsPage';
import StockTransferPage from '../pages/inventory/StockTransferPage';
import PurchaseOrdersPage from '../pages/purchases/PurchaseOrdersPage';
import PurchaseReturnsPage from '../pages/purchases/PurchaseReturnsPage';
import GstCompliancePage from '../pages/gst/GstCompliancePage';
import BankAccountsPage from '../pages/banking/BankAccountsPage';
import BankReconciliationPage from '../pages/banking/BankReconciliationPage';
import ChequesPage from '../pages/banking/ChequesPage';
import BomPage from '../pages/manufacturing/BomPage';
import ProductionOrdersPage from '../pages/manufacturing/ProductionOrdersPage';
import TintingCalculatorPage from '../pages/manufacturing/TintingCalculatorPage';
import CrmLeadsPage from '../pages/crm/CrmLeadsPage';
import EmployeesPage from '../pages/hr/EmployeesPage';
import AttendancePage from '../pages/hr/AttendancePage';
import PayrollPage from '../pages/hr/PayrollPage';
import SystemMonitoringPage from '../pages/monitoring/SystemMonitoringPage';
import DistributorAccountsOverviewPage from '../pages/distributorAccounts/DistributorAccountsOverviewPage';
import DistributorAccountDetailPage from '../pages/distributorAccounts/DistributorAccountDetailPage';

// Protected Route Guard - Exclusively for Company Admin & Company Staff
function ProtectedRoute({ children }) {
  const { isAuthenticated, isLoading, user, seller } = useAuth();

  if (isLoading) {
    return (
      <div
        style={{
          height: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#0f172a',
          flexDirection: 'column',
          gap: '14px',
          color: '#ffffff'
        }}
      >
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            overflow: 'hidden',
            border: '2px solid #d4af37',
            boxShadow: '0 4px 16px rgba(212, 175, 55, 0.4)'
          }}
        >
          <img src={logo} alt="Nature Tree Paints" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '18px', color: '#ffffff', fontWeight: 800, letterSpacing: '0.04em' }}>
            NATURE TREE PAINTS PVT. LTD.
          </div>
          <div style={{ fontSize: '13px', color: '#d4af37', fontWeight: 600, marginTop: '2px' }}>
            For a Beautiful Tomorrow
          </div>
          <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '6px' }}>
            Nature Tree Paints · GST & Multi-Seller Distribution Portal
          </div>
        </div>
      </div>
    );
  }

  const isCompanyAdminOrStaff = checkIsCompanyAdminOrStaff(user, seller);

  if (!isAuthenticated || !isCompanyAdminOrStaff) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

export default function AppRoutes() {
  const { isAuthenticated } = useAuth();

  return (
    <Routes>
      {/* Public Authentication Routes */}
      <Route
        path="/login"
        element={isAuthenticated ? <Navigate to="/dashboard" replace /> : <LoginPage />}
      />
      <Route
        path="/register-seller"
        element={isAuthenticated ? <Navigate to="/dashboard" replace /> : <RegisterSellerPage />}
      />

      {/* Protected ERP Modules */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="business" element={<BusinessProfilePage />} />
        <Route path="branches" element={<BranchesPage />} />
        <Route path="audit-logs" element={<AuditLogPage />} />
        <Route path="users" element={<UserManagementPage defaultTab="ALL" />} />
        <Route path="users/all" element={<UserManagementPage defaultTab="ALL" />} />
        <Route path="users/create" element={<UserManagementPage defaultTab="CREATE" />} />
        <Route path="users/admins" element={<UserManagementPage defaultTab="ADMINS" />} />
        <Route path="users/staff" element={<UserManagementPage defaultTab="STAFF" />} />
        <Route path="users/roles" element={<UserManagementPage defaultTab="ROLES" />} />
        <Route path="users/blocked" element={<UserManagementPage defaultTab="BLOCKED" />} />
        <Route path="monitoring" element={<Navigate to="/monitoring/errors" replace />} />
        <Route path="monitoring/errors" element={<SystemMonitoringPage />} />
        <Route path="monitoring/overview" element={<SystemMonitoringPage />} />
        <Route path="user-management" element={<Navigate to="/user-management/requests" replace />} />
        <Route path="user-management/requests" element={<RegistrationRequestsPage defaultTab="ALL" />} />
        <Route path="user-management/pending" element={<RegistrationRequestsPage defaultTab="PENDING" />} />
        <Route path="user-management/distributors" element={<RegistrationRequestsPage defaultTab="DISTRIBUTORS" />} />
        <Route path="user-management/dealers" element={<RegistrationRequestsPage defaultTab="DEALERS" />} />
        <Route path="user-management/rejected" element={<RegistrationRequestsPage defaultTab="REJECTED" />} />
        <Route path="user-management/blocked" element={<RegistrationRequestsPage defaultTab="BLOCKED" />} />
        <Route path="products" element={<ProductListPage />} />
        <Route path="pricing" element={<PricingSchemesPage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="godowns" element={<GodownsPage />} />
        <Route path="stock-transfers" element={<StockTransferPage />} />
        <Route path="parties" element={<PartyListPage />} />
        <Route path="purchases" element={<PurchasesPage />} />
        <Route path="purchase-orders" element={<PurchaseOrdersPage />} />
        <Route path="purchase-returns" element={<PurchaseReturnsPage />} />
        <Route path="billing" element={<BillingPosPage />} />
        <Route path="quotations" element={<QuotationsPage />} />
        <Route path="sales-orders" element={<SalesOrdersPage />} />
        <Route path="invoices" element={<InvoicesHistoryPage />} />
        <Route path="sales-returns" element={<SalesReturnsPage />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="bank-accounts" element={<BankAccountsPage />} />
        <Route path="bank-reconciliation" element={<BankReconciliationPage />} />
        <Route path="cheques" element={<ChequesPage />} />
        <Route path="vouchers" element={<VouchersPage />} />
        <Route path="chart-of-accounts" element={<ChartOfAccountsPage />} />
        <Route path="ledger" element={<LedgerPage />} />
        <Route path="distributor-accounts" element={<DistributorAccountsOverviewPage />} />
        <Route path="distributor-accounts/:partyId" element={<DistributorAccountDetailPage />} />
        <Route path="financial-reports" element={<FinancialReportsPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="gst-compliance" element={<GstCompliancePage />} />
        <Route path="manufacturing/bom" element={<BomPage />} />
        <Route path="manufacturing/orders" element={<ProductionOrdersPage />} />
        <Route path="manufacturing/tinting" element={<TintingCalculatorPage />} />
        <Route path="crm/leads" element={<CrmLeadsPage />} />
        <Route path="hr/employees" element={<EmployeesPage />} />
        <Route path="hr/attendance" element={<AttendancePage />} />
        <Route path="hr/payroll" element={<PayrollPage />} />
      </Route>

      {/* Catch-all redirect */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
