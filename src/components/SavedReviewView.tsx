import { BookOpen, Trash2 } from 'lucide-react';
import { SavedBookmark } from '../types';
import { MessageContent } from './MessageContent';

interface SavedReviewViewProps {
  bookmarks: SavedBookmark[];
  onDeleteBookmark: (id: string) => void;
  onOpenNote: (noteId: string, citationId?: number) => void;
}

export function SavedReviewView({
  bookmarks,
  onDeleteBookmark,
  onOpenNote,
}: SavedReviewViewProps) {
  return (
    <div className="saved-view">
      <div className="saved-grid">
        <div className="saved-header-row">
          <div>
            <h2 className="saved-title">Saved Cards</h2>
            <p className="composer-hint" style={{ margin: '4px 0 0' }}>
              Pinned answers and verified source citations saved from Study Mode for exam revision.
            </p>
          </div>
        </div>

        {bookmarks.length === 0 ? (
          <div className="abstention-card">
            <h3>No saved cards yet</h3>
            <p>
              Ask a question inside <strong>Study Mode</strong> and click{' '}
              <strong>Save for review</strong> on any verified answer to build your revision sheet.
            </p>
            <div>
              <button type="button" className="accent-btn" onClick={() => onOpenNote('')}>
                <BookOpen size={13} />
                <span>Go to Study Mode</span>
              </button>
            </div>
          </div>
        ) : (
          bookmarks.map((item) => (
            <article key={item.id} className="saved-card">
              <div className="msg-meta-row saved-card-header">
                <span className="proof-chip truncate">{item.noteTitle}</span>
                <div className="saved-card-actions">
                  <button
                    type="button"
                    className="outline-btn"
                    onClick={() => onOpenNote(item.noteId, item.citations[0]?.id)}
                  >
                    <BookOpen size={13} />
                    <span>Open note</span>
                  </button>
                  <button
                    type="button"
                    className="outline-btn"
                    onClick={() => onDeleteBookmark(item.id)}
                    aria-label="Remove saved card"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <strong className="saved-question">{item.question}</strong>
              <MessageContent
                text={item.answer}
                showCitations
                onCiteClick={(cid) => onOpenNote(item.noteId, cid)}
              />

              {item.citations && item.citations.length > 0 ? (
                <div className="saved-citations">
                  <span className="saved-citations-label">Verified sources</span>
                  <div className="saved-citations-list">
                    {item.citations.map((cite, idx) => (
                      <button
                        key={`${cite.id}-${idx}`}
                        type="button"
                        className="saved-cite-row"
                        onClick={() => onOpenNote(item.noteId, cite.id)}
                        title={`Open passage [${cite.id}] in ${item.noteTitle}`}
                      >
                        <span className="cite-badge">{cite.id}</span>
                        <span className="saved-cite-quote">
                          {cite.quote || `Jump to passage [${cite.id}]`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
