import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Keyboard,
  Search,
  FileText,
  CreditCard,
  Scale,
  Boxes,
  Truck,
  Cpu,
  Users,
  Building2,
  X
} from 'lucide-react';

const GO_TO_COMMANDS = [
  { name: 'Trial Balance', path: '/financial-reports', category: 'Finance', icon: Scale },
  { name: 'Profit & Loss Statement', path: '/financial-reports', category: 'Finance', icon: Scale },
  { name: 'Balance Sheet', path: '/financial-reports', category: 'Finance', icon: Scale },
  { name: 'Chart of Accounts', path: '/chart-of-accounts', category: 'Finance', icon: FileText },
  { name: 'Voucher Entry (Contra / Journal / Payment)', path: '/vouchers', category: 'Finance', icon: FileText },
  { name: 'Billing / GST POS', path: '/billing', category: 'Sales', icon: CreditCard },
  { name: 'Sales Orders', path: '/sales-orders', category: 'Sales', icon: FileText },
  { name: 'Quotations', path: '/quotations', category: 'Sales', icon: FileText },
  { name: 'Sales Returns', path: '/sales-returns', category: 'Sales', icon: FileText },
  { name: 'Purchases (GRN)', path: '/purchases', category: 'Purchase', icon: Truck },
  { name: 'Purchase Orders', path: '/purchase-orders', category: 'Purchase', icon: Truck },
  { name: 'Purchase Returns (Debit Notes)', path: '/purchase-returns', category: 'Purchase', icon: Truck },
  { name: 'Inventory & Batches', path: '/inventory', category: 'Inventory', icon: Boxes },
  { name: 'Godowns & Depots', path: '/godowns', category: 'Inventory', icon: Boxes },
  { name: 'Stock Transfers', path: '/stock-transfers', category: 'Inventory', icon: Boxes },
  { name: 'GST Returns (GSTR-1, GSTR-3B, E-Way)', path: '/gst-compliance', category: 'Taxation', icon: Scale },
  { name: 'Bank Accounts & Cash', path: '/bank-accounts', category: 'Banking', icon: CreditCard },
  { name: 'Bank Reconciliation (BRS)', path: '/bank-reconciliation', category: 'Banking', icon: Scale },
  { name: 'Cheque Register', path: '/cheques', category: 'Banking', icon: FileText },
  { name: 'Bill of Materials (BOM)', path: '/manufacturing/bom', category: 'Manufacturing', icon: Cpu },
  { name: 'Production Orders', path: '/manufacturing/orders', category: 'Manufacturing', icon: Cpu },
  { name: 'Tinting & Colorant Formulator', path: '/manufacturing/tinting', category: 'Manufacturing', icon: Cpu },
  { name: 'CRM & Deals Pipeline', path: '/crm/leads', category: 'CRM', icon: Users },
  { name: 'Employee Directory', path: '/hr/employees', category: 'HR', icon: Users },
  { name: 'Daily Attendance', path: '/hr/attendance', category: 'HR', icon: Users },
  { name: 'Monthly Payroll Run', path: '/hr/payroll', category: 'HR', icon: CreditCard },
  { name: 'Business Profile & Branches', path: '/business', category: 'Admin', icon: Building2 }
];

export default function TallyHotkeysHandler() {
  const navigate = useNavigate();
  const [isGoToOpen, setIsGoToOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const handleKeyDown = (e) => {
      // 1. Alt + G or Ctrl + K: Go To Navigator
      if ((e.altKey && (e.key === 'g' || e.key === 'G')) || (e.ctrlKey && (e.key === 'k' || e.key === 'K'))) {
        e.preventDefault();
        setIsGoToOpen((prev) => !prev);
        setIsHelpOpen(false);
        return;
      }

      // 2. Alt + H: Hotkey Cheat Sheet
      if (e.altKey && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        setIsHelpOpen((prev) => !prev);
        setIsGoToOpen(false);
        return;
      }

      // 3. Escape key closes open palette
      if (e.key === 'Escape') {
        setIsGoToOpen(false);
        setIsHelpOpen(false);
        return;
      }

      // 4. Function Hotkeys
      switch (e.key) {
        case 'F4': // Contra Voucher
          e.preventDefault();
          navigate('/vouchers?type=CONTRA');
          break;
        case 'F5': // Payment Voucher (Prevent browser reload)
          e.preventDefault();
          navigate('/vouchers?type=PAYMENT');
          break;
        case 'F6': // Receipt Voucher
          e.preventDefault();
          navigate('/vouchers?type=RECEIPT');
          break;
        case 'F7': // Journal Voucher
          e.preventDefault();
          navigate('/vouchers?type=JOURNAL');
          break;
        case 'F8': // Billing / POS
          e.preventDefault();
          navigate('/billing');
          break;
        case 'F9': // Purchases
          e.preventDefault();
          navigate('/purchases');
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate]);

  const filteredCommands = GO_TO_COMMANDS.filter((cmd) =>
    cmd.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    cmd.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <>
      {/* Floating Shortcut Pill Bottom Right */}
      <div
        onClick={() => setIsHelpOpen(true)}
        style={{
          position: 'fixed',
          bottom: '20px',
          right: '20px',
          backgroundColor: 'var(--navy-900)',
          color: '#ffffff',
          padding: '8px 14px',
          borderRadius: '30px',
          fontSize: '12px',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          boxShadow: '0 4px 15px rgba(0, 0, 0, 0.2)',
          cursor: 'pointer',
          zIndex: 9999,
          border: '1px solid rgba(255, 255, 255, 0.15)',
          userSelect: 'none'
        }}
      >
        <Keyboard size={15} />
        <span>Tally Prime Mode</span>
        <span
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.2)',
            padding: '2px 6px',
            borderRadius: '4px',
            fontSize: '10px'
          }}
        >
          Alt + G
        </span>
      </div>

      {/* Alt + G "Go To" Search Palette Modal */}
      {isGoToOpen && (
        <div
          className="erp-modal-overlay"
          onClick={() => setIsGoToOpen(false)}
          style={{ alignItems: 'flex-start', paddingTop: '80px' }}
        >
          <div
            className="erp-modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '600px', borderRadius: '12px', overflow: 'hidden' }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '16px 20px',
                borderBottom: '1px solid var(--navy-200)',
                backgroundColor: '#f8fafc'
              }}
            >
              <Search size={20} style={{ color: 'var(--primary)' }} />
              <input
                autoFocus
                type="text"
                placeholder="Go To: Type any report, screen, or transaction..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  border: 'none',
                  outline: 'none',
                  width: '100%',
                  fontSize: '16px',
                  backgroundColor: 'transparent',
                  fontWeight: 500,
                  color: 'var(--navy-900)'
                }}
              />
              <span
                style={{
                  fontSize: '11px',
                  color: 'var(--navy-400)',
                  backgroundColor: '#e2e8f0',
                  padding: '2px 6px',
                  borderRadius: '4px'
                }}
              >
                ESC
              </span>
            </div>

            <div style={{ maxHeight: '380px', overflowY: 'auto', padding: '8px' }}>
              {filteredCommands.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '30px', color: 'var(--navy-500)', fontSize: '13px' }}>
                  No matching module found.
                </div>
              ) : (
                filteredCommands.map((cmd, idx) => {
                  const Icon = cmd.icon;
                  return (
                    <div
                      key={idx}
                      onClick={() => {
                        navigate(cmd.path);
                        setIsGoToOpen(false);
                      }}
                      style={{
                        padding: '10px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        transition: 'background-color 0.1s ease',
                        fontSize: '13px'
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f1f5f9')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <Icon size={16} style={{ color: 'var(--primary)' }} />
                        <span style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{cmd.name}</span>
                      </div>
                      <span className="erp-badge erp-badge-blue">{cmd.category}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Alt + H Hotkey Cheat Sheet Modal */}
      {isHelpOpen && (
        <div
          className="erp-modal-overlay"
          onClick={() => setIsHelpOpen(false)}
        >
          <div
            className="erp-modal"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '520px' }}
          >
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Keyboard size={18} /> Tally Prime Hotkeys Quick Reference
              </h3>
              <button onClick={() => setIsHelpOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <div className="erp-modal-body">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span><strong>Alt + G</strong> or <strong>Ctrl + K</strong></span>
                  <span style={{ color: 'var(--navy-600)' }}>Go To Universal Navigator (Any Screen)</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span><kbd style={{ background: '#e2e8f0', padding: '2px 6px', borderRadius: '4px' }}>F4</kbd></span>
                  <span style={{ color: 'var(--navy-600)' }}>Contra Voucher Entry (Bank & Cash)</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span><kbd style={{ background: '#e2e8f0', padding: '2px 6px', borderRadius: '4px' }}>F5</kbd></span>
                  <span style={{ color: 'var(--navy-600)' }}>Payment Voucher Entry</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span><kbd style={{ background: '#e2e8f0', padding: '2px 6px', borderRadius: '4px' }}>F6</kbd></span>
                  <span style={{ color: 'var(--navy-600)' }}>Receipt Voucher Entry</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span><kbd style={{ background: '#e2e8f0', padding: '2px 6px', borderRadius: '4px' }}>F7</kbd></span>
                  <span style={{ color: 'var(--navy-600)' }}>Journal Voucher Entry</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span><kbd style={{ background: '#e2e8f0', padding: '2px 6px', borderRadius: '4px' }}>F8</kbd></span>
                  <span style={{ color: 'var(--navy-600)' }}>Sales Billing / POS Tax Invoice</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0' }}>
                  <span><kbd style={{ background: '#e2e8f0', padding: '2px 6px', borderRadius: '4px' }}>F9</kbd></span>
                  <span style={{ color: 'var(--navy-600)' }}>Purchase Inward / GRN</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}