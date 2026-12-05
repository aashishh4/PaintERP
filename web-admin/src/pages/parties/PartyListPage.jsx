import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Users,
  UserPlus,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Building,
  Phone,
  CreditCard,
  ArrowRight
} from 'lucide-react';
import { Link } from 'react-router-dom';

export default function PartyListPage() {
  const [parties, setParties] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    tradeName: '',
    partyType: 'DEALER',
    gstin: '',
    stateCode: '27',
    phone: '',
    email: '',
    creditLimit: 100000,
    street: '',
    city: '',
    pincode: ''
  });

  const partyTypes = [
    { key: '', label: 'All Parties' },
    { key: 'CUSTOMER', label: 'Retail Customers' },
    { key: 'DEALER', label: 'Authorized Dealers' },
    { key: 'DISTRIBUTOR', label: 'Distributors' },
    { key: 'CONTRACTOR', label: 'Painting Contractors' },
    { key: 'SUPPLIER', label: 'Suppliers / Vendors' }
  ];

  const fetchParties = async () => {
    setIsLoading(true);
    try {
      const params = {};
      if (selectedType) params.partyType = selectedType;
      if (searchTerm) params.search = searchTerm;

      const res = await api.get('/parties', { params });
      if (res.success && Array.isArray(res.data)) {
        setParties(res.data);
      }
    } catch (err) {
      console.error('Failed to load parties:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchParties();
  }, [selectedType]);

  const handleCreateParty = async (e) => {
    e.preventDefault();
    setMessage('');
    setError('');
    setIsSubmitting(true);

    try {
      const payload = {
        name: formData.name,
        tradeName: formData.tradeName || formData.name,
        partyType: formData.partyType,
        gstin: formData.gstin ? formData.gstin.trim() : undefined,
        stateCode: formData.stateCode,
        phone: formData.phone,
        email: formData.email,
        creditLimit: Number(formData.creditLimit) || 0,
        address: {
          street: formData.street,
          city: formData.city,
          pincode: formData.pincode
        }
      };

      const res = await api.post('/parties', payload);
      if (res.success) {
        setMessage(`Party "${formData.name}" added successfully!`);
        setIsModalOpen(false);
        fetchParties();
      }
    } catch (err) {
      setError(err.message || 'Failed to create party');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatINR = (val) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val || 0);

  return (
    <div>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)', margin: 0 }}>
            Customers, Dealers & Suppliers
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Manage GSTIN verified parties, contractor credit limits, and running outstanding balances
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="erp-btn erp-btn-primary"
        >
          <UserPlus size={16} /> Add New Business Party
        </button>
      </div>

      {message && (
        <div
          style={{
            padding: '12px 16px',
            backgroundColor: 'var(--success-bg)',
            color: 'var(--success)',
            borderRadius: 'var(--radius-md)',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px'
          }}
        >
          <CheckCircle2 size={16} />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div
          style={{
            padding: '12px 16px',
            backgroundColor: 'var(--danger-bg)',
            color: 'var(--danger)',
            borderRadius: 'var(--radius-md)',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px'
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div
        className="erp-card"
        style={{
          padding: '14px 20px',
          marginBottom: '20px',
          display: 'flex',
          gap: '14px',
          alignItems: 'center',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', gap: '8px', flex: 1, minWidth: '260px' }}>
          <input
            type="text"
            className="erp-input"
            placeholder="Search by party name, trade name, phone, or GSTIN..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <button onClick={fetchParties} className="erp-btn erp-btn-secondary">
            <Search size={16} /> Search
          </button>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <Filter size={16} color="var(--navy-500)" />
          <select
            className="erp-select"
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            style={{ width: 'auto' }}
          >
            {partyTypes.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Parties Table */}
      <div className="erp-table-container">
        <table className="erp-table">
          <thead>
            <tr>
              <th>Party Legal & Trade Name</th>
              <th>Type</th>
              <th>GSTIN & State</th>
              <th>Phone / Contact</th>
              <th>Credit Limit</th>
              <th>Outstanding Balance</th>
              <th>Ledger</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '30px', color: 'var(--navy-500)' }}>
                  Loading parties...
                </td>
              </tr>
            ) : parties.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                  No parties found. Click &quot;Add New Business Party&quot; to register customers or vendors.
                </td>
              </tr>
            ) : (
              parties.map((party) => (
                <tr key={party._id}>
                  <td>
                    <strong style={{ fontSize: '14px', color: 'var(--navy-900)' }}>{party.name}</strong>
                    {party.tradeName && party.tradeName !== party.name && (
                      <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>Trade: {party.tradeName}</div>
                    )}
                  </td>
                  <td>
                    <span
                      className={`erp-badge ${
                        party.partyType === 'SUPPLIER'
                          ? 'erp-badge-purple'
                          : party.partyType === 'DEALER'
                          ? 'erp-badge-blue'
                          : party.partyType === 'CONTRACTOR'
                          ? 'erp-badge-amber'
                          : 'erp-badge-green'
                      }`}
                    >
                      {party.partyType}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                      {party.gstin || 'Unregistered'}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                      {party.stateCode} - {party.stateName}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '13px' }}>
                      <Phone size={13} color="var(--navy-500)" />
                      <span>{party.phone || 'N/A'}</span>
                    </div>
                  </td>
                  <td>
                    {party.creditLimit > 0 ? (
                      <strong>{formatINR(party.creditLimit)}</strong>
                    ) : (
                      <span style={{ color: 'var(--navy-500)', fontSize: '12px' }}>No Limit</span>
                    )}
                  </td>
                  <td>
                    <strong
                      style={{
                        color:
                          party.outstandingBalance > 0
                            ? 'var(--primary)'
                            : party.outstandingBalance < 0
                            ? 'var(--danger)'
                            : 'var(--navy-900)'
                      }}
                    >
                      {formatINR(party.outstandingBalance)}
                    </strong>
                    <div style={{ fontSize: '10px', color: 'var(--navy-500)' }}>
                      {party.outstandingBalance > 0
                        ? 'Receivable'
                        : party.outstandingBalance < 0
                        ? 'Payable'
                        : 'Settled'}
                    </div>
                  </td>
                  <td>
                    <Link
                      to={`/ledger?partyId=${party._id}`}
                      className="erp-btn erp-btn-secondary"
                      style={{ fontSize: '11px', padding: '4px 8px' }}
                    >
                      Statement <ArrowRight size={12} />
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add Party Modal */}
      {isModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
            padding: '20px'
          }}
        >
          <div className="erp-card" style={{ width: '100%', maxWidth: '600px', backgroundColor: '#ffffff' }}>
            <div className="erp-card-header">
              <div className="erp-card-title">Add Business Party</div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '18px' }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateParty} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="erp-label">Legal Name *</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="e.g. Apex Hardware Stores"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="erp-label">Trade Name</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="e.g. Apex Paints"
                    value={formData.tradeName}
                    onChange={(e) => setFormData({ ...formData, tradeName: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="erp-label">Party Role *</label>
                  <select
                    className="erp-select"
                    value={formData.partyType}
                    onChange={(e) => setFormData({ ...formData, partyType: e.target.value })}
                  >
                    <option value="DEALER">Dealer / Retail Store</option>
                    <option value="CUSTOMER">Retail Consumer / Walk-in</option>
                    <option value="CONTRACTOR">Painting Contractor</option>
                    <option value="DISTRIBUTOR">Regional Distributor</option>
                    <option value="SUPPLIER">Raw Material / Paint Supplier</option>
                  </select>
                </div>
                <div>
                  <label className="erp-label">Credit Limit (₹)</label>
                  <input
                    type="number"
                    className="erp-input"
                    placeholder="100000"
                    value={formData.creditLimit}
                    onChange={(e) => setFormData({ ...formData, creditLimit: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="erp-label">GSTIN (Optional if unregistered)</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="e.g. 27AAACN5555P1Z1"
                    value={formData.gstin}
                    onChange={(e) => setFormData({ ...formData, gstin: e.target.value })}
                    maxLength={15}
                    style={{ textTransform: 'uppercase' }}
                  />
                </div>
                <div>
                  <label className="erp-label">State Code</label>
                  <select
                    className="erp-select"
                    value={formData.stateCode}
                    onChange={(e) => setFormData({ ...formData, stateCode: e.target.value })}
                  >
                    <option value="27">27 - Maharashtra</option>
                    <option value="24">24 - Gujarat</option>
                    <option value="07">07 - Delhi</option>
                    <option value="09">09 - Uttar Pradesh</option>
                    <option value="29">29 - Karnataka</option>
                    <option value="33">33 - Tamil Nadu</option>
                    <option value="19">19 - West Bengal</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="erp-label">Phone</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="9822001122"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className="erp-label">City</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="City name"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                <button
                  type="submit"
                  className="erp-btn erp-btn-primary"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Saving...' : 'Save Party Account'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="erp-btn erp-btn-secondary"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
