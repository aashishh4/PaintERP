import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Phone,
  Mail,
  MapPin,
  RefreshCw,
  Clock,
  ShieldCheck,
  Scale,
  CreditCard,
  Edit3
} from 'lucide-react';
import {
  formatINR,
  formatCreditStatus
} from '../services/distributorAccountsFormatters.js';

/**
 * DistributorProfileHeader Component
 * Renders the top distributor identity header, legal/tax metadata, address,
 * status pills, credit terms summary, Back navigation button,
 * and authorized financial action triggers (Collect Payment & Manage Credit).
 *
 * @param {Object} props
 * @param {Object} props.distributor Distributor profile object from aging API
 * @param {boolean} [props.isLoading=false]
 * @param {Function} [props.onRefresh]
 * @param {Date} [props.lastRefreshedAt]
 * @param {Function} [props.onBack]
 * @param {Function} [props.onCollectPayment]
 * @param {Function} [props.onManageCredit]
 * @param {boolean} [props.canCollectPayment=false]
 * @param {boolean} [props.isCompanyAdmin=false]
 */
export default function DistributorProfileHeader({
  distributor,
  isLoading = false,
  onRefresh,
  lastRefreshedAt,
  onBack,
  onCollectPayment,
  onManageCredit,
  canCollectPayment = false,
  isCompanyAdmin = false
}) {
  const navigate = useNavigate();

  if (!distributor) return null;

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      navigate('/distributor-accounts');
    }
  };

  const creditMeta = formatCreditStatus(distributor.creditStatus);
  const addr = distributor.address || {};
  const fullAddress = [addr.street, addr.city, addr.state || distributor.stateName, addr.pincode]
    .filter(Boolean)
    .join(', ');

  return (
    <div style={{ marginBottom: '22px' }}>
      {/* Top Navigation & Action Row */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '14px',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <button
          onClick={handleBack}
          className="erp-btn erp-btn-secondary"
          style={{ padding: '7px 14px', fontSize: '13px' }}
        >
          <ArrowLeft size={15} />
          <span>Back to Distributor Accounts</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {lastRefreshedAt && (
            <div
              style={{
                fontSize: '11.5px',
                color: 'var(--navy-500)',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <Clock size={12} />
              <span>Updated: {lastRefreshedAt.toLocaleTimeString()}</span>
            </div>
          )}

          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={isLoading}
              className="erp-btn erp-btn-secondary"
              style={{ padding: '7px 14px', fontSize: '13px' }}
            >
              <RefreshCw size={14} className={isLoading ? 'erp-spin' : ''} />
              <span>Refresh</span>
            </button>
          )}

          {/* Action Trigger: Manage Credit Terms (Company Admin Only) */}
          {isCompanyAdmin && onManageCredit && (
            <button
              onClick={onManageCredit}
              className="erp-btn erp-btn-secondary"
              style={{ padding: '7px 14px', fontSize: '13px' }}
              title="Adjust sanctioned credit limit, period and status"
            >
              <Scale size={14} color="var(--primary)" />
              <span>Manage Credit</span>
            </button>
          )}

          {/* Action Trigger: Collect Payment (Company Admin & Staff) */}
          {canCollectPayment && onCollectPayment && (
            <button
              onClick={onCollectPayment}
              className="erp-btn erp-btn-gold"
              style={{ padding: '7px 16px', fontSize: '13px' }}
              title="Collect a payment receipt from this distributor"
            >
              <CreditCard size={14} />
              <span>Collect Payment</span>
            </button>
          )}
        </div>
      </div>

      {/* Profile Overview Card */}
      <div
        className="erp-card"
        style={{
          padding: '22px 26px',
          background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
          borderLeft: `4px solid ${creditMeta.color}`
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '18px'
          }}
        >
          {/* Identity & Legal Info */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h1
                style={{
                  fontSize: '22px',
                  fontWeight: 800,
                  color: 'var(--navy-900)',
                  margin: 0,
                  letterSpacing: '-0.3px'
                }}
              >
                {distributor.name}
              </h1>

              <span className={`erp-badge ${creditMeta.badgeClass}`}>
                {creditMeta.label}
              </span>

              <span
                className={`erp-badge ${
                  distributor.status === 'ACTIVE' ? 'erp-badge-green' : 'erp-badge-amber'
                }`}
              >
                {distributor.status || 'ACTIVE'}
              </span>

              <span className="erp-badge erp-badge-purple">
                DISTRIBUTOR
              </span>
            </div>

            {/* Trade Name */}
            {distributor.tradeName && distributor.tradeName !== distributor.name && (
              <div style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '3px', fontWeight: 500 }}>
                Trade Name: <strong>{distributor.tradeName}</strong>
              </div>
            )}

            {/* Contact & Tax Details */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                marginTop: '10px',
                fontSize: '12.5px',
                color: 'var(--navy-600)',
                flexWrap: 'wrap'
              }}
            >
              {/* GSTIN */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                <span style={{ color: 'var(--navy-500)', fontWeight: 600 }}>GSTIN:</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--navy-900)' }}>
                  {distributor.gstin || 'Unregistered'}
                </span>
                {distributor.stateCode && (
                  <span style={{ color: 'var(--navy-500)' }}>
                    ({distributor.stateName || 'State ' + distributor.stateCode})
                  </span>
                )}
              </div>

              {/* Phone */}
              {distributor.phone && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <Phone size={13} color="var(--navy-500)" />
                  <span>{distributor.phone}</span>
                </div>
              )}

              {/* Email */}
              {distributor.email && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <Mail size={13} color="var(--navy-500)" />
                  <span>{distributor.email}</span>
                </div>
              )}
            </div>

            {/* Address */}
            {fullAddress && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  marginTop: '8px',
                  fontSize: '12px',
                  color: 'var(--navy-500)'
                }}
              >
                <MapPin size={13} color="var(--navy-400)" />
                <span>{fullAddress}</span>
              </div>
            )}
          </div>

          {/* Quick Credit Terms Highlight Box */}
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-md)',
              padding: '12px 18px',
              minWidth: '220px',
              boxShadow: 'var(--shadow-sm)'
            }}
          >
            <div
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: 'var(--navy-500)',
                textTransform: 'uppercase',
                letterSpacing: '0.4px',
                marginBottom: '6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                <Scale size={13} color="var(--primary)" />
                <span>Credit Terms</span>
              </div>
              {isCompanyAdmin && onManageCredit && (
                <button
                  type="button"
                  onClick={onManageCredit}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--primary)',
                    cursor: 'pointer',
                    padding: 0,
                    fontSize: '11px',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '2px'
                  }}
                  title="Edit Terms"
                >
                  <Edit3 size={11} />
                  <span>Edit</span>
                </button>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '4px' }}>
              <span style={{ color: 'var(--navy-600)' }}>Sanctioned Limit:</span>
              <strong style={{ color: 'var(--navy-900)' }}>{formatINR(distributor.creditLimit)}</strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '4px' }}>
              <span style={{ color: 'var(--navy-600)' }}>Credit Period:</span>
              <strong style={{ color: 'var(--navy-900)' }}>{distributor.creditPeriodDays} days</strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
              <span style={{ color: 'var(--navy-600)' }}>Available Credit:</span>
              <strong style={{ color: '#16a34a' }}>{formatINR(distributor.creditLimitRemaining)}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
