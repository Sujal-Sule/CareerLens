import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  Save,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  X
} from 'lucide-react';
import { API_BASE } from '../utils/opportunityHelpers';
import { getAccountInitials } from '../utils/accountHelpers';

function AccountProfileModalInner({ user, onSaved, onDeleted, onClose }) {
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
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [deleting, setDeleting] = useState(false);

  const dialogRef = useRef(null);
  const cancelDeleteRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(false);
  const idPrefix = useId();
  const titleId = `${idPrefix}-title`;
  const deleteInputId = `${idPrefix}-delete-confirm`;

  const initials = getAccountInitials(form.name || user?.name, user?.email);
  const showAvatarImg = Boolean(form.avatarUrl.trim()) && !imgError;

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    busyRef.current = deleting || saving;
  }, [deleting, saving]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    if (!dialog.open) {
      dialog.showModal();
    }

    const handleClose = () => {
      onCloseRef.current?.();
    };
    dialog.addEventListener('close', handleClose);

    let cleanupBackdrop = null;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      const onPointerDown = (e) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e) => {
        if (pressedOutside && isOutside(e) && !busyRef.current) {
          dialog.close();
        }
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      cleanupBackdrop = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (cleanupBackdrop) cleanupBackdrop();
    };
  }, []);

  useEffect(() => {
    if (confirmDeleteOpen) {
      cancelDeleteRef.current?.focus();
    }
  }, [confirmDeleteOpen]);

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
      dialogRef.current?.close();
    } catch (err) {
      setError(err.message || 'Failed to save account changes');
    } finally {
      setSaving(false);
    }
  };

  const confirmMatches =
    deleteConfirmInput.trim().toUpperCase() === 'DELETE' ||
    (user?.email && deleteConfirmInput.trim().toLowerCase() === String(user.email).toLowerCase());

  const handleDeleteAccount = async () => {
    if (!confirmMatches || deleting) return;
    setDeleting(true);
    setError('');
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/auth/me`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Failed to delete account (${res.status})`);
      }
      dialogRef.current?.close();
      onDeleted?.();
    } catch (err) {
      setError(err.message || 'Failed to delete account');
      setDeleting(false);
    }
  };

  const providerLabel =
    user?.authProvider === 'google'
      ? 'Google Verified'
      : user?.emailVerified
        ? 'Email Verified'
        : 'Account Profile';

  return (
    <dialog
      ref={dialogRef}
      className="account-dialog"
      aria-labelledby={titleId}
      {...({ closedby: confirmDeleteOpen || saving || deleting ? 'closerequest' : 'any' })}
    >
      <div className="account-dialog-head">
        <div className="account-dialog-identity">
          <div className="account-dialog-avatar">
            {showAvatarImg ? (
              <img
                src={form.avatarUrl.trim()}
                alt={form.name || 'Account avatar'}
                onError={() => setImgError(true)}
              />
            ) : initials ? (
              <span>{initials}</span>
            ) : (
              <UserIcon size={22} aria-hidden="true" />
            )}
          </div>
          <div style={{ minInlineSize: 0 }}>
            <h1 id={titleId} className="account-dialog-title">
              {form.name || user?.name || 'Account Profile'}
            </h1>
            <div className="account-dialog-sub">
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.email || 'Signed-in workspace account'}
              </span>
              <span className="account-provider-badge">
                <ShieldCheck size={11} aria-hidden="true" />
                {providerLabel}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          className="cl-icon-btn"
          aria-label="Close account profile"
          title="Close"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="account-dialog-body">
        {error && (
          <div className="cl-banner error" role="alert" style={{ padding: '9px 12px', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertCircle size={15} aria-hidden="true" />
              <span>{error}</span>
            </div>
          </div>
        )}

        <div className="account-modal-two-col">
          <div>
            <label htmlFor={`${idPrefix}-name`} className="cl-field-label">Full Name</label>
            <input
              id={`${idPrefix}-name`}
              type="text"
              required
              autoFocus={!confirmDeleteOpen}
              className="cl-input"
              placeholder="Your full name"
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
            />
          </div>

          <div>
            <label htmlFor={`${idPrefix}-location`} className="cl-field-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <MapPin size={12} aria-hidden="true" />
              <span>Location</span>
            </label>
            <input
              id={`${idPrefix}-location`}
              type="text"
              className="cl-input"
              placeholder="City, Country"
              value={form.location}
              onChange={(e) => setForm((prev) => ({ ...prev, location: e.target.value }))}
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-email`} className="cl-field-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Mail size={12} aria-hidden="true" />
            <span>Email Address</span>
            <span className="account-locked-chip">
              <Lock size={10} aria-hidden="true" /> Locked
            </span>
          </label>
          <input
            id={`${idPrefix}-email`}
            type="email"
            disabled
            readOnly
            className="cl-input account-input-locked"
            value={user?.email || ''}
          />
        </div>

        <div className="account-modal-two-col">
          <div>
            <label htmlFor={`${idPrefix}-phone`} className="cl-field-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <Phone size={12} aria-hidden="true" />
              <span>Phone Number</span>
            </label>
            <input
              id={`${idPrefix}-phone`}
              type="tel"
              className="cl-input"
              placeholder="+91 98765 43210"
              value={form.phone}
              onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
            />
          </div>

          <div>
            <label htmlFor={`${idPrefix}-avatar`} className="cl-field-label">Profile Picture URL</label>
            <input
              id={`${idPrefix}-avatar`}
              type="url"
              className="cl-input"
              placeholder="Auto-synced with Google Sign-In"
              value={form.avatarUrl}
              onChange={(e) => {
                setImgError(false);
                setForm((prev) => ({ ...prev, avatarUrl: e.target.value }));
              }}
            />
          </div>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-bio`} className="cl-field-label">About Note</label>
          <textarea
            id={`${idPrefix}-bio`}
            rows={2}
            className="cl-textarea"
            placeholder="Short personal note..."
            value={form.bio}
            onChange={(e) => setForm((prev) => ({ ...prev, bio: e.target.value }))}
          />
        </div>

        <div className="account-dialog-actions">
          <button
            type="button"
            className="cl-btn cl-btn-secondary"
            onClick={() => dialogRef.current?.close()}
            disabled={saving || deleting}
          >
            Cancel
          </button>
          <button type="submit" disabled={saving || deleting} className="cl-btn cl-btn-primary">
            {saving ? <Loader2 size={14} className="cl-spin" aria-hidden="true" /> : <Save size={14} aria-hidden="true" />}
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      <section className="account-danger-zone" aria-label="Account deletion">
        <div className="account-danger-head">
          <div className="account-danger-copy">
            <h2>Delete Account</h2>
            <p>Permanently remove your account, resume data, skill graph, opportunities, and session history.</p>
          </div>
          {!confirmDeleteOpen && (
            <button
              type="button"
              className="cl-btn cl-btn-danger cl-btn-sm"
              onClick={() => setConfirmDeleteOpen(true)}
              disabled={saving}
            >
              <Trash2 size={14} aria-hidden="true" />
              Delete Account
            </button>
          )}
        </div>

        {confirmDeleteOpen && (
          <div className="account-danger-confirm">
            <p>
              This cannot be undone. Type <strong>DELETE</strong> or your email (<strong>{user?.email}</strong>) to permanently erase your account.
            </p>
            <input
              id={deleteInputId}
              type="text"
              className="cl-input"
              placeholder="Type DELETE to confirm"
              value={deleteConfirmInput}
              onChange={(e) => setDeleteConfirmInput(e.target.value)}
              aria-label="Type DELETE or your email to confirm account deletion"
            />
            <div className="account-danger-row">
              <button
                type="button"
                ref={cancelDeleteRef}
                className="cl-btn cl-btn-secondary cl-btn-sm"
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  setDeleteConfirmInput('');
                }}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="cl-btn cl-btn-danger cl-btn-sm"
                disabled={!confirmMatches || deleting}
                onClick={handleDeleteAccount}
              >
                {deleting ? <Loader2 size={14} className="cl-spin" aria-hidden="true" /> : <Trash2 size={14} aria-hidden="true" />}
                {deleting ? 'Deleting...' : 'Permanently Delete Account'}
              </button>
            </div>
          </div>
        )}
      </section>
    </dialog>
  );
}

export default function AccountProfileModal({ isOpen, user, onSaved, onDeleted, onClose }) {
  if (!isOpen) return null;
  const formKey = String(user?.id || user?._id || 'anon');
  return (
    <AccountProfileModalInner
      key={formKey}
      user={user}
      onSaved={onSaved}
      onDeleted={onDeleted}
      onClose={onClose}
    />
  );
}
