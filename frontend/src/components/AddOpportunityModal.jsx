import React, { useState } from 'react';
import {
  X, AlertCircle, Check, ArrowRight, FileUp, FileText, Loader2
} from 'lucide-react';
import { API_BASE } from '../utils/opportunityHelpers';

const AddOpportunityModal = ({ isOpen, onClose, onIngested }) => {
  const [modalStep, setModalStep] = useState(1);
  const [pasteForm, setPasteForm] = useState({ text: '', title: '', company: '', url: '', location: '' });
  const [uploadFile, setUploadFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  if (!isOpen) return null;

  const resetAndClose = () => {
    setModalStep(1);
    setSubmitError('');
    setSubmitSuccess('');
    onClose();
  };

  const handleNextToStep2 = (e) => {
    if (e) e.preventDefault();
    if (!pasteForm.text || pasteForm.text.trim().length < 15) {
      setSubmitError('Please enter at least 15 characters of job description text.');
      return;
    }
    setSubmitError('');
    setModalStep(2);
  };

  const handleIngestSubmit = async (e) => {
    if (e) e.preventDefault();
    setSubmitError('');
    setSubmitSuccess('');

    if (!pasteForm.text || pasteForm.text.trim().length < 15) {
      setModalStep(1);
      setSubmitError('Please enter at least 15 characters of job description text.');
      return;
    }

    setIsSubmitting(true);
    try {
      const token = localStorage.getItem('token');
      const formData = new FormData();
      formData.append('text', pasteForm.text);
      if (pasteForm.title) formData.append('title', pasteForm.title);
      if (pasteForm.company) formData.append('company', pasteForm.company);
      if (pasteForm.url) formData.append('url', pasteForm.url);
      if (pasteForm.location) formData.append('location', pasteForm.location);
      if (uploadFile) {
        formData.append('document', uploadFile);
      }

      const res = await fetch(`${API_BASE}/api/opportunities/ingest`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      const data = await res.json();

      if (!res.ok) {
        setSubmitError(data.error || 'Failed to ingest opportunity.');
      } else if (data.isDuplicate) {
        setSubmitError(data.message || 'This opportunity already exists in your workspace.');
      } else {
        setSubmitSuccess('Opportunity ingested and queued for extraction & scoring.');
        setPasteForm({ text: '', title: '', company: '', url: '', location: '' });
        setUploadFile(null);
        setModalStep(1);
        if (onIngested) {
          await onIngested(data);
        }
        setTimeout(() => {
          setSubmitSuccess('');
          onClose();
        }, 1200);
      }
    } catch (err) {
      setSubmitError(err.message || 'Error communicating with server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: 'rgba(10, 17, 40, 0.45)',
      backdropFilter: 'blur(4px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 100,
      padding: '20px'
    }}>
      <div style={{
        background: 'var(--bg-surface-elevated)',
        border: '1px solid var(--line-subtle)',
        borderRadius: '12px',
        boxShadow: '0 20px 44px rgba(15, 23, 42, 0.16)',
        width: '100%',
        maxWidth: '620px',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden'
      }}>
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--line-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)' }}>Add Job Opportunity</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>Progressive ingestion: paste details first, then optionally attach files.</p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px' }}
          >
            <X size={20} />
          </button>
        </div>

        <div style={{ display: 'flex', borderBottom: '1px solid var(--line-subtle)', padding: '0 24px', background: 'var(--bg-surface)' }}>
          <button
            type="button"
            onClick={() => { setModalStep(1); setSubmitError(''); }}
            style={{
              padding: '12px 18px',
              fontSize: '13px',
              fontWeight: 600,
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              borderBottom: modalStep === 1 ? '2px solid var(--accent-primary)' : '2px solid transparent',
              color: modalStep === 1 ? 'var(--text-primary)' : 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <span style={{
              width: '20px',
              height: '20px',
              borderRadius: '50%',
              background: modalStep === 1 ? 'var(--accent-primary)' : 'var(--bg-secondary)',
              color: modalStep === 1 ? 'var(--text-on-dark)' : 'var(--text-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '11px'
            }}>1</span>
            Section 1: Paste JD Text (Mandatory)
          </button>

          <button
            type="button"
            onClick={() => {
              if (!pasteForm.text || pasteForm.text.trim().length < 15) {
                setSubmitError('Please complete Section 1 with at least 15 characters of JD text.');
                return;
              }
              setModalStep(2);
              setSubmitError('');
            }}
            style={{
              padding: '12px 18px',
              fontSize: '13px',
              fontWeight: 600,
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              borderBottom: modalStep === 2 ? '2px solid var(--accent-primary)' : '2px solid transparent',
              color: modalStep === 2 ? 'var(--text-primary)' : 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <span style={{
              width: '20px',
              height: '20px',
              borderRadius: '50%',
              background: modalStep === 2 ? 'var(--accent-primary)' : 'var(--bg-secondary)',
              color: modalStep === 2 ? 'var(--text-on-dark)' : 'var(--text-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '11px'
            }}>2</span>
            Section 2: Upload JD Document (Optional)
          </button>
        </div>

        <form onSubmit={handleIngestSubmit} style={{ padding: '24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {submitError && (
            <div style={{ padding: '12px 16px', borderRadius: '6px', background: 'var(--status-error-bg)', border: '1px solid var(--status-error-border)', color: 'var(--status-error-text)', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertCircle size={16} />
              <span>{submitError}</span>
            </div>
          )}

          {submitSuccess && (
            <div style={{ padding: '12px 16px', borderRadius: '6px', background: 'var(--status-success-bg)', border: '1px solid var(--status-success-border)', color: 'var(--status-success-text)', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Check size={16} />
              <span>{submitSuccess}</span>
            </div>
          )}

          {modalStep === 1 ? (
            <>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Job Description / Email Text <span style={{ color: 'var(--status-error-text)' }}>*</span>
                  </label>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Mandatory</span>
                </div>
                <textarea
                  rows={7}
                  placeholder="Paste the placement email text, short JD, role summary, venue/schedule, and requirements here..."
                  value={pasteForm.text}
                  onChange={(e) => setPasteForm({ ...pasteForm, text: e.target.value })}
                  required
                  style={{
                    width: '100%',
                    padding: '12px',
                    fontSize: '13px',
                    borderRadius: '8px',
                    border: '1px solid var(--line-strong)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    fontFamily: 'inherit',
                    resize: 'vertical',
                    outline: 'none'
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-secondary)' }}>
                    Job Title (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Leave blank for AI extraction"
                    value={pasteForm.title}
                    onChange={(e) => setPasteForm({ ...pasteForm, title: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      fontSize: '13px',
                      borderRadius: '8px',
                      border: '1px solid var(--line-subtle)',
                      background: 'var(--bg-surface)',
                      color: 'var(--text-primary)'
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-secondary)' }}>
                    Company (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="Leave blank for AI extraction"
                    value={pasteForm.company}
                    onChange={(e) => setPasteForm({ ...pasteForm, company: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      fontSize: '13px',
                      borderRadius: '8px',
                      border: '1px solid var(--line-subtle)',
                      background: 'var(--bg-surface)',
                      color: 'var(--text-primary)'
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-secondary)' }}>
                    Source URL (Optional)
                  </label>
                  <input
                    type="url"
                    placeholder="https://company.com/jobs/123"
                    value={pasteForm.url}
                    onChange={(e) => setPasteForm({ ...pasteForm, url: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      fontSize: '13px',
                      borderRadius: '8px',
                      border: '1px solid var(--line-subtle)',
                      background: 'var(--bg-surface)',
                      color: 'var(--text-primary)'
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-secondary)' }}>
                    Location (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Remote, San Francisco, NY"
                    value={pasteForm.location}
                    onChange={(e) => setPasteForm({ ...pasteForm, location: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      fontSize: '13px',
                      borderRadius: '8px',
                      border: '1px solid var(--line-subtle)',
                      background: 'var(--bg-surface)',
                      color: 'var(--text-primary)'
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' }}>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="neu-button"
                  style={{ padding: '8px 18px', fontSize: '13px' }}
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={handleNextToStep2}
                  className="neu-button primary"
                  style={{ padding: '8px 22px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  Next: Attach Document (Optional) <ArrowRight size={14} />
                </button>
              </div>
            </>
          ) : (
            <>
              <div style={{ padding: '12px 14px', background: 'var(--bg-surface)', borderRadius: '10px', border: '1px solid var(--line-subtle)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Check size={14} color="var(--status-success-text)" /> Section 1 Completed (Pasted Details)
                  </span>
                  <button
                    type="button"
                    onClick={() => setModalStep(1)}
                    style={{ background: 'none', border: 'none', color: 'var(--accent-status)', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Edit Details
                  </button>
                </div>
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  "{pasteForm.text.slice(0, 85)}..."
                </p>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-primary)' }}>
                  Upload JD File or Screenshot <span style={{ fontSize: '11px', fontWeight: 500, color: 'var(--text-muted)' }}>(Optional)</span>
                </label>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px' }}>
                  If your placement email or post came with a detailed PDF, DOCX, or screenshot, drop it here. AI will merge and analyze both.
                </p>

                <div
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragEnter={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={(e) => { e.preventDefault(); setIsDragging(false); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                      setUploadFile(e.dataTransfer.files[0]);
                    }
                  }}
                  style={{
                    border: isDragging ? '2px dashed var(--accent-status)' : '2px dashed var(--line-strong)',
                    borderRadius: '12px',
                    padding: '30px 20px',
                    textAlign: 'center',
                    background: isDragging ? 'var(--bg-surface-elevated)' : 'var(--bg-surface)',
                    transition: 'border-color 0.15s ease, background-color 0.15s ease',
                    cursor: 'pointer'
                  }}
                >
                  <input
                    type="file"
                    id="jd-file-input"
                    accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.webp,.bmp,.tiff"
                    onChange={(e) => setUploadFile(e.target.files[0] || null)}
                    style={{ display: 'none' }}
                  />
                  <label htmlFor="jd-file-input" style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <FileUp size={36} color="var(--accent-primary)" style={{ marginBottom: '10px' }} />
                    <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>
                      {uploadFile ? uploadFile.name : (isDragging ? 'Drop file here' : 'Click or drop document/screenshot here')}
                    </span>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      Supports PDF, DOCX, TXT, and images (.png, .jpg) via OCR
                    </span>
                  </label>
                </div>

                {uploadFile && (
                  <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: 'var(--bg-surface)', borderRadius: '8px', border: '1px solid var(--line-subtle)' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <FileText size={14} color="var(--accent-status)" /> {uploadFile.name} ({(uploadFile.size / 1024).toFixed(1)} KB)
                    </span>
                    <button
                      type="button"
                      onClick={() => setUploadFile(null)}
                      style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '11px' }}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' }}>
                <button
                  type="button"
                  onClick={() => setModalStep(1)}
                  className="neu-button"
                  style={{ padding: '8px 18px', fontSize: '13px' }}
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="neu-button primary"
                  style={{ padding: '8px 24px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" /> Ingesting & Analyzing...
                    </>
                  ) : (
                    'Ingest Opportunity'
                  )}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};

export default AddOpportunityModal;

