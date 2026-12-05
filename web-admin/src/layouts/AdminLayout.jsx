import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import TallyHotkeysHandler from '../components/common/TallyHotkeysHandler';
import logo from '../assets/logo.jpg';
import {
  LayoutDashboard,
  Building2,
  Users,
  Package,
  Tags,
  Truck,
  Boxes,
  Receipt,
  FileText,
  CreditCard,
  BookOpen,
  BarChart3,
  LogOut,
  ShieldCheck,
  Store,
  Scale,
  FileCheck,
  ShoppingBag,
  RotateCcw,
  Warehouse,
  Cpu,
  Palette,
  UserCheck,
  Calendar,
  AlertTriangle,
  Bug,
  UserPlus,
  Shield,
  Wallet
} from 'lucide-react';

export default function AdminLayout() {
  const { user, seller, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    let isMounted = true;
    const fetchCounts = async () => {
      try {
        const res = await api.get('/auth/registration-requests/counts');
        if (isMounted && res.success && res.data) {
          setPendingCount(res.data.pending || 0);
        }
      } catch (err) {
        // ignore if not logged in or endpoint unmounted
      }
    };
    fetchCounts();
    const timer = setInterval(fetchCounts, 30000);
    return () => {
      isMounted = false;
      clearInterval(timer);
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navItems = [
    { section: 'Overview' },
    { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
    { section: 'Operations' },
    { name: 'Billing / POS', path: '/billing', icon: Receipt },
    { name: 'Quotations', path: '/quotations', icon: FileCheck },
    { name: 'Sales Orders', path: '/sales-orders', icon: ShoppingBag },
    { name: 'GST Invoices', path: '/invoices', icon: FileText },
    { name: 'Sales Returns', path: '/sales-returns', icon: RotateCcw },
    { name: 'CRM & Deals Pipeline', path: '/crm/leads', icon: Users },
    { name: 'Parties / Customers', path: '/parties', icon: Building2 },
    { name: 'Inventory & Stock', path: '/inventory', icon: Boxes },
    { name: 'Godowns & Depots', path: '/godowns', icon: Warehouse },
    { name: 'Stock Transfers', path: '/stock-transfers', icon: Truck },
    { name: 'Purchases (GRN)', path: '/purchases', icon: Truck },
    { name: 'Purchase Orders', path: '/purchase-orders', icon: FileCheck },
    { name: 'Purchase Returns', path: '/purchase-returns', icon: RotateCcw },
    { section: 'Catalog & Pricing' },
    { name: 'Products & Shades', path: '/products', icon: Package },
    { name: 'Price Lists & Schemes', path: '/pricing', icon: Tags },
    { section: 'Paint Manufacturing & Tinting' },
    { name: 'Bill of Materials (BOM)', path: '/manufacturing/bom', icon: Cpu },
    { name: 'Production Orders', path: '/manufacturing/orders', icon: Boxes },
    { name: 'Tinting & Colorants', path: '/manufacturing/tinting', icon: Palette },
    { section: 'Finance & Accounts' },
    { name: 'Accounting Vouchers', path: '/vouchers', icon: FileText },
    { name: 'Chart of Accounts', path: '/chart-of-accounts', icon: BookOpen },
    { name: 'Financial Statements', path: '/financial-reports', icon: Scale },
    { name: 'Payments & Receipts', path: '/payments', icon: CreditCard },
    { name: 'Bank Accounts & Cash', path: '/bank-accounts', icon: CreditCard },
    { name: 'Cheque Register', path: '/cheques', icon: FileText },
    { name: 'Bank Reconciliation (BRS)', path: '/bank-reconciliation', icon: Scale },
    { name: 'Party Ledger', path: '/ledger', icon: Receipt },
    { name: 'Distributor Accounts', path: '/distributor-accounts', icon: Wallet },
    { name: 'GST & Sales Reports', path: '/reports', icon: BarChart3 },
    { name: 'GST Returns & E-Way', path: '/gst-compliance', icon: FileCheck },
    { section: 'HR & Payroll' },
    { name: 'Staff & Employees', path: '/hr/employees', icon: UserCheck },
    { name: 'Daily Attendance', path: '/hr/attendance', icon: Calendar },
    { name: 'Payroll & Wages', path: '/hr/payroll', icon: CreditCard },
    { section: 'USER MANAGEMENT' },
    { name: 'All Users', path: '/users', icon: Users },
    { name: 'Create New User', path: '/users/create', icon: UserPlus },
    { name: 'Company Admins', path: '/users/admins', icon: ShieldCheck },
    { name: 'Company Staff', path: '/users/staff', icon: UserCheck },
    { name: 'Roles & Permissions', path: '/users/roles', icon: Shield },
    { name: 'Blocked / Deactivated Users', path: '/users/blocked', icon: AlertTriangle },
    { section: 'PARTNER REGISTRATIONS' },
    {
      name: 'Registration Requests',
      path: '/user-management/requests',
      icon: Users,
      badge: pendingCount > 0 ? pendingCount : null
    },
    { name: 'Pending Approvals', path: '/user-management/pending', icon: ShieldCheck },
    { name: 'Active Distributors', path: '/user-management/distributors', icon: Building2 },
    { name: 'Active Dealers', path: '/user-management/dealers', icon: Store },
    { name: 'Rejected Accounts', path: '/user-management/rejected', icon: RotateCcw },
    { name: 'Blocked / Deactivated Accounts', path: '/user-management/blocked', icon: UserCheck },
    { section: 'SYSTEM MONITORING' },
    { name: 'System Errors & Logs', path: '/monitoring/errors', icon: Bug },
    { section: 'Administration' },
    { name: 'Business Profile', path: '/business', icon: Building2 },
    { name: 'Branches & Depots', path: '/branches', icon: Store },
    { name: 'Audit Trail', path: '/audit-logs', icon: ShieldCheck }
  ];

  const getSellerBadgeClass = (type) => {
    switch (type) {
      case 'MANUFACTURER':
        return 'erp-badge-purple';
      case 'DISTRIBUTOR':
        return 'erp-badge-blue';
      case 'DEALER':
        return 'erp-badge-green';
      default:
        return 'erp-badge-amber';
    }
  };

  return (
    <div className="erp-app-container">
      {/* Sidebar */}
      <aside className="erp-sidebar">
        <div className="erp-sidebar-header">
          <div className="erp-logo-badge">
            <img src={logo} alt="Nature Tree Paints" className="erp-logo-img" />
          </div>
          <div className="erp-logo-content">
            <div className="erp-brand-title">Nature Tree Paints</div>
            <div className="erp-brand-tagline">For a Beautiful Tomorrow</div>
          </div>
        </div>

        {/* Navigation items */}
        <nav className="erp-sidebar-nav">
          {navItems.map((item, index) => {
            if (item.section) {
              return (
                <div key={index} className="erp-nav-section-title">
                  {item.section}
                </div>
              );
            }
            const Icon = item.icon;
            const isItemActive = (itemPath, defaultActive) => {
              if (itemPath === '/distributor-accounts') {
                return (
                  location.pathname === '/distributor-accounts' ||
                  location.pathname.startsWith('/distributor-accounts/')
                );
              }
              return defaultActive;
            };

            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) => `erp-nav-item ${isItemActive(item.path, isActive) ? 'active' : ''}`}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Icon size={18} />
                  <span>{item.name}</span>
                </div>
                {item.badge ? (
                  <span
                    className="erp-badge erp-badge-amber"
                    style={{ fontSize: '11px', padding: '2px 7px', borderRadius: '10px' }}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
        </nav>

        {/* Sidebar Footer with Active Seller info */}
        <div className="erp-sidebar-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                backgroundColor: 'var(--primary-light)',
                color: 'var(--primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 600,
                fontSize: '13px'
              }}
            >
              {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: '13px',
                  fontWeight: 600,
                  color: 'var(--navy-900)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                {user?.name}
              </div>
              <div
                style={{
                  fontSize: '11px',
                  color: 'var(--navy-500)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                {user?.role}
              </div>
            </div>
            <button
              onClick={handleLogout}
              title="Logout"
              style={{
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                color: 'var(--navy-500)',
                padding: '4px'
              }}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="erp-main-wrapper">
        {/* Top Header */}
        <header className="erp-top-header">
          <div className="erp-header-title">
            <div
              className="erp-logo-badge"
              style={{
                width: '38px',
                height: '38px',
                minWidth: '38px',
                borderWidth: '1.5px',
                boxShadow: '0 2px 6px rgba(212, 175, 55, 0.25)'
              }}
            >
              <img src={logo} alt="Nature Tree" className="erp-logo-img" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '16px', fontWeight: 700, color: 'var(--navy-900)' }}>
                  {seller?.sellerType === 'MANUFACTURER' || !seller?.businessName || seller.businessName.includes('Alpha Paints')
                    ? 'NATURE TREE PAINTS PVT. LTD.'
                    : seller.businessName}
                </span>
                {seller?.sellerType && (
                  <span className={`erp-badge ${getSellerBadgeClass(seller.sellerType)}`}>
                    {seller.sellerType}
                  </span>
                )}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--navy-500)', fontWeight: 500 }}>
                Nature Tree Paints · GST & Multi-Seller Distribution Portal
              </div>
            </div>
          </div>

          <div className="erp-header-actions">
            {seller?.gstin ? (
              <div
                style={{
                  fontSize: '12px',
                  backgroundColor: '#f1f5f9',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  color: 'var(--navy-700)',
                  fontFamily: 'var(--font-mono)'
                }}
              >
                GSTIN: <strong>{seller.gstin}</strong> ({seller.stateName})
              </div>
            ) : (
              <div className="erp-badge erp-badge-amber">Non-GST Seller</div>
            )}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12px',
                color: 'var(--success)'
              }}
            >
              <div
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  backgroundColor: 'var(--success)'
                }}
              />
              Backend Online
            </div>

            <button
              onClick={handleLogout}
              className="erp-btn erp-btn-secondary"
              style={{ padding: '6px 12px', fontSize: '13px' }}
            >
              <LogOut size={14} />
              Logout
            </button>
          </div>
        </header>

        {/* Content Area */}
        <main className="erp-content-area">
          <Outlet />
        </main>

        {/* Official Company Branding Footer */}
        <footer
          style={{
            padding: '14px 24px',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '12px',
            color: 'var(--navy-500)',
            background: '#ffffff',
            flexWrap: 'wrap',
            gap: '8px'
          }}
        >
          <div>
            <strong style={{ color: 'var(--navy-900)' }}>NATURE TREE PAINTS PVT. LTD.</strong> — <em>For a Beautiful Tomorrow</em>
          </div>
          <div>
            Nature Tree Paints · GST & Multi-Seller Distribution Portal
          </div>
        </footer>

        <TallyHotkeysHandler />
      </div>
    </div>
  );
}
