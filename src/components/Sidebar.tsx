import {
  Bookmark,
  FileText,
  GraduationCap,
  LogIn,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import { AppMode, ChatThread, NoteDocument } from '../types';
import { ShynLogo } from './ShynLogo';

export interface SidebarViewer {
  id: string;
  name: string;
  email: string;
}

interface SidebarProps {
  isOpen: boolean;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  mode: AppMode;
  onSelectMode: (mode: AppMode) => void;
  threads: ChatThread[];
  activeThreadId: string | null;
  onSelectThread: (id: string) => void;
  onNewChat: () => void;
  onDeleteThread: (id: string) => void;
  notes: NoteDocument[];
  activeNoteId: string;
  onSelectNote: (id: string) => void;
  bookmarkCount: number;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenSettings: () => void;
  viewer?: SidebarViewer | null;
  onOpenAuth?: () => void;
  onSignOut?: () => void;
}

function groupThreadsByDate(threads: ChatThread[]): { label: string; items: ChatThread[] }[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;

  const today: ChatThread[] = [];
  const week: ChatThread[] = [];
  const earlier: ChatThread[] = [];

  for (const thread of threads) {
    const ts = new Date(thread.updatedAt).getTime();
    if (ts >= startOfToday) {
      today.push(thread);
    } else if (ts >= sevenDaysAgo) {
      week.push(thread);
    } else {
      earlier.push(thread);
    }
  }

  const groups: { label: string; items: ChatThread[] }[] = [];
  if (today.length > 0) groups.push({ label: 'Today', items: today });
  if (week.length > 0) groups.push({ label: 'Previous 7 days', items: week });
  if (earlier.length > 0) groups.push({ label: 'Earlier', items: earlier });
  return groups;
}

export function Sidebar({
  isOpen,
  isCollapsed,
  onToggleCollapse,
  onCloseMobile,
  mode,
  onSelectMode,
  threads,
  activeThreadId,
  onSelectThread,
  onNewChat,
  onDeleteThread,
  notes,
  activeNoteId,
  onSelectNote,
  bookmarkCount,
  searchQuery,
  onSearchChange,
  onOpenSettings,
  viewer,
  onOpenAuth,
  onSignOut,
}: SidebarProps) {
  const q = searchQuery.trim().toLowerCase();
  const filteredThreads = threads.filter((t) =>
    !q ||
    t.title.toLowerCase().includes(q) ||
    t.messages.some((m) => m.content.toLowerCase().includes(q))
  );
  const filteredNotes = notes.filter(
    (n) => !q || n.title.toLowerCase().includes(q) || n.subject.toLowerCase().includes(q)
  );
  const threadGroups = groupThreadsByDate(filteredThreads);

  return (
    <>
      {isOpen ? (
        <div className="sidebar-backdrop" onClick={onCloseMobile} aria-hidden="true" />
      ) : null}

      <aside
        className={`sidebar ${isOpen ? 'open' : ''} ${isCollapsed ? 'collapsed' : ''}`}
        aria-label="Workspace navigation"
      >
        <div className="sidebar-header">
          <button
            type="button"
            className="brand-mark-btn"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            aria-label="ShynGPT Home"
          >
            <span className="brand-avatar" aria-hidden="true">
              <ShynLogo variant="mark" />
            </span>
            <span className="brand-label">ShynGPT</span>
          </button>

          <div style={{ display: 'flex', gap: 2 }}>
            <button
              type="button"
              className="icon-btn desktop-only-btn"
              onClick={onToggleCollapse}
              title={isCollapsed ? 'Expand sidebar' : 'Collapse to icon rail'}
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {isCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              onClick={onCloseMobile}
              aria-label="Close sidebar"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <nav className="sidebar-actions" aria-label="Primary actions">
          <button
            type="button"
            className={`sidebar-action-btn primary ${
              mode === 'chat' && !activeThreadId ? 'active' : ''
            }`}
            title="New chat"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
          >
            <span className="nav-item-left">
              <SquarePen size={15} />
              <span className="nav-label">New chat</span>
            </span>
          </button>

          <button
            type="button"
            className={`sidebar-action-btn ${mode === 'notes-proof' ? 'active' : ''}`}
            title={`Study mode (${notes.length})`}
            onClick={() => {
              onSelectMode('notes-proof');
              onCloseMobile();
            }}
          >
            <span className="nav-item-left">
              <GraduationCap size={15} />
              <span className="nav-label">Study mode</span>
            </span>
            <span className="nav-badge">{notes.length}</span>
          </button>

          <button
            type="button"
            className={`sidebar-action-btn ${mode === 'saved' ? 'active' : ''}`}
            title={`Saved cards (${bookmarkCount})`}
            onClick={() => {
              onSelectMode('saved');
              onCloseMobile();
            }}
          >
            <span className="nav-item-left">
              <Bookmark size={15} />
              <span className="nav-label">Saved cards</span>
            </span>
            {bookmarkCount > 0 ? <span className="nav-badge">{bookmarkCount}</span> : null}
          </button>
        </nav>

        <div className="sidebar-search">
          <div className="search-input-wrap">
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search chats &amp; notes..."
              aria-label="Search chats and study notes"
            />
          </div>
        </div>

        <div className="sidebar-scroll">
          <div>
            {threadGroups.length === 0 ? (
              <div className="sidebar-empty-hint">
                {q ? 'No matching chats' : 'Your conversations will appear here'}
              </div>
            ) : (
              threadGroups.map((group) => (
                <div key={group.label} className="sidebar-group">
                  <div className="sidebar-section-label">
                    <span>{group.label}</span>
                  </div>
                  <div className="sidebar-list">
                    {group.items.map((thread) => (
                      <div className="list-row" key={thread.id}>
                        <button
                          type="button"
                          className={`list-row-btn ${
                            mode === 'chat' && activeThreadId === thread.id ? 'active' : ''
                          }`}
                          onClick={() => {
                            onSelectThread(thread.id);
                            onSelectMode('chat');
                            onCloseMobile();
                          }}
                        >
                          <span className="truncate">{thread.title}</span>
                        </button>
                        <button
                          type="button"
                          className="row-delete-btn"
                          onClick={() => onDeleteThread(thread.id)}
                          aria-label={`Delete chat ${thread.title}`}
                          title="Delete chat"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          {mode === 'notes-proof' || q ? (
            <div className="sidebar-group">
              <div className="sidebar-section-label">
                <span>Study materials</span>
              </div>
              <div className="sidebar-list">
                {filteredNotes.length === 0 ? (
                  <div className="sidebar-empty-hint">No matching notes</div>
                ) : (
                  filteredNotes.map((note) => (
                    <div className="list-row" key={note.id}>
                      <button
                        type="button"
                        className={`list-row-btn ${
                          mode === 'notes-proof' && activeNoteId === note.id ? 'active' : ''
                        }`}
                        onClick={() => {
                          onSelectNote(note.id);
                          onSelectMode('notes-proof');
                          onCloseMobile();
                        }}
                      >
                        <FileText size={14} style={{ flexShrink: 0 }} />
                        <span className="truncate">{note.title}</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </div>

        <div className="sidebar-footer">
          {viewer ? (
            <div className="sidebar-user-row">
              <button
                type="button"
                className="sidebar-profile-btn"
                onClick={() => {
                  onOpenSettings();
                  onCloseMobile();
                }}
                title={`${viewer.name} (${viewer.email}) — Open Settings`}
              >
                <span className="profile-badge" aria-hidden="true">
                  {viewer.name.charAt(0).toUpperCase()}
                </span>
                <span className="profile-info">
                  <span className="profile-name truncate">{viewer.name}</span>
                  <span className="profile-sub truncate">{viewer.email}</span>
                </span>
                <Settings size={15} style={{ flexShrink: 0, color: 'var(--color-text-muted)' }} />
              </button>
              {onSignOut ? (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onSignOut}
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut size={15} />
                </button>
              ) : null}
            </div>
          ) : (
            <div className="sidebar-user-row">
              {onOpenAuth ? (
                <button
                  type="button"
                  className="sidebar-profile-btn"
                  onClick={() => {
                    onOpenAuth();
                    onCloseMobile();
                  }}
                >
                  <span className="profile-badge" aria-hidden="true">
                    <LogIn size={13} />
                  </span>
                  <span className="profile-info">
                    <span className="profile-name">Sign in to sync</span>
                    <span className="profile-sub">Save chats forever</span>
                  </span>
                </button>
              ) : null}
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  onOpenSettings();
                  onCloseMobile();
                }}
                title="Settings"
                aria-label="Settings"
              >
                <Settings size={15} />
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
