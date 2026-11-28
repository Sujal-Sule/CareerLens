import { useState } from 'react';
import { AlertCircle, Loader2, Lock, Mail, MapPin, Phone, Save, User as UserIcon, X } from 'lucide-react';
import { API_BASE } from '../utils/opportunityHelpers';
import { getAccountInitials } from '../utils/accountHelpers';

function AccountProfileModalInner({ user, onSaved, onClose }) {
  const [form, setForm] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    location: user?.location || '',
    avatarUrl: user?.avatarUrl || '',
    bio: user?.bio || ''
  });
  const [imgError, setImgError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const initials = getAccountInitials(form.name || user?.name, user?.email);
  const showAvatarImg = Boolean(form.avatarUrl.trim()) && !imgError;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      setError('Full name is required.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/auth/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          name: trimmedName,
          phone: form.phone.trim(),
          location: form.location.trim(),
          avatarUrl: form.avatarUrl.trim(),
          bio: form.bio.trim()
        })
      });
      const rawText = await res.text();
      let data = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = {};
        }
      }
      if (!res.ok) {
        const fallbackMsg = res.status === 404
          ? 'Account update endpoint not found (backend server needs restart).'
          : `Request failed with status ${res.status}`;
        throw new Error(data.error || fallbackMsg);
      }
      if (!data.user) {
        throw new Error('Server returned an unexpected response while saving account details.');
      }
      onSaved(data.user);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save account changes');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="account-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
    >
      <div className="account-modal-card">
        <div className="account-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minInlineSize: 0 }}>
            <div className="account-modal-avatar">
              {showAvatarImg ? (
                <img
                  src={form.avatarUrl.trim()}
                  alt={form.name || 'Account avatar'}
                  onError={() => setImgError(true)}
                />
              ) : initials ? (
                <span>{initials}</span>
              ) : (
                <UserIcon size={20} aria-hidden="true" />
              )}
            </div>
            <div style={{ minInlineSize: 0 }}>
              <h2 id="account-modal-title" style={{ margin: 0, fontSize: '1.02rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Account Profile
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.authProvider === 'google' ? 'Connected with Google' : 'Personal sign-in & contact details'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="cl-icon-btn"
            aria-label="Close account profile"
            title="Close"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="account-modal-body">
          {error && (
            <div className="cl-banner error" style={{ padding: '9px 12px', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertCircle size={15} aria-hidden="true" />
                <span>{error}</span>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="account-name" className="cl-field-label">Full Name</label>
            <input
              id="account-name"
              type="text"
              required
              className="cl-input"
              placeholder="Your full name"
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
            />
          </div>

          <div>
            <label htmlFor="account-email" className="cl-field-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Mail size={12} aria-hidden="true" />
              <span>Email Address</span>
              <span className="account-locked-chip">
                <Lock size={10} aria-hidden="true" /> Locked
              </span>
            </label>
            <input
              id="account-email"
              type="email"
              disabled
              readOnly
              className="cl-input account-input-locked"
              placeholder="Loading signed-in email..."
              value={user?.email || ''}
            />
            <span style={{ display: 'block', marginTop: 4, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Linked to your login identity and cannot be modified.
            </span>
          </div>

          <div className="account-modal-two-col">
            <div>
              <label htmlFor="account-phone" className="cl-field-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Phone size={12} aria-hidden="true" />
                <span>Phone Number (Optional)</span>
              </label>
              <input
                id="account-phone"
                type="tel"
                className="cl-input"
                placeholder="+91 98765 43210"
                value={form.phone}
                onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
              />
            </div>

            <div>
              <label htmlFor="account-location" className="cl-field-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <MapPin size={12} aria-hidden="true" />
                <span>Location (Optional)</span>
              </label>
              <input
                id="account-location"
                type="text"
                className="cl-input"
                placeholder="City, Country"
                value={form.location}
                onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label htmlFor="account-avatar" className="cl-field-label">Profile Picture URL (Optional)</label>
            <input
              id="account-avatar"
              type="url"
              className="cl-input"
              placeholder="Auto-synced once Google Sign-In is connected"
              value={form.avatarUrl}
              onChange={(e) => {
                setImgError(false);
                setForm((prev) => ({ ...prev, avatarUrl: e.target.value }));
              }}
            />
          </div>

          <div>
            <label htmlFor="account-bio" className="cl-field-label">About Note (Optional)</label>
            <textarea
              id="account-bio"
              rows={2}
              className="cl-textarea"
              placeholder="Short personal note..."
              value={form.bio}
              onChange={(e) => setForm((prev) => ({ ...prev, bio: e.target.value }))}
            />
          </div>

          <div className="account-modal-foot">
            <button type="submit" disabled={saving} className="cl-btn cl-btn-primary">
              {saving ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Save size={14} aria-hidden="true" />}
              {saving ? 'Saving...' : 'Save & Close'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AccountProfileModal({ isOpen, user, onSaved, onClose }) {
  if (!isOpen) return null;
  const formKey = `${user?.id || user?._id || 'anon'}:${user?.updatedAt || user?.name || ''}`;
  return <AccountProfileModalInner key={formKey} user={user} onSaved={onSaved} onClose={onClose} />;
}
