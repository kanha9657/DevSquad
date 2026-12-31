import React, { useState } from 'react';
import axios from 'axios';

export default function PolicyReevalCard({ complaint, onUpdated }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Read initial values from the complaint object
  const [policyData, setPolicyData] = useState({
    policyVersion: complaint?.policyVersion || 'v1',
    departmentRecommendation:
      complaint?.aiAssessment?.departmentRecommendation || 'General Municipal Intake',
    deadline: complaint?.deadline || null,
    followUpQuestion: complaint?.followUpQuestion || '',
    policyHistory: complaint?.policyHistory || [],
  });

  const handleReevaluate = async () => {
    setLoading(true);
    setMessage('');
    setError('');

    try {
      const token = localStorage.getItem('token'); // Adjust if your auth key is named differently
      const apiUrl = `${import.meta.env.VITE_API_URL || ''}/api/v1/complaints/${complaint._id}/reevaluate`;

      const { data } = await axios.post(
        apiUrl,
        {},
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );

      const updated = data?.data?.complaint;
      const result = data?.data?.result;

      if (updated) {
        setPolicyData({
          policyVersion: updated.policyVersion,
          departmentRecommendation: updated.departmentRecommendation,
          deadline: updated.deadline,
          followUpQuestion: updated.followUpQuestion,
          policyHistory: updated.policyHistory || [],
        });

        // Notify parent Officer page to refresh if needed
        if (onUpdated) onUpdated(updated);
      }

      setMessage(
        result?.updated
          ? `Policy updated: ${result.previous_version} → ${result.new_policy_version}`
          : result?.message || 'Already up to date with the live policy.'
      );
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.response?.data?.detail ||
          'Failed to re-evaluate with live policy.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Live Policy &amp; SLA Evaluation
          </h3>
          <p className="text-xs text-slate-500">
            Re-run this open case against the active policy version without server restart
          </p>
        </div>

        <span className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-700 uppercase">
          Policy {policyData.policyVersion}
        </span>
      </div>

      {/* Current Values */}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-xs font-medium text-slate-500">Recommended Department</p>
          <p className="mt-1 text-sm font-semibold text-slate-800">
            {policyData.departmentRecommendation}
          </p>
        </div>

        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-xs font-medium text-slate-500">SLA Deadline</p>
          <p className="mt-1 text-sm font-semibold text-slate-800">
            {policyData.deadline
              ? new Date(policyData.deadline).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : 'Not set'}
          </p>
        </div>
      </div>

      {policyData.followUpQuestion && (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-semibold text-amber-800">
            Required Follow-Up Question ({policyData.policyVersion})
          </p>
          <p className="mt-1 text-sm text-amber-900">{policyData.followUpQuestion}</p>
        </div>
      )}

      {/* Action Button & Status */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          onClick={handleReevaluate}
          disabled={loading}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
        >
          {loading ? 'Re-evaluating...' : 'Re-evaluate with Live Policy'}
        </button>

        {message && (
          <span className="text-xs font-medium text-emerald-700">{message}</span>
        )}
        {error && (
          <span className="text-xs font-medium text-red-600">{error}</span>
        )}
      </div>

      {/* Audit History */}
      {policyData.policyHistory.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <p className="text-xs font-semibold text-slate-600">Policy Change History</p>
          <ul className="mt-2 space-y-1.5">
            {policyData.policyHistory.map((entry, idx) => (
              <li
                key={idx}
                className="flex flex-wrap items-center justify-between text-xs text-slate-600"
              >
                <span>
                  <strong>{entry.previousVersion}</strong> →{' '}
                  <strong>{entry.version}</strong> ({entry.departmentRecommendation})
                </span>
                <span className="text-slate-400">
                  {entry.appliedAt
                    ? new Date(entry.appliedAt).toLocaleString('en-IN')
                    : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}