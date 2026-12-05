import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Users,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Phone,
  Mail,
  MapPin,
  Calendar,
  Building2,
  ArrowRight,
  TrendingUp,
  MessageSquare,
  Home
} from 'lucide-react';

export default function CrmLeadsPage() {
  const [leads, setLeads] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [salesmen, setSalesmen] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [stageFilter, setStageFilter] = useState('');

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isFollowUpOpen, setIsFollowUpOpen] = useState(false);
  const [isSiteVisitOpen, setIsSiteVisitOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Create form
  const [formData, setFormData] = useState({
    name: '',
    businessName: '',
    phone: '',
    email: '',
    estimatedValue: 25000,
    address: { street: '', city: 'Mumbai', state: 'Maharashtra', pincode: '' }
  });

  // Follow-up form
  const [followUpForm, setFollowUpForm] = useState({
    type: 'CALL',
    notes: 'Called regarding exterior paint requirements for 3-bhk project',
    nextFollowUpDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
  });

  // Site visit form
  const [siteVisitForm, setSiteVisitForm] = useState({
    siteAddress: '',
    carpetAreaSqFt: 1800,
    paintTypeNeeded: 'Exterior Weatherproof + Luxury Interior Emulsion',
    recommendedShades: 'Morning Mist Blue, Off White Pearl, Royal Terracotta',
    visitNotes: 'Customer requested inspection of terrace leakage & crack filling primer'
  });

  const fetchLeads = async () => {
    setIsLoading(true);
    try {
      const params = {};
      if (stageFilter) params.stage = stageFilter;
      if (searchTerm) params.search = searchTerm;

      const res = await api.get('/crm/leads', { params });
      if (res.success && Array.isArray(res.data)) {
        setLeads(res.data);
      }
    } catch (err) {
      console.error('Failed to load CRM leads:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchMetrics = async () => {
    try {
      const res = await api.get('/crm/metrics');
      if (res.success) {
        setMetrics(res.data);
      }
    } catch (err) {
      console.error('Failed to load metrics:', err);
    }
  };

  const fetchUsers = async () => {
    try {
      const res = await api.get('/auth/staff');
      if (res.success && Array.isArray(res.data)) {
        setSalesmen(res.data);
      }
    } catch (err) {
      console.error('Failed to load salesmen:', err);
    }
  };

  useEffect(() => {
    fetchLeads();
    fetchMetrics();
    fetchUsers();
  }, [stageFilter]);

  const handleCreateLead = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post('/crm/leads', formData);
      if (res.success) {
        setMessage(`Lead ${res.data?.name} created successfully!`);
        setIsCreateOpen(false);
        setFormData({
          name: '',
          businessName: '',
          phone: '',
          email: '',
          estimatedValue: 25000,
          address: { street: '', city: 'Mumbai', state: 'Maharashtra', pincode: '' }
        });
        fetchLeads();
        fetchMetrics();
      } else {
        setError(res.message || 'Failed to create lead');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveFollowUp = async (e) => {
    e.preventDefault();
    if (!selectedLead) return;
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post(`/crm/leads/${selectedLead._id}/follow-ups`, followUpForm);
      if (res.success) {
        setMessage('Follow-up interaction logged!');
        setIsFollowUpOpen(false);
        setSelectedLead(null);
        fetchLeads();
        fetchMetrics();
      } else {
        setError(res.message || 'Failed to log follow-up');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Error logging follow-up');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveSiteVisit = async (e) => {
    e.preventDefault();
    if (!selectedLead) return;
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const shades = siteVisitForm.recommendedShades
        ? siteVisitForm.recommendedShades.split(',').map((s) => s.trim())
        : [];

      const res = await api.post(`/crm/leads/${selectedLead._id}/site-visit`, {
        ...siteVisitForm,
        recommendedShades: shades
      });
      if (res.success) {
        setMessage('Site visit and shade consultation report saved!');
        setIsSiteVisitOpen(false);
        setSelectedLead(null);
        fetchLeads();
        fetchMetrics();
      } else {
        setError(res.message || 'Failed to save site visit');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Error saving site visit');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConvertLead = async (leadId) => {
    if (!window.confirm('Convert this lead into a registered Customer Party and create ledger?')) return;
    setMessage('');
    setError('');

    try {
      const res = await api.post(`/crm/leads/${leadId}/convert`, { creditLimit: 50000 });
      if (res.success) {
        setMessage('Lead successfully converted to Customer Party with accounts ledger created!');
        fetchLeads();
        fetchMetrics();
      } else {
        setError(res.message || 'Failed to convert lead');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Conversion error');
    }
  };

  const handleStageChange = async (leadId, newStage) => {
    try {
      const res = await api.patch(`/crm/leads/${leadId}/stage`, { stage: newStage });
      if (res.success) {
        fetchLeads();
        fetchMetrics();
      }
    } catch (err) {
      console.error('Stage change error:', err);
    }
  };

  const filteredLeads = leads.filter(
    (l) =>
      l.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      l.phone?.includes(searchTerm) ||
      l.businessName?.toLowerCase().includes(searchTerm.toLowerCase())
  );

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
            CRM & Sales Pipeline Management
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Paint contractor leads, shade consultation site visits, follow-up logs and 1-click customer party onboarding
          </p>
        </div>
        <button
          onClick={() => setIsCreateOpen(true)}
          className="erp-btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <Plus size={16} /> New Paint Lead
        </button>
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
            TOTAL DEALS IN PIPELINE
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--navy-900)', marginTop: '4px' }}>
            {metrics?.totalLeads || 0} Inquiries
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Active prospect database
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '12px', color: 'var(--primary)', fontWeight: 600 }}>
            TOTAL PIPELINE VALUE
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--primary)', marginTop: '4px' }}>
            ₹{metrics?.totalPipelineValue?.toLocaleString('en-IN') || 0}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Estimated paint supply value
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '12px', color: '#059669', fontWeight: 600 }}>
            WON & CONVERTED REVENUE
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#059669', marginTop: '4px' }}>
            ₹{metrics?.totalWonValue?.toLocaleString('en-IN') || 0}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Successfully closed deals
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="erp-card" style={{ padding: '16px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--navy-400)'
              }}
            />
            <input
              type="text"
              placeholder="Search lead by name, phone, or contractor firm..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="erp-input"
              style={{ paddingLeft: '36px', width: '100%' }}
            />
          </div>

          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="erp-input"
            style={{ width: '180px' }}
          >
            <option value="">All Stages</option>
            <option value="NEW">New Inquiries</option>
            <option value="CONTACTED">Contacted</option>
            <option value="SITE_VISIT">Site Visit Scheduled</option>
            <option value="PROPOSAL">Quotation Sent</option>
            <option value="NEGOTIATION">In Negotiation</option>
            <option value="WON">Won (Customer)</option>
            <option value="LOST">Lost</option>
          </select>
        </div>
      </div>

      {/* Leads Table */}
      <div className="erp-card" style={{ padding: '20px' }}>
        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            Loading leads...
          </div>
        ) : filteredLeads.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            <Users size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <p>No leads found. Click "New Paint Lead" to start building your sales pipeline.</p>
          </div>
        ) : (
          <div className="erp-table-container">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Lead Contact</th>
                  <th>Contractor / Firm</th>
                  <th>Stage</th>
                  <th style={{ textAlign: 'right' }}>Est. Deal Value</th>
                  <th>Site Visit</th>
                  <th>Follow-ups</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredLeads.map((lead) => {
                  const isWon = lead.stage === 'WON';

                  let badgeColor = 'erp-badge-blue';
                  if (lead.stage === 'WON') badgeColor = 'erp-badge-green';
                  if (lead.stage === 'LOST') badgeColor = 'erp-badge-red';
                  if (lead.stage === 'SITE_VISIT') badgeColor = 'erp-badge-purple';

                  return (
                    <tr key={lead._id}>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{lead.name}</div>
                        <div style={{ fontSize: '11px', color: 'var(--navy-500)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Phone size={11} /> {lead.phone}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{lead.businessName || 'Individual House Owner'}</div>
                        <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                          {lead.address?.city || 'Local'}
                        </div>
                      </td>
                      <td>
                        <select
                          value={lead.stage}
                          onChange={(e) => handleStageChange(lead._id, e.target.value)}
                          className={`erp-badge ${badgeColor}`}
                          style={{ border: 'none', cursor: 'pointer', outline: 'none' }}
                        >
                          <option value="NEW">NEW</option>
                          <option value="CONTACTED">CONTACTED</option>
                          <option value="SITE_VISIT">SITE VISIT</option>
                          <option value="PROPOSAL">PROPOSAL</option>
                          <option value="NEGOTIATION">NEGOTIATION</option>
                          <option value="WON">WON</option>
                          <option value="LOST">LOST</option>
                        </select>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--navy-900)' }}>
                        ₹{lead.estimatedValue?.toLocaleString('en-IN')}
                      </td>
                      <td>
                        {lead.siteVisitDetails?.carpetAreaSqFt > 0 ? (
                          <div style={{ fontSize: '12px' }}>
                            <div>{lead.siteVisitDetails.carpetAreaSqFt} sq.ft</div>
                            <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                              {lead.siteVisitDetails.paintTypeNeeded}
                            </div>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setSelectedLead(lead);
                              setIsSiteVisitOpen(true);
                            }}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: 'var(--primary)',
                              fontSize: '11px',
                              cursor: 'pointer',
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            <Home size={12} /> Schedule Visit
                          </button>
                        )}
                      </td>
                      <td>
                        <button
                          onClick={() => {
                            setSelectedLead(lead);
                            setIsFollowUpOpen(true);
                          }}
                          className="erp-btn-secondary"
                          style={{
                            padding: '3px 8px',
                            fontSize: '11px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <MessageSquare size={12} /> ({lead.followUps?.length || 0}) Log
                        </button>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {!isWon && (
                          <button
                            onClick={() => handleConvertLead(lead._id)}
                            className="erp-btn-primary"
                            style={{
                              padding: '4px 10px',
                              fontSize: '11px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            <Building2 size={12} /> Convert to Customer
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

      {/* Modal: Create Lead */}
      {isCreateOpen && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '550px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Add New Paint Deal / Lead</h3>
              <button onClick={() => setIsCreateOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateLead} className="erp-modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label className="erp-label">Contact Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ramesh Patel"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Contractor / Firm Name</label>
                  <input
                    type="text"
                    placeholder="Patel Paint Services"
                    value={formData.businessName}
                    onChange={(e) => setFormData({ ...formData, businessName: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label className="erp-label">Phone Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="98XXXXXXXX"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Estimated Deal Value (₹)</label>
                  <input
                    type="number"
                    value={formData.estimatedValue}
                    onChange={(e) => setFormData({ ...formData, estimatedValue: Number(e.target.value) })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: '12px', marginBottom: '18px' }}>
                <div>
                  <label className="erp-label">City / Area</label>
                  <input
                    type="text"
                    value={formData.address.city}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        address: { ...formData.address, city: e.target.value }
                      })
                    }
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Email (Optional)</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="erp-btn-primary"
                >
                  {isSubmitting ? 'Saving...' : 'Create Lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Follow-up Log */}
      {isFollowUpOpen && selectedLead && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '500px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>
                Log Follow-up for {selectedLead.name}
              </h3>
              <button onClick={() => setIsFollowUpOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleSaveFollowUp} className="erp-modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label className="erp-label">Channel *</label>
                  <select
                    value={followUpForm.type}
                    onChange={(e) => setFollowUpForm({ ...followUpForm, type: e.target.value })}
                    className="erp-input"
                  >
                    <option value="CALL">Phone Call</option>
                    <option value="WHATSAPP">WhatsApp Message</option>
                    <option value="VISIT">In-Person Visit</option>
                    <option value="EMAIL">Email</option>
                  </select>
                </div>
                <div>
                  <label className="erp-label">Next Follow-up Date</label>
                  <input
                    type="date"
                    value={followUpForm.nextFollowUpDate}
                    onChange={(e) => setFollowUpForm({ ...followUpForm, nextFollowUpDate: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ marginBottom: '18px' }}>
                <label className="erp-label">Discussion Notes *</label>
                <textarea
                  rows="3"
                  required
                  value={followUpForm.notes}
                  onChange={(e) => setFollowUpForm({ ...followUpForm, notes: e.target.value })}
                  className="erp-input"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setIsFollowUpOpen(false)}
                  className="erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="erp-btn-primary"
                >
                  {isSubmitting ? 'Saving...' : 'Record Interaction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Site Visit Report */}
      {isSiteVisitOpen && selectedLead && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '550px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>
                Site Visit & Shade Consultation for {selectedLead.name}
              </h3>
              <button onClick={() => setIsSiteVisitOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleSaveSiteVisit} className="erp-modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label className="erp-label">Site Address / Landmark</label>
                  <input
                    type="text"
                    placeholder="e.g. Blue Ridge Tower A, Flat 802"
                    value={siteVisitForm.siteAddress}
                    onChange={(e) => setSiteVisitForm({ ...siteVisitForm, siteAddress: e.target.value })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Carpet Area (Sq.Ft)</label>
                  <input
                    type="number"
                    value={siteVisitForm.carpetAreaSqFt}
                    onChange={(e) => setSiteVisitForm({ ...siteVisitForm, carpetAreaSqFt: Number(e.target.value) })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label className="erp-label">Paint Type / Scope</label>
                <input
                  type="text"
                  value={siteVisitForm.paintTypeNeeded}
                  onChange={(e) => setSiteVisitForm({ ...siteVisitForm, paintTypeNeeded: e.target.value })}
                  className="erp-input"
                />
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label className="erp-label">Recommended Shades (comma separated)</label>
                <input
                  type="text"
                  value={siteVisitForm.recommendedShades}
                  onChange={(e) => setSiteVisitForm({ ...siteVisitForm, recommendedShades: e.target.value })}
                  className="erp-input"
                />
              </div>

              <div style={{ marginBottom: '18px' }}>
                <label className="erp-label">Site Inspection Notes</label>
                <textarea
                  rows="3"
                  value={siteVisitForm.visitNotes}
                  onChange={(e) => setSiteVisitForm({ ...siteVisitForm, visitNotes: e.target.value })}
                  className="erp-input"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setIsSiteVisitOpen(false)}
                  className="erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="erp-btn-primary"
                >
                  {isSubmitting ? 'Saving...' : 'Save Site Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}