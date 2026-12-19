import { useEffect, useState } from 'react';
import { Cloud, CloudOff, ExternalLink, Eye, History, Search, Trash2, X } from 'lucide-react';
import { GATE_LABEL } from '../../shared/engine';
import type { SavedAnalysisRecord } from '../../shared/types';
import { filterHistoryRecords, formatTimestamp } from '../lib/historyStore';

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  records: SavedAnalysisRecord[];
  loading: boolean;
  error: string;
  isSignedIn: boolean;
  userEmail: string | null;
  localCountToSync: number;
  syncingLocal: boolean;
  onSignIn: () => Promise<void>;
  onSyncLocalToCloud: () => Promise<void>;
  onReopen: (record: SavedAnalysisRecord) => void;
  onDelete: (id: string) => Promise<void>;
}

export function HistoryDrawer({
  open,
  onClose,
  records,
  loading,
  error,
  isSignedIn,
  userEmail,
  localCountToSync,
  syncingLocal,
  onSignIn,
  onSyncLocalToCloud,
  onReopen,
  onDelete,
}: HistoryDrawerProps) {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (selectedId && !records.some((r) => r.id === selectedId)) {
      setSelectedId(null);
    }
  }, [records, selectedId]);

  if (!open) return null;

  const filtered = filterHistoryRecords(records, search);
  const selectedRecord = selectedId ? records.find((r) => r.id === selectedId) || null : null;

  const handleConfirmDelete = async (id: string) => {
    setDeletingId(id);
    setLocalError('');
    try {
      await onDelete(id);
      if (selectedId === id) setSelectedId(null);
      setConfirmDeleteId(null);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not delete record.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="br-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Analysis history dashboard"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="br-modal">
        <div className="br-modal-head">
          <div className="br-modal-title">
            <History size={20} aria-hidden="true" />
            <h2>Analysis History</h2>
            <span className="br-mute br-mono">· {records.length} saved</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close history dashboard" className="br-icon-btn">
            <X size={18} />
          </button>
        </div>

        <div className="br-history-meta">
          <div className="br-sync-status">
            {isSignedIn ? (
              <>
                <Cloud size={15} aria-hidden="true" />
                <span>Synced to your account ({userEmail || 'signed in'})</span>
              </>
            ) : (
              <>
                <CloudOff size={15} aria-hidden="true" />
                <span>Saved in this browser (sign in to sync across devices)</span>
              </>
            )}
          </div>
          <div className="br-row" style={{ marginTop: 0 }}>
            {!isSignedIn && (
              <button type="button" onClick={() => void onSignIn()} className="br-sm-btn">
                Sign in with Google
              </button>
            )}
            {isSignedIn && localCountToSync > 0 && (
              <button
                type="button"
                className="br-pri br-sm-btn"
                disabled={syncingLocal}
                onClick={() => void onSyncLocalToCloud()}
              >
                {syncingLocal ? 'Syncing…' : `Sync ${localCountToSync} browser record${localCountToSync === 1 ? '' : 's'}`}
              </button>
            )}
          </div>
        </div>

        <div className="br-search-wrap">
          <Search size={16} aria-hidden="true" className="br-search-icon" />
          <input
            type="search"
            className="br-search-input"
            aria-label="Search analysis history"
            placeholder="Search by request text, brief, project type, status, or issue…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="br-search-clear"
              aria-label="Clear search"
              onClick={() => setSearch('')}
            >
              <X size={14} />
            </button>
          )}
        </div>

        {(error || localError) && (
          <div className="br-err" role="alert" style={{ padding: '8px 0' }}>
            {error || localError}
          </div>
        )}

        <div className="br-modal-body">
          <div className={`br-history-layout${selectedRecord ? ' has-detail' : ''}`}>
            <div className="br-history-list" aria-label="Saved analyses">
              {loading ? (
                <p className="br-mute" style={{ padding: '18px 0' }}>
                  Loading saved analyses…
                </p>
              ) : filtered.length === 0 ? (
                <div className="br-empty-state">
                  {records.length === 0 ? (
                    <>
                      <p>
                        <strong>No saved analyses yet.</strong>
                      </p>
                      <p className="br-mute">
                        Analyse a client request on the home page and it will automatically be saved here with
                        its timestamp, brief, findings, and identified issues.
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        <strong>No matching records found.</strong>
                      </p>
                      <p className="br-mute">Try a different search term or clear your filter.</p>
                    </>
                  )}
                </div>
              ) : (
                filtered.map((rec) => {
                  const isSelected = selectedRecord?.id === rec.id;
                  const issueCount = rec.unclearCount + rec.missingCount;
                  const confirming = confirmDeleteId === rec.id;
                  const isDeleting = deletingId === rec.id;

                  return (
                    <article key={rec.id} className={`br-hcard${isSelected ? ' selected' : ''}`}>
                      <div className="br-hcard-top">
                        <span className={`br-gate-badge br-gate-sm ${rec.gateState}`}>{GATE_LABEL[rec.gateState]}</span>
                        <span className="br-mute br-hcard-time">{formatTimestamp(rec.updatedAtIso)}</span>
                      </div>
                      <h3 className="br-hcard-title">{rec.title}</h3>
                      <div className="br-hcard-stats br-mute">
                        <span>Type: {rec.projectType}</span>
                        <span>·</span>
                        <span>{rec.confirmedCount} confirmed</span>
                        <span>·</span>
                        <span>{issueCount} issue{issueCount === 1 ? '' : 's'}</span>
                        <span>·</span>
                        <span>{rec.aiUsed ? 'AI-verified' : 'Rule-based'}</span>
                      </div>
                      <div className="br-row" style={{ marginTop: 10 }}>
                        <button
                          type="button"
                          className="br-sm-btn"
                          aria-label={`View "${rec.title}"`}
                          onClick={() => setSelectedId(isSelected ? null : rec.id)}
                        >
                          <Eye size={14} aria-hidden="true" /> {isSelected ? 'Hide details' : 'View'}
                        </button>
                        <button
                          type="button"
                          className="br-pri br-sm-btn"
                          aria-label={`Reopen "${rec.title}"`}
                          onClick={() => onReopen(rec)}
                        >
                          <ExternalLink size={14} aria-hidden="true" /> Reopen
                        </button>
                        {confirming ? (
                          <>
                            <button
                              type="button"
                              className="br-danger-btn br-sm-btn"
                              disabled={isDeleting}
                              aria-label={`Confirm delete "${rec.title}"`}
                              onClick={() => void handleConfirmDelete(rec.id)}
                            >
                              {isDeleting ? 'Deleting…' : 'Confirm delete'}
                            </button>
                            <button
                              type="button"
                              className="br-sm-btn"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="br-sm-btn"
                            aria-label={`Delete "${rec.title}"`}
                            onClick={() => setConfirmDeleteId(rec.id)}
                          >
                            <Trash2 size={14} aria-hidden="true" /> Delete
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {selectedRecord && (
              <aside className="br-history-detail" aria-label="Selected analysis details">
                <div className="br-detail-head">
                  <div>
                    <span className={`br-gate-badge br-gate-sm ${selectedRecord.gateState}`}>
                      {GATE_LABEL[selectedRecord.gateState]}
                    </span>
                    <h3 style={{ marginTop: 8 }}>{selectedRecord.title}</h3>
                    <p className="br-mute" style={{ marginTop: 4 }}>
                      Created {formatTimestamp(selectedRecord.createdAtIso)} · Updated{' '}
                      {formatTimestamp(selectedRecord.updatedAtIso)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="br-icon-btn"
                    aria-label="Close detail view"
                    onClick={() => setSelectedId(null)}
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="br-detail-section">
                  <h4>Original input</h4>
                  <div className="br-detail-box br-serif">{selectedRecord.originalInput}</div>
                </div>

                <div className="br-detail-section">
                  <h4>Identified issues ({selectedRecord.issuesSummary.length})</h4>
                  {selectedRecord.issuesSummary.length === 0 ? (
                    <p className="br-mute">No unclear or missing issues identified.</p>
                  ) : (
                    <ul className="br-hist">
                      {selectedRecord.issuesSummary.map((issue, idx) => (
                        <li key={idx}>{issue}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="br-detail-section">
                  <h4>Generated brief</h4>
                  <pre className="br-detail-pre">{selectedRecord.generatedBrief}</pre>
                </div>

                <div className="br-detail-section">
                  <h4>Checklist</h4>
                  <pre className="br-detail-pre">{selectedRecord.checklistText || 'None'}</pre>
                </div>

                <div className="br-detail-section">
                  <h4>Questions for client</h4>
                  <pre className="br-detail-pre">{selectedRecord.questionsText || 'None'}</pre>
                </div>

                {selectedRecord.changeHistory.length > 0 && (
                  <div className="br-detail-section">
                    <h4>Client reply change log</h4>
                    <ul className="br-hist">
                      {selectedRecord.changeHistory.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="br-row">
                  <button type="button" className="br-pri" onClick={() => onReopen(selectedRecord)}>
                    <ExternalLink size={14} aria-hidden="true" /> Reopen in editor
                  </button>
                </div>
              </aside>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
