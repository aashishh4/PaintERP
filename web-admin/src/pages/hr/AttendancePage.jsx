import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Calendar,
  Save,
  Search,
  CheckCircle2,
  AlertCircle,
  Clock,
  Users
} from 'lucide-react';

export default function AttendancePage() {
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [employees, setEmployees] = useState([]);
  const [attendanceMap, setAttendanceMap] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const fetchEmployeesAndAttendance = async () => {
    setIsLoading(true);
    try {
      const [empRes, attRes] = await Promise.all([
        api.get('/payroll/employees?status=ACTIVE'),
        api.get(`/payroll/attendance?date=${selectedDate}`)
      ]);

      if (empRes.success && Array.isArray(empRes.data)) {
        setEmployees(empRes.data);

        // Prepopulate attendance
        const map = {};
        empRes.data.forEach((e) => {
          map[e._id] = {
            status: 'PRESENT',
            overtimeHours: 0,
            remarks: ''
          };
        });

        if (attRes.success && Array.isArray(attRes.data)) {
          attRes.data.forEach((rec) => {
            const empId = rec.employeeId?._id || rec.employeeId;
            if (empId) {
              map[empId] = {
                status: rec.status,
                overtimeHours: rec.overtimeHours || 0,
                remarks: rec.remarks || ''
              };
            }
          });
        }

        setAttendanceMap(map);
      }
    } catch (err) {
      console.error('Failed to load attendance:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchEmployeesAndAttendance();
  }, [selectedDate]);

  const handleStatusChange = (empId, status) => {
    setAttendanceMap((prev) => ({
      ...prev,
      [empId]: {
        ...prev[empId],
        status
      }
    }));
  };

  const handleOvertimeChange = (empId, overtime) => {
    setAttendanceMap((prev) => ({
      ...prev,
      [empId]: {
        ...prev[empId],
        overtimeHours: Number(overtime) || 0
      }
    }));
  };

  const handleSaveAttendance = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const records = Object.entries(attendanceMap).map(([empId, val]) => ({
        employeeId: empId,
        status: val.status,
        overtimeHours: val.overtimeHours,
        remarks: val.remarks
      }));

      const res = await api.post('/payroll/attendance', {
        date: selectedDate,
        records
      });

      if (res.success) {
        setMessage(`Daily attendance for ${selectedDate} saved successfully!`);
      } else {
        setError(res.message || 'Failed to save attendance');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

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
            Daily Attendance Register
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Daily muster roll, plant shifts, overtime logging and automatic monthly payroll calculation
          </p>
        </div>

        {/* Date Selector & Save Button */}
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="erp-input"
            style={{ width: '160px' }}
          />
          <button
            onClick={handleSaveAttendance}
            disabled={isSubmitting || employees.length === 0}
            className="erp-btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            <Save size={16} /> {isSubmitting ? 'Saving...' : 'Save Attendance'}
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

      {/* Main Attendance Table */}
      <div className="erp-card" style={{ padding: '20px' }}>
        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            Loading employee muster roll for {selectedDate}...
          </div>
        ) : employees.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            <Users size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <p>No active employees registered. Add staff in Employee Directory first.</p>
          </div>
        ) : (
          <div className="erp-table-container">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Employee Name</th>
                  <th>Department</th>
                  <th>Attendance Status</th>
                  <th style={{ width: '140px' }}>Overtime (Hours)</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((emp) => {
                  const current = attendanceMap[emp._id] || { status: 'PRESENT', overtimeHours: 0 };
                  return (
                    <tr key={emp._id}>
                      <td style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{emp.employeeCode}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{emp.name}</div>
                        <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>{emp.designation}</div>
                      </td>
                      <td>
                        <span className="erp-badge erp-badge-blue">{emp.department}</span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(emp._id, 'PRESENT')}
                            className={`erp-btn-secondary ${current.status === 'PRESENT' ? 'erp-btn-primary' : ''}`}
                            style={{ padding: '4px 10px', fontSize: '11px' }}
                          >
                            Present
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(emp._id, 'HALF_DAY')}
                            className={`erp-btn-secondary ${current.status === 'HALF_DAY' ? 'erp-btn-primary' : ''}`}
                            style={{ padding: '4px 10px', fontSize: '11px' }}
                          >
                            Half Day
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(emp._id, 'PAID_LEAVE')}
                            className={`erp-btn-secondary ${current.status === 'PAID_LEAVE' ? 'erp-btn-primary' : ''}`}
                            style={{ padding: '4px 10px', fontSize: '11px' }}
                          >
                            Paid Leave
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(emp._id, 'ABSENT')}
                            className={`erp-btn-secondary ${current.status === 'ABSENT' ? 'erp-btn-primary' : ''}`}
                            style={{ padding: '4px 10px', fontSize: '11px', color: current.status === 'ABSENT' ? '#fff' : '#dc2626' }}
                          >
                            Absent
                          </button>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <input
                            type="number"
                            min="0"
                            max="12"
                            value={current.overtimeHours}
                            onChange={(e) => handleOvertimeChange(emp._id, e.target.value)}
                            className="erp-input"
                            style={{ width: '70px', padding: '4px 8px' }}
                          />
                          <span style={{ fontSize: '11px', color: 'var(--navy-500)' }}>hrs</span>
                        </div>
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