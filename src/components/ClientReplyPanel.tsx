import { useState } from 'react';
import { MAX_CHARS } from '../../shared/engine';
import type { MergeConflict, MergeProposal, OverrideItem } from '../../shared/types';
import { apiMergeReply } from '../lib/api';

interface ClientReplyPanelProps {
  originalText: string;
  overrides: OverrideItem[];
  changeHistory: string[];
  replyCounter: number;
  onReplyCounterChange: (n: number) => void;
  onApplyOverride: (override: OverrideItem, historyEntry: string) => Promise<void>;
  onRecordHistoryEntry: (historyEntry: string) => Promise<void>;
}

interface PendingProposal extends MergeProposal {
  uid: string;
  editedQuote: string;
  sourceLabel: string;
  error?: string;
}

interface PendingConflict extends MergeConflict {
  uid: string;
  sourceLabel: string;
}

export function ClientReplyPanel({
  originalText,
  overrides,
  changeHistory,
  replyCounter,
  onReplyCounterChange,
  onApplyOverride,
  onRecordHistoryEntry,
}: ClientReplyPanelProps) {
  const [replyText, setReplyText] = useState('');
  const [checking, setChecking] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [checkedOnce, setCheckedOnce] = useState(false);
  const [proposals, setProposals] = useState<PendingProposal[]>([]);
  const [conflicts, setConflicts] = useState<PendingConflict[]>([]);
  const [unassigned, setUnassigned] = useState<string[]>([]);

  const handleFindUpdates = async () => {
    setError('');
    if (!replyText.trim()) {
      setError('The reply is empty. Paste the client reply first.');
      return;
    }
    if (replyText.length > MAX_CHARS) {
      setError(`The reply is over ${MAX_CHARS} characters. Shorten it and try again.`);
      return;
    }

    setChecking(true);
    try {
      const result = await apiMergeReply(originalText, replyText, overrides);
      const nextNum = replyCounter + 1;
      const sourceLabel = `Client reply ${nextNum}`;
      onReplyCounterChange(nextNum);

      setProposals(
        result.proposals.map((p, idx) => ({
          ...p,
          uid: `p-${nextNum}-${idx}-${p.key}`,
          editedQuote: p.quote,
          sourceLabel,
        })),
      );
      setConflicts(
        result.conflicts.map((c, idx) => ({
          ...c,
          uid: `c-${nextNum}-${idx}-${c.key}`,
          sourceLabel,
        })),
      );
      setUnassigned(result.unassigned);
      setCheckedOnce(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check client reply.');
    } finally {
      setChecking(false);
    }
  };

  const handleAcceptProposal = async (p: PendingProposal) => {
    const cleanedQuote = p.editedQuote.trim();
    if (p.type !== 'still_vague' && !cleanedQuote) {
      setProposals((prev) =>
        prev.map((item) =>
          item.uid === p.uid ? { ...item, error: 'Quote cannot be empty when confirming.' } : item,
        ),
      );
      return;
    }

    setBusyId(p.uid);
    setError('');
    try {
      if (p.type === 'still_vague') {
        await onRecordHistoryEntry(`${p.sourceLabel}: ${p.label} kept Unclear`);
      } else {
        await onApplyOverride(
          {
            key: p.key,
            quote: cleanedQuote,
            item: `${p.label}: "${cleanedQuote}"`,
            source: p.sourceLabel,
          },
          `${p.sourceLabel}: ${p.label} confirmed`,
        );
      }
      setProposals((prev) => prev.filter((item) => item.uid !== p.uid));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply update.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectProposal = async (p: PendingProposal) => {
    setBusyId(p.uid);
    try {
      await onRecordHistoryEntry(`${p.sourceLabel}: ${p.label} proposal rejected`);
      setProposals((prev) => prev.filter((item) => item.uid !== p.uid));
    } finally {
      setBusyId(null);
    }
  };

  const handleUseConflictReply = async (c: PendingConflict) => {
    setBusyId(c.uid);
    setError('');
    try {
      await onApplyOverride(
        {
          key: c.key,
          quote: c.reply,
          item: `${c.label}: "${c.reply}"`,
          source: c.sourceLabel,
        },
        `${c.sourceLabel}: ${c.label} conflict resolved with the reply`,
      );
      setConflicts((prev) => prev.filter((item) => item.uid !== c.uid));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resolve conflict.');
    } finally {
      setBusyId(null);
    }
  };

  const handleKeepOriginal = async (c: PendingConflict) => {
    setBusyId(c.uid);
    try {
      await onRecordHistoryEntry(`${c.sourceLabel}: ${c.label} conflict, original kept`);
      setConflicts((prev) => prev.filter((item) => item.uid !== c.uid));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section id="reply" className="br-panel" aria-labelledby="reply-heading">
      <h2 id="reply-heading">Client reply</h2>
      <p className="br-mute">
        Paste the answer. Nothing changes until you accept it, and the original request is never edited.
      </p>
      <label className="br-mute br-field-label" htmlFor="rin">
        Paste the reply
      </label>
      <textarea
        id="rin"
        maxLength={MAX_CHARS}
        value={replyText}
        onChange={(e) => {
          setReplyText(e.target.value);
          if (error) setError('');
        }}
        placeholder="About 6 pages. Text from me by Friday. Minimal means white background, one font."
      />
      <div className="br-row">
        <button type="button" className="br-btn br-pri" id="mg" disabled={checking} onClick={handleFindUpdates}>
          {checking ? 'Checking reply…' : 'Find updates'}
        </button>
        <span className="br-mute br-mono">
          {replyText.length} / {MAX_CHARS}
        </span>
        {error && (
          <span className="br-err" id="err2" role="alert">
            {error}
          </span>
        )}
      </div>

      <div id="props">
        {checkedOnce && proposals.length === 0 && conflicts.length === 0 && (
          <p className="br-mute" style={{ marginTop: 12 }}>
            No pending updates found for open items.
          </p>
        )}

        {proposals.map((p) => (
          <div key={p.uid} className="br-prop">
            <div>
              <strong>{p.label}</strong>:{' '}
              {p.type === 'still_vague'
                ? 'the reply is still vague, so this stays Unclear'
                : 'proposed as Confirmed'}
            </div>
            <div className="br-q">Quote from {p.sourceLabel}</div>
            <label className="br-mute br-field-label" htmlFor={`edit-${p.uid}`}>
              Edit quote
            </label>
            <textarea
              id={`edit-${p.uid}`}
              value={p.editedQuote}
              disabled={busyId === p.uid}
              onChange={(e) =>
                setProposals((prev) =>
                  prev.map((item) =>
                    item.uid === p.uid ? { ...item, editedQuote: e.target.value, error: undefined } : item,
                  ),
                )
              }
            />
            {p.error && (
              <p className="br-err" role="alert" style={{ margin: '6px 0 0' }}>
                {p.error}
              </p>
            )}
            <div className="br-row">
              <button
                type="button"
                className="br-btn br-pri"
                disabled={busyId === p.uid}
                onClick={() => handleAcceptProposal(p)}
              >
                {busyId === p.uid ? 'Applying…' : 'Accept'}
              </button>
              <button
                type="button"
                className="br-btn"
                disabled={busyId === p.uid}
                onClick={() => handleRejectProposal(p)}
              >
                Reject
              </button>
            </div>
          </div>
        ))}

        {conflicts.map((c) => (
          <div key={c.uid} className="br-prop">
            <div>
              <strong>Conflict: {c.label}</strong>
            </div>
            <div>Original: &ldquo;{c.original}&rdquo;</div>
            <div>
              Reply: &ldquo;{c.reply}&rdquo;{c.vague ? ' (also vague)' : ''}
            </div>
            <p className="br-mute" style={{ marginTop: 6 }}>
              The tool does not decide who is right.
            </p>
            <div className="br-row">
              <button
                type="button"
                className="br-btn br-pri"
                disabled={busyId === c.uid}
                onClick={() => handleUseConflictReply(c)}
              >
                {busyId === c.uid ? 'Applying…' : 'Use the reply'}
              </button>
              <button
                type="button"
                className="br-btn"
                disabled={busyId === c.uid}
                onClick={() => handleKeepOriginal(c)}
              >
                Keep the original
              </button>
            </div>
          </div>
        ))}

        {unassigned.length > 0 && (
          <div className="br-prop">
            <strong>Unassigned client statements</strong>
            <ul className="br-hist">
              {unassigned.map((statement, idx) => (
                <li key={`${idx}-${statement.slice(0, 16)}`}>{statement}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <h3 style={{ marginTop: 18 }}>Change history</h3>
      <ul className="br-hist" id="hist">
        {changeHistory.length === 0 ? (
          <li className="br-mute">No changes yet.</li>
        ) : (
          changeHistory.map((entry, idx) => <li key={`${idx}-${entry.slice(0, 20)}`}>{entry}</li>)
        )}
      </ul>
    </section>
  );
}
