import React from 'react';
import { Sparkles, Layers, ShieldCheck, ArrowRight } from 'lucide-react';

export default function ModulePlaceholderPage({
  title,
  subtitle,
  phaseNumber,
  phaseName,
  features = []
}) {
  return (
    <div>
      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
          <span className="erp-badge erp-badge-blue">Phase {phaseNumber}: {phaseName}</span>
        </div>
        <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)', margin: 0 }}>
          {title}
        </h1>
        <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
          {subtitle}
        </p>
      </div>

      <div className="erp-card" style={{ marginBottom: '24px', borderColor: 'var(--primary-border)', backgroundColor: '#ffffff' }}>
        <div className="erp-card-header">
          <div className="erp-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Layers size={18} color="var(--primary)" />
            <span>Planned Functional Architecture & Workflows</span>
          </div>
          <span className="erp-badge erp-badge-green">Blueprint Prepared</span>
        </div>

        <p style={{ fontSize: '14px', color: 'var(--navy-700)', marginBottom: '16px' }}>
          This module is part of the phased PaintERP rollout. The database models, GST calculation routines, and business logic are architected in the blueprint:
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
          {features.map((feat, idx) => (
            <div
              key={idx}
              style={{
                padding: '14px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: '#f8fafc',
                border: '1px solid var(--border-color)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px'
              }}
            >
              <div
                style={{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  backgroundColor: 'var(--primary-light)',
                  color: 'var(--primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '12px',
                  fontWeight: 700,
                  flexShrink: 0
                }}
              >
                {idx + 1}
              </div>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-900)' }}>
                  {feat.title}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--navy-500)', marginTop: '2px' }}>
                  {feat.desc}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
