import { useEffect, useState } from 'react';
import { X, LogOut, Moon, Sun, ChevronDown, Plus, LayoutGrid, Bell } from 'lucide-react';
import { DAYS, dayShort, timeRange, sortMeetings, timeAgo } from './data';

// locked: the pop-up can only be closed by its own buttons (used when closing would lose something, like a one-time password).
export function Modal({ title, onClose, wide, locked, children }) {
  useEffect(() => {
    if (locked) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, locked]);

  return (
    <div className="modal-overlay" onMouseDown={(e) => !locked && e.target === e.currentTarget && onClose()}>
      <div className={`modal-content ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <h2>{title}</h2>
          {!locked && <button type="button" className="close-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>}
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmModal({ title, message, confirmLabel = 'Delete', danger = true, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose}>
      <div>{message}</div>
      <div className="modal-actions">
        <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
        <button type="button" className={danger ? 'btn-danger' : 'btn-primary'} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

// ----- Collapsible groups (dropdown sections) -----
// useGroups keeps track of which groups are open. defaultOpen decides the start state.
export function useGroups(defaultOpen = false) {
  const [state, setState] = useState({});
  return {
    isOpen: (k) => state[k] ?? defaultOpen,
    toggle: (k) => setState((s) => ({ ...s, [k]: !(s[k] ?? defaultOpen) })),
    setAll: (keys, value) => setState(Object.fromEntries(keys.map((k) => [k, value]))),
  };
}

export function Group({ title, subtitle, meta, open, onToggle, children }) {
  return (
    <section className="group">
      <button type="button" className="group-header" aria-expanded={open} onClick={onToggle}>
        <ChevronDown size={18} className="group-chevron" style={{ transform: open ? 'none' : 'rotate(-90deg)' }} />
        <span className="group-title">
          <strong>{title}</strong>
          {subtitle && <small className="muted">{subtitle}</small>}
        </span>
        <span className="group-meta">{meta}</span>
      </button>
      {open && <div className="group-body">{children}</div>}
    </section>
  );
}

export function GroupToolbar({ label, onExpand, onCollapse }) {
  return (
    <div className="group-toolbar no-print">
      <span className="muted">{label}</span>
      <span>
        <button type="button" className="link-btn" onClick={onExpand}>Expand all</button>
        <button type="button" className="link-btn" onClick={onCollapse}>Collapse all</button>
      </span>
    </div>
  );
}

// Shows every time slot of a class, one per line: "Mon 01:00PM - 03:00PM - 409MB"
export function Meetings({ meetings, rooms = true }) {
  return (
    <div className="meeting-list">
      {sortMeetings(meetings).map((m, i) => (
        <div key={i}>
          <strong>{dayShort(m.day)}</strong> {timeRange(m)}
          {rooms && <span className="muted"> - {m.room}</span>}
        </div>
      ))}
    </div>
  );
}

// A class can meet many times a week. Each row is one time slot.
function MeetingsField({ field, value, onChange }) {
  const rows = value || [];
  const set = (next) => onChange({ target: { name: field.name, value: next } });
  const update = (i, key, v) => set(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  return (
    <div className="form-group">
      <label>{field.label}</label>
      {rows.map((m, i) => (
        <div className="meeting-row" key={i}>
          <select aria-label="Day" value={m.day} onChange={(e) => update(i, 'day', e.target.value)} required>
            {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <input type="time" aria-label="Start time" value={m.start} onChange={(e) => update(i, 'start', e.target.value)} required />
          <input type="time" aria-label="End time" value={m.end} onChange={(e) => update(i, 'end', e.target.value)} required />
          <input aria-label="Room" placeholder="409MB" value={m.room} onChange={(e) => update(i, 'room', e.target.value)} required />
          <button type="button" className="action-delete" aria-label="Remove time slot" disabled={rows.length === 1} onClick={() => set(rows.filter((_, j) => j !== i))}>
            <X size={16} />
          </button>
        </div>
      ))}
      <button
        type="button" className="btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}
        onClick={() => set([...rows, { day: 'Monday', start: '', end: '', room: rows[rows.length - 1]?.room || '' }])}
      >
        <Plus size={14} /> Add time slot
      </button>
      {field.hint && <small className="form-hint">{field.hint}</small>}
    </div>
  );
}

// field = { name, label, type, options, optional, placeholder, hint, min, max, step }
export function Field({ field, value, onChange }) {
  if (field.type === 'meetings') return <MeetingsField field={field} value={value} onChange={onChange} />;
  const id = `field-${field.name}`;
  const common = { id, name: field.name, value: value ?? '', onChange, required: !field.optional, disabled: field.disabled };
  return (
    <div className="form-group">
      <label htmlFor={id}>{field.label}{field.optional && !field.hideOptional && ' (optional)'}</label>
      {field.type === 'select' ? (
        <select {...common}>
          <option value="" disabled>Select...</option>
          {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : (
        <input
          {...common}
          type={field.type || 'text'}
          placeholder={field.placeholder}
          min={field.min}
          max={field.max}
          step={field.step}
          autoComplete={field.autoComplete}
        />
      )}
      {field.hint && <small className="form-hint">{field.hint}</small>}
    </div>
  );
}

// A stat card on a dashboard. Every card opens the page it is about.
export function StatCard({ label, onClick, children }) {
  return (
    <div className="stat-card clickable" role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => e.key === 'Enter' && onClick()}>
      <p className="stat-label">{label}</p>
      <div className="stat-value">{children}</div>
    </div>
  );
}

const TONE = { pending: 'yellow', enrolled: 'green', rejected: 'red', passed: 'green', failed: 'red' };

export function Badge({ status, children }) {
  const label = children ?? status.charAt(0).toUpperCase() + status.slice(1);
  return <span className={`stat-badge badge-${TONE[status] || 'blue'}`}>{label}</span>;
}

export function EmptyState({ title, text, children }) {
  return (
    <div className="empty-state">
      {title && <h3>{title}</h3>}
      <p>{text}</p>
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <header className="page-header page-header-row">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {children && <div className="no-print">{children}</div>}
    </header>
  );
}

function MockLogo() {
  return (
    <svg viewBox="0 0 40 46" width="30" height="34" aria-hidden="true">
      <path d="M20 2 L37 8 V24 C37 34 29 41 20 44 C11 41 3 34 3 24 V8 Z" fill="#1E293B" stroke="#FFD21F" strokeWidth="2" />
      <text x="20" y="29" textAnchor="middle" fontSize="18" fontWeight="700" fill="#FFD21F">N</text>
    </svg>
  );
}

// notifications = [{ id, text, page, read, createdAt }]. They are saved on the server when the action happens.
function TopBar({ title, sidebarOpen, onToggleSidebar, notifications = [], onReadNotifications, onNav }) {
  const [bellOpen, setBellOpen] = useState(false);
  const [wasUnread, setWasUnread] = useState(new Set()); // which ones were new when the panel was opened
  const unread = notifications.filter((n) => !n.read).length;

  const toggle = () => {
    if (!bellOpen) {
      setWasUnread(new Set(notifications.filter((n) => !n.read).map((n) => n.id)));
      if (unread) onReadNotifications?.();
    }
    setBellOpen((o) => !o);
  };

  useEffect(() => {
    if (!bellOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setBellOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bellOpen]);

  return (
    <header className="top-header no-print">
      <div className="top-header-left">
        <button
          type="button" className="top-icon-btn" onClick={onToggleSidebar}
          aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'} aria-expanded={sidebarOpen}
        >
          <LayoutGrid size={22} />
        </button>
        <div className="top-header-brand"><MockLogo /> {title}</div>
      </div>

      <div className="notif-wrap">
        <button type="button" className="top-icon-btn notif-btn" aria-label={`Notifications${unread ? `, ${unread} new` : ''}`} onClick={toggle}>
          <Bell size={20} />
          {unread > 0 && <span className="notif-badge">{unread > 9 ? '9+' : unread}</span>}
        </button>
        {bellOpen && (
          <>
            <div className="notif-backdrop" onClick={() => setBellOpen(false)} />
            <div className="notif-panel" role="dialog" aria-label="Notifications">
              <h4>Notifications</h4>
              {notifications.length === 0 ? (
                <p className="muted">Nothing new yet.</p>
              ) : (
                <ul className="notif-list">
                  {notifications.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button" className={`notif-item ${wasUnread.has(n.id) ? 'unread' : ''}`}
                        onClick={() => { setBellOpen(false); onNav?.(n.page); }}
                      >
                        <span>{n.text}</span>
                        <small className="muted">{timeAgo(n.createdAt)}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </header>
  );
}

// One layout for both portals: sidebar + main area.
// sections = [{ label?, items: [{ key, label, icon, count? }] }]
export function Shell({ brand, headerTitle, notifications, onReadNotifications, userLabel, sections, active, onNav, theme, toggleTheme, onLogout, children }) {
  const [closed, setClosed] = useState({});
  const [sidebarOpen, setSidebarOpen] = useState(true);

  return (
    <>
  <TopBar title={headerTitle} notifications={notifications} onReadNotifications={onReadNotifications} onNav={onNav} sidebarOpen={sidebarOpen} onToggleSidebar={() => setSidebarOpen((o) => !o)} />
  <div className="dashboard-layout">
      <aside className={`sidebar ${sidebarOpen ? '' : 'collapsed'}`}>
        <div className="sidebar-header">
          <h2>{brand}</h2>
          <p className="sidebar-user">{userLabel}</p>
        </div>
        <nav className="sidebar-nav">
          {sections.map((s, i) => (
            <div key={i}>
              {s.label && (
                <button
                  type="button"
                  className="nav-group-header"
                  aria-expanded={!closed[s.label]}
                  onClick={() => setClosed((c) => ({ ...c, [s.label]: !c[s.label] }))}
                >
                  <span>{s.label}</span>
                  <ChevronDown size={16} style={{ transform: closed[s.label] ? 'rotate(-90deg)' : 'none' }} />
                </button>
              )}
              {!closed[s.label] &&
                s.items.map((it) => {
                  const Icon = it.icon;
                  return (
                    <a
                      key={it.key}
                      href="#"
                      className={`nav-item ${active === it.key ? 'active' : ''}`}
                      onClick={(e) => { e.preventDefault(); onNav(it.key); }}
                    >
                      <Icon size={18} /> {it.label}
                      {it.count > 0 && <span className="nav-count">{it.count}</span>}
                    </a>
                  );
                })}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <button className="theme-toggle-btn" onClick={toggleTheme}>
            {theme === 'light' ? <><Moon size={18} /> Dark Mode</> : <><Sun size={18} /> Light Mode</>}
          </button>
          <button className="logout-btn" onClick={onLogout}><LogOut size={18} /> Logout</button>
        </div>
      </aside>
      <main className="main-content"><div key={String(active)} className="page-enter">{children}</div></main>
    </div>
  </>
  );
}
