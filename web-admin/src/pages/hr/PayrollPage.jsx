import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  CreditCard,
  Calculator,
  Search,
  CheckCircle2,
  AlertCircle,
  FileText,
  Clock,
  CheckCheck,
  Building2,
  Coins
} from 'lucide-react';

export default function PayrollPage() {
  const currentMonthStr = new Date().toISOString().slice(0, 7); // e.g. "2026-11"
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);
  const [payrollEntries, setPayrollEntries] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [disbursingId, setDisbursingId] = useState(null);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const fetchPayroll = async () => {
    setIsLoading(true);
    try {
      const res = await api.get(`/payroll/entries?month=${selectedMonth}`);
      if (res.success && Array.isArray(res.data)) {
        setPayrollEntries(res.data);
      }
    } catch (err) {
      console.error('Failed to load payroll entries:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPayroll();
  }, [selectedMonth]);

  const handleGeneratePayroll = async () => {
    setIsGenerating(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post('/payroll/generate', { month: selectedMonth });
      if (res.success) {
        setMessage(`Monthly payroll calculated for ${selectedMonth}!`);
        fetchPayroll();
      } else {
        setError(res.message || 'Failed to generate payroll');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Payroll generation error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDisburseSalary = async (entryId) => {
    setDisbursingId(entryId);
    setMessage('');
    setError('');

    try {
      const res = await api.post(`/payroll/entries/${entryId}/disburse`, {
        paymentMode: 'BANK_TRANSFER'
      });
      if (res.success) {
        setMessage(`Salary disbursed to ${res.data?.employeeName} and double-entry voucher posted!`);
        fetchPayroll();
      } else {
        setError(res.message || 'Failed to disburse salary');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Disbursement error');
    } finally {
      setDisbursingId(null);
    }
  };

  const totalGross = payrollEntries.reduce((sum, p) => sum + (p.grossSalary || 0), 0);
  const totalNet = payrollEntries.reduce((sum, p) => sum + (p.netSalary || 0), 0);
  const totalDeductions = payrollEntries.reduce((sum, p) => sum + (p.deductions || 0), 0);

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '24px'
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)' }}>
            Payroll Engine & Monthly Pay Slips
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Automated attendance calculation, overtime pay, statutory deductions and double-entry salary voucher posting
          </p>
        </div>

        {/* Month Selector & Generate Button */}
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="erp-input"
            style={{ width: '160px' }}
          />
          <button
            onClick={handleGeneratePayroll}
            disabled={isGenerating}
            className="erp-btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            <Calculator size={16} />
            {isGenerating ? 'Calculating...' : 'Calculate Monthly Payroll'}
          </button>
        </div>
      </div>

      {message && (
        <div className="erp-alert erp-alert-success" style={{ marginBottom: '16px' }}>
          <CheckCircle2 size={16} /> {message}
        </div>
      )}
      {error && (
        <div className="erp-alert erp-alert-error" style={{ marginBottom: '16px' }}>
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '16px',
          marginBottom: '24px'
        }}
      >
        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '12px', color: 'var(--navy-500)', fontWeight: 600 }}>
            STAFF COVERED
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--navy-900)', marginTop: '4px' }}>
            {payrollEntries.length} Employees
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Month: {selectedMonth}
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '12px', color: 'var(--navy-500)', fontWeight: 600 }}>
            GROSS SALARY COMMITMENT
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--navy-900)', marginTop: '4px' }}>
            ₹{totalGross.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Statutory Deductions: ₹{totalDeductions.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px', border: '2px solid var(--primary)' }}>
          <div style={{ fontSize: '12px', color: 'var(--primary)', fontWeight: 700 }}>
            NET PAYABLE SALARIES
          </div>
          <div style={{ fontSize: '24px', fontWeight: 900, color: 'var(--navy-900)', marginTop: '4px' }}>
            ₹{totalNet.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Direct bank transfer disbursement
          </div>
        </div>
      </div>

      {/* Payroll Table */}
      <div className="erp-card" style={{ padding: '20px' }}>
        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            Loading payroll for {selectedMonth}...
          </div>
        ) : payrollEntries.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            <Coins size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <p>
              No payroll calculated for {selectedMonth} yet. Click "Calculate Monthly Payroll" to compute wages.
            </p>
          </div>
        ) : (
          <div className="erp-table-container">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Employee</th>
                  <th style={{ textAlign: 'right' }}>Base Pay</th>
                  <th style={{ textAlign: 'right' }}>Days Present</th>
                  <th style={{ textAlign: 'right' }}>Overtime</th>
                  <th style={{ textAlign: 'right' }}>Deductions</th>
                  <th style={{ textAlign: 'right' }}>Net Salary</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {payrollEntries.map((p) => {
                  const isPaid = p.paymentStatus === 'PAID';
                  return (
                    <tr key={p._id}>
                      <td style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{p.employeeCode}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.employeeName}</div>
                        <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                          Bank A/C: •••• {p.employeeId?.bankDetails?.accountNumber?.slice(-4) || 'Cash'}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>₹{p.baseSalary?.toFixed(2)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>{p.presentDays} days</td>
                      <td style={{ textAlign: 'right', color: '#059669' }}>
                        {p.overtimePay > 0 ? `+₹${p.overtimePay.toFixed(2)}` : '-'}
                      </td>
                      <td style={{ textAlign: 'right', color: '#dc2626' }}>
                        {p.deductions > 0 ? `-₹${p.deductions.toFixed(2)}` : '-'}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--navy-900)' }}>
                        ₹{p.netSalary?.toFixed(2)}
                      </td>
                      <td>
                        {isPaid ? (
                          <span className="erp-badge erp-badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <CheckCheck size={12} /> PAID
                          </span>
                        ) : (
                          <span className="erp-badge erp-badge-purple">
                            APPROVED
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {!isPaid && (
                          <button
                            onClick={() => handleDisburseSalary(p._id)}
                            disabled={disbursingId === p._id}
                            className="erp-btn-primary"
                            style={{
                              padding: '4px 10px',
                              fontSize: '11px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            <CreditCard size={12} />
                            {disbursingId === p._id ? 'Disbursing...' : 'Disburse & Post'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}