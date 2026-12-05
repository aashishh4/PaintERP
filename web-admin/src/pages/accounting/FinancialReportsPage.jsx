import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  BarChart3,
  Scale,
  TrendingUp,
  FileSpreadsheet,
  Calendar,
  Printer,
  RefreshCw,
  Loader2,
  CheckCircle,
  AlertCircle
} from 'lucide-react';

export default function FinancialReportsPage() {
  const [activeTab, setActiveTab] = useState('trial-balance');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  // Data states
  const [trialBalanceData, setTrialBalanceData] = useState(null);
  const [pnlData, setPnlData] = useState(null);
  const [balanceSheetData, setBalanceSheetData] = useState(null);
  const [dayBookData, setDayBookData] = useState([]);
  const [dayBookDate, setDayBookDate] = useState(new Date().toISOString().split('T')[0]);

  useEffect(() => {
    fetchActiveReport();
  }, [activeTab, dayBookDate]);

  const fetchActiveReport = async () => {
    setIsLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('erp_token');
      const headers = { Authorization: `Bearer ${token}` };

      if (activeTab === 'trial-balance') {
        const res = await axios.get('/api/v1/accounting/reports/trial-balance', { headers });
        setTrialBalanceData(res.data.data);
      } else if (activeTab === 'profit-loss') {
        const res = await axios.get('/api/v1/accounting/reports/profit-loss', { headers });
        setPnlData(res.data.data);
      } else if (activeTab === 'balance-sheet') {
        const res = await axios.get('/api/v1/accounting/reports/balance-sheet', { headers });
        setBalanceSheetData(res.data.data);
      } else if (activeTab === 'day-book') {
        const res = await axios.get('/api/v1/accounting/reports/day-book', {
          params: { date: dayBookDate },
          headers
        });
        setDayBookData(res.data.data || []);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch financial report');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="erp-page-container">
      {/* Header */}
      <div className="erp-page-header">
        <div>
          <h1 className="erp-page-title">Financial Statements & Accounting Reports</h1>
          <p className="erp-page-subtitle">
            Statutory financial reports derived from real posted double-entry accounting transactions
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="erp-btn erp-btn-secondary" onClick={fetchActiveReport}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button className="erp-btn erp-btn-primary" onClick={handlePrint}>
            <Printer size={15} /> Print Report
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', borderBottom: '1px solid var(--border)', paddingBottom: '12px' }}>
        {[
          { id: 'trial-balance', label: 'Trial Balance', icon: Scale },
          { id: 'profit-loss', label: 'Profit & Loss Account', icon: TrendingUp },
          { id: 'balance-sheet', label: 'Balance Sheet', icon: FileSpreadsheet },
          { id: 'day-book', label: 'Day Book (Daily Feed)', icon: Calendar }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              className={`erp-btn ${isActive ? 'erp-btn-primary' : 'erp-btn-secondary'}`}
              style={{ fontSize: '13px', padding: '8px 16px', display: 'flex', alignItems: 'center', gap: '6px' }}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={16} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div style={{ padding: '12px 16px', backgroundColor: 'var(--red-50)', color: 'var(--red-700)', borderRadius: '8px', marginBottom: '16px' }}>
          {error}
        </div>
      )}

      {/* Tab 1: Trial Balance */}
      {activeTab === 'trial-balance' && (
        <div className="erp-card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--navy-900)' }}>
              Trial Balance Statement
            </h2>
            {trialBalanceData && (
              <span
                className={`erp-badge ${trialBalanceData.isBalanced ? 'erp-badge-green' : 'erp-badge-red'}`}
                style={{ fontSize: '12px', padding: '4px 10px' }}
              >
                {trialBalanceData.isBalanced ? '✓ Dr == Cr Perfectly Balanced' : '⚠ Discrepancy Detected'}
              </span>
            )}
          </div>

          {isLoading ? (
            <div style={{ padding: '40px', textAlign: 'center', color: 'var(--navy-500)' }}>
              <Loader2 className="erp-spinner" size={32} style={{ margin: '0 auto 12px' }} />
              Calculating Trial Balance from ledger entries...
            </div>
          ) : !trialBalanceData || trialBalanceData.rows.length === 0 ? (
            <div style={{ padding: '36px', textAlign: 'center', color: 'var(--navy-500)' }}>
              No accounting transactions posted yet.
            </div>
          ) : (
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Particulars (Account Ledger)</th>
                  <th>Classification Group</th>
                  <th>Nature</th>
                  <th style={{ textAlign: 'right', width: '180px' }}>Debit (₹)</th>
                  <th style={{ textAlign: 'right', width: '180px' }}>Credit (₹)</th>
                </tr>
              </thead>
              <tbody>
                {trialBalanceData.rows.map((row, idx) => (
                  <tr key={idx}>
                    <td style={{ fontWeight: 700, color: 'var(--navy-900)' }}>{row.ledgerName}</td>
                    <td style={{ color: 'var(--navy-700)', fontSize: '13px' }}>{row.groupName}</td>
                    <td>
                      <span className="erp-badge" style={{ fontSize: '10px' }}>{row.nature}</span>
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600, color: row.debit > 0 ? 'var(--blue-700)' : 'var(--navy-400)' }}>
                      {row.debit > 0 ? `₹${row.debit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600, color: row.credit > 0 ? 'var(--purple-700)' : 'var(--navy-400)' }}>
                      {row.credit > 0 ? `₹${row.credit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '—'}
                    </td>
                  </tr>
                ))}
                {/* Grand Total Row */}
                <tr style={{ backgroundColor: 'var(--navy-50)', fontWeight: 800, borderTop: '2px solid var(--navy-900)', borderBottom: '2px solid var(--navy-900)' }}>
                  <td colSpan={3} style={{ fontSize: '14px', color: 'var(--navy-900)' }}>
                    GRAND TOTAL
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '15px', color: 'var(--blue-800)' }}>
                    ₹{trialBalanceData.grandTotalDebit?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '15px', color: 'var(--purple-800)' }}>
                    ₹{trialBalanceData.grandTotalCredit?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Tab 2: Profit & Loss */}
      {activeTab === 'profit-loss' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
          {/* Trading & Gross Profit */}
          <div className="erp-card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '14px', color: 'var(--navy-900)' }}>
              Trading Account
            </h3>
            {isLoading ? (
              <div style={{ padding: '30px', textAlign: 'center' }}><Loader2 className="erp-spinner" /></div>
            ) : pnlData ? (
              <div>
                <div style={{ marginBottom: '16px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--navy-700)', marginBottom: '6px' }}>Sales Accounts</div>
                  {pnlData.tradingAccount.sales.items.map((item, idx) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: '13px' }}>
                      <span>{item.name}</span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                  ))}
                  <div style={{ borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', fontWeight: 700, paddingTop: '4px', marginTop: '4px' }}>
                    <span>Total Sales</span>
                    <span style={{ fontFamily: 'monospace', color: 'var(--green-700)' }}>₹{pnlData.tradingAccount.sales.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>

                <div style={{ marginBottom: '16px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--navy-700)', marginBottom: '6px' }}>Purchase Accounts</div>
                  {pnlData.tradingAccount.purchases.items.map((item, idx) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: '13px' }}>
                      <span>{item.name}</span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                  ))}
                  <div style={{ borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', fontWeight: 700, paddingTop: '4px', marginTop: '4px' }}>
                    <span>Total Purchases</span>
                    <span style={{ fontFamily: 'monospace', color: 'var(--red-700)' }}>₹{pnlData.tradingAccount.purchases.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>

                <div style={{ padding: '12px', backgroundColor: 'var(--navy-50)', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '15px' }}>
                  <span>GROSS PROFIT / (LOSS)</span>
                  <span style={{ fontFamily: 'monospace', color: pnlData.tradingAccount.grossProfit >= 0 ? 'var(--green-700)' : 'var(--red-700)' }}>
                    ₹{pnlData.tradingAccount.grossProfit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {/* Indirect & Net Profit */}
          <div className="erp-card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '14px', color: 'var(--navy-900)' }}>
              Profit & Loss (Net Profit)
            </h3>
            {isLoading ? (
              <div style={{ padding: '30px', textAlign: 'center' }}><Loader2 className="erp-spinner" /></div>
            ) : pnlData ? (
              <div>
                <div style={{ marginBottom: '16px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--navy-700)', marginBottom: '6px' }}>Indirect Expenses</div>
                  {pnlData.pnlAccount.indirectExpenses.items.length === 0 ? (
                    <div style={{ fontSize: '12px', color: 'var(--navy-400)' }}>No indirect expenses recorded</div>
                  ) : (
                    pnlData.pnlAccount.indirectExpenses.items.map((item, idx) => (
                      <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: '13px' }}>
                        <span>{item.name}</span>
                        <span style={{ fontFamily: 'monospace' }}>₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                      </div>
                    ))
                  )}
                  <div style={{ borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', fontWeight: 700, paddingTop: '4px', marginTop: '4px' }}>
                    <span>Total Expenses</span>
                    <span style={{ fontFamily: 'monospace', color: 'var(--red-700)' }}>₹{pnlData.pnlAccount.indirectExpenses.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>

                <div style={{ marginBottom: '16px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--navy-700)', marginBottom: '6px' }}>Indirect Incomes</div>
                  {pnlData.pnlAccount.indirectIncomes.items.length === 0 ? (
                    <div style={{ fontSize: '12px', color: 'var(--navy-400)' }}>No indirect incomes recorded</div>
                  ) : (
                    pnlData.pnlAccount.indirectIncomes.items.map((item, idx) => (
                      <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: '13px' }}>
                        <span>{item.name}</span>
                        <span style={{ fontFamily: 'monospace' }}>₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                      </div>
                    ))
                  )}
                  <div style={{ borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', fontWeight: 700, paddingTop: '4px', marginTop: '4px' }}>
                    <span>Total Incomes</span>
                    <span style={{ fontFamily: 'monospace', color: 'var(--green-700)' }}>₹{pnlData.pnlAccount.indirectIncomes.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>

                <div style={{ padding: '12px', backgroundColor: 'var(--navy-50)', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '15px' }}>
                  <span>NET PROFIT / (LOSS)</span>
                  <span style={{ fontFamily: 'monospace', color: pnlData.pnlAccount.netProfit >= 0 ? 'var(--green-700)' : 'var(--red-700)' }}>
                    ₹{pnlData.pnlAccount.netProfit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Tab 3: Balance Sheet */}
      {activeTab === 'balance-sheet' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
          {/* Liabilities */}
          <div className="erp-card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '14px', color: 'var(--navy-900)' }}>
              Liabilities & Capital
            </h3>
            {isLoading ? (
              <div style={{ padding: '30px', textAlign: 'center' }}><Loader2 className="erp-spinner" /></div>
            ) : balanceSheetData ? (
              <div>
                {balanceSheetData.liabilities.items.map((it, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: '13px', borderBottom: '1px solid var(--slate-100)' }}>
                    <div>
                      <div style={{ fontWeight: 600 }}>{it.name}</div>
                      <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>{it.group}</div>
                    </div>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>₹{it.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                ))}
                <div style={{ marginTop: '16px', padding: '12px', backgroundColor: 'var(--navy-50)', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                  <span>TOTAL LIABILITIES</span>
                  <span style={{ fontFamily: 'monospace', color: 'var(--purple-800)' }}>₹{balanceSheetData.liabilities.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
              </div>
            ) : null}
          </div>

          {/* Assets */}
          <div className="erp-card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '14px', color: 'var(--navy-900)' }}>
              Assets & Receivables
            </h3>
            {isLoading ? (
              <div style={{ padding: '30px', textAlign: 'center' }}><Loader2 className="erp-spinner" /></div>
            ) : balanceSheetData ? (
              <div>
                {balanceSheetData.assets.items.map((it, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: '13px', borderBottom: '1px solid var(--slate-100)' }}>
                    <div>
                      <div style={{ fontWeight: 600 }}>{it.name}</div>
                      <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>{it.group}</div>
                    </div>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>₹{it.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                ))}
                <div style={{ marginTop: '16px', padding: '12px', backgroundColor: 'var(--navy-50)', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                  <span>TOTAL ASSETS</span>
                  <span style={{ fontFamily: 'monospace', color: 'var(--blue-800)' }}>₹{balanceSheetData.assets.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Tab 4: Day Book */}
      {activeTab === 'day-book' && (
        <div className="erp-card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0, color: 'var(--navy-900)' }}>
              Day Book Journal Feed
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '13px', fontWeight: 600 }}>Select Date:</span>
              <input
                type="date"
                className="erp-input"
                style={{ width: '160px' }}
                value={dayBookDate}
                onChange={(e) => setDayBookDate(e.target.value)}
              />
            </div>
          </div>

          {isLoading ? (
            <div style={{ padding: '40px', textAlign: 'center' }}><Loader2 className="erp-spinner" /></div>
          ) : dayBookData.length === 0 ? (
            <div style={{ padding: '36px', textAlign: 'center', color: 'var(--navy-500)' }}>
              No transactions posted on {dayBookDate}.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {dayBookData.map((v) => (
                <div key={v._id} style={{ border: '1px solid var(--border)', borderRadius: '8px', padding: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="erp-badge erp-badge-blue">{v.voucherType}</span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: '14px' }}>{v.voucherNumber}</span>
                    </div>
                    <span style={{ fontWeight: 800, fontFamily: 'monospace', fontSize: '15px' }}>
                      ₹{v.totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--navy-600)', marginBottom: '8px' }}>
                    {v.narration || 'Voucher entry'}
                  </div>
                  <div style={{ backgroundColor: 'var(--navy-50)', borderRadius: '6px', padding: '8px 12px' }}>
                    {v.entries?.map((en, eIdx) => (
                      <div key={eIdx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', padding: '2px 0' }}>
                        <span>
                          <strong style={{ color: en.entryType === 'DR' ? 'var(--blue-700)' : 'var(--purple-700)' }}>
                            {en.entryType}:
                          </strong>{' '}
                          {en.ledgerId?.name || 'Account'}
                        </span>
                        <span style={{ fontFamily: 'monospace' }}>₹{en.amount.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
