import { useState } from 'react';
import { Search, Plus, Upload, Edit2, Trash2, ChevronLeft, ChevronRight } from 'lucide-react';
import { Modal, ConfirmModal, Field, EmptyState, Group, GroupToolbar, useGroups } from './components';

const PAGE_SIZE = 8;

/*
  One page for Add / Edit / Delete / Search / Bulk import.
  Props:
    noun        "Student"
    rows        list of records
    columns     [{ label, render(row) }]
    fields      form fields (see Field in components.jsx)
    searchText  (row) => string to search in
    onAdd(values), onEdit(id, values), onDelete(id)
    validate    (values, editingRow, batch) => error string or null
    canDelete   (row) => string (reason it is blocked) or null
    deleteNote  (row) => extra warning text
    nameOf      (row) => name shown in the delete message
    bulk        { fields: [names in CSV order], hint, defaults, onImport(list) }
    groupBy     { keyOf(row), title(key), subtitle?(key), meta?(key, rows) } shows rows in dropdown groups
    extraActions (row) => buttons shown before Edit / Delete in the Actions column (return null for none)
*/
export default function CrudPage({
  noun, rows, columns, fields, searchText, onAdd, onEdit, onDelete,
  validate, canDelete, deleteNote, nameOf = (r) => r.name, bulk, groupBy, notify, extraActions,
}) {
  const ui = useGroups(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null); // { type: 'add' | 'edit' | 'delete' | 'bulk', row }
  const [form, setForm] = useState({});
  const [error, setError] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [busy, setBusy] = useState(false);

  const q = query.trim().toLowerCase();
  const filtered = q ? rows.filter((r) => searchText(r).toLowerCase().includes(q)) : rows;
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const start = (current - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  const blank = () =>
    Object.fromEntries(fields.map((f) => [f.name, f.default === undefined ? '' : JSON.parse(JSON.stringify(f.default))]));
  const wide = fields.some((f) => f.type === 'meetings');
  const clean = (values) =>
    Object.fromEntries(
      fields.map((f) => {
        let v = values[f.name] ?? '';
        if (typeof v === 'string') v = v.trim();
        if (f.type === 'number' && v !== '') v = Number(v);
        return [f.name, v];
      })
    );

  const open = (type, row = null) => {
    setError('');
    setBulkText('');
    setForm(type === 'edit' ? { ...row } : blank());
    setModal({ type, row });
  };
  const close = () => setModal(null);
  const change = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const values = clean(form);
    const err = validate?.(values, modal.row, []);
    if (err) return setError(err);
    setBusy(true);
    try {
      if (modal.type === 'add') await onAdd(values);
      else await onEdit(modal.row.id, values);
      notify(`${noun} ${modal.type === 'add' ? 'added' : 'updated'}.`);
      close();
    } catch (e2) {
      setError(e2.message); // message from the server
    } finally {
      setBusy(false);
    }
  };

  const readFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setBulkText(String(reader.result));
    reader.readAsText(file);
  };

  const importBulk = async () => {
    const header = fields.find((f) => f.name === bulk.fields[0])?.label.toLowerCase();
    const lines = bulkText.split('\n').map((l) => l.trim()).filter(Boolean);
    const good = [];
    let bad = 0;
    lines.forEach((line, i) => {
      const cells = line.split(',').map((c) => c.trim());
      if (i === 0 && cells[0].toLowerCase() === header) return; // skip header row
      const raw = { ...blank(), ...(bulk.defaults || {}) };
      bulk.fields.forEach((name, k) => { raw[name] = cells[k] || ''; });
      const values = clean(raw);
      const missing = fields.some((f) => !f.optional && values[f.name] === '');
      if (missing || validate?.(values, null, good)) { bad += 1; return; }
      good.push(values);
    });
    if (!good.length) return setError('No valid rows found. Check the format and try again.');
    setBusy(true);
    try {
      const res = await bulk.onImport(good);
      const made = res?.created ?? good.length;
      const skipped = bad + (res?.skipped?.length || 0);
      notify(`Imported ${made} ${noun.toLowerCase()}(s)${skipped ? `, skipped ${skipped} invalid row(s)` : ''}.`);
      close();
    } catch (e2) {
      setError(e2.message);
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    try {
      await onDelete(modal.row.id);
      notify(`${noun} deleted.`);
    } catch (e2) {
      notify(e2.message, 'error');
    }
    close();
  };

  const blocked = modal?.type === 'delete' ? canDelete?.(modal.row) : null;

  // One table. Used for the whole list, or for one group.
  const renderTable = (list, offset = 0) => (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>#</th>
            {columns.map((c) => <th key={c.label}>{c.label}</th>)}
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {list.map((row, i) => (
            <tr key={row.id}>
              <td>{offset + i + 1}</td>
              {columns.map((c) => <td key={c.label}>{c.render(row)}</td>)}
              <td>
                <div className="actions-cell">
                  {extraActions?.(row)}
                  <button className="action-edit" title="Edit" aria-label={`Edit ${nameOf(row)}`} onClick={() => open('edit', row)}><Edit2 size={16} /></button>
                  <button className="action-delete" title="Delete" aria-label={`Delete ${nameOf(row)}`} onClick={() => open('delete', row)}><Trash2 size={16} /></button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const emptyText = q ? 'No results. Try a different search.' : `No ${noun.toLowerCase()}s yet. Click "Add New" to create one.`;

  const groupList = groupBy
    ? Object.entries(
        filtered.reduce((m, r) => {
          (m[groupBy.keyOf(r)] ||= []).push(r);
          return m;
        }, {})
      )
        .map(([key, list]) => ({ key, list, title: groupBy.title(key) }))
        .sort((a, b) => a.title.localeCompare(b.title))
    : [];
  const groupKeys = groupList.map((g) => g.key);

  return (
    <>
      <div className="toolbar no-print">
        <div className="search-bar">
          <input
            type="text"
            placeholder={`Search ${noun.toLowerCase()}s...`}
            aria-label={`Search ${noun.toLowerCase()}s`}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(1); }}
          />
          <div className="btn-icon"><Search size={18} /></div>
        </div>
        <div className="action-buttons">
          <button className="btn-primary" onClick={() => open('add')}><Plus size={18} /> Add New</button>
          {bulk && <button className="btn-secondary" onClick={() => open('bulk')}><Upload size={18} /> Add Multiple</button>}
        </div>
      </div>

      {groupBy ? (
        <>
          <GroupToolbar
            label={`${filtered.length} ${noun.toLowerCase()}(s) in ${groupList.length} group(s)`}
            onExpand={() => ui.setAll(groupKeys, true)}
            onCollapse={() => ui.setAll(groupKeys, false)}
          />
          {groupList.length === 0 && <div className="table-container"><EmptyState text={emptyText} /></div>}
          {groupList.map((g) => (
            <Group
              key={g.key}
              title={g.title}
              subtitle={groupBy.subtitle?.(g.key)}
              meta={groupBy.meta ? groupBy.meta(g.key, g.list) : <span className="count-pill">{g.list.length}</span>}
              open={q ? true : ui.isOpen(g.key)} // open every group while searching
              onToggle={() => ui.toggle(g.key)}
            >
              {renderTable(g.list)}
            </Group>
          ))}
        </>
      ) : (
        <div className="table-container">
          {renderTable(visible, start)}
          {visible.length === 0 && <EmptyState text={emptyText} />}
          {pages > 1 && ( // the pager only shows when there is more than one page
            <div className="table-footer">
              <span>Showing {start + 1}-{start + visible.length} of {filtered.length}</span>
              <div className="pager">
                <button className="action-edit" aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft size={16} /></button>
                <span>Page {current} of {pages}</span>
                <button className="action-edit" aria-label="Next page" disabled={current === pages} onClick={() => setPage(current + 1)}><ChevronRight size={16} /></button>
              </div>
            </div>
          )}
        </div>
      )}

      {(modal?.type === 'add' || modal?.type === 'edit') && (
        <Modal title={`${modal.type === 'add' ? 'Add New' : 'Edit'} ${noun}`} onClose={close} wide={wide}>
          <form onSubmit={submit}>
            {error && <div className="form-error" role="alert">{error}</div>}
            {fields.map((f) => <Field key={f.name} field={f} value={form[f.name]} onChange={change} />)}
            <div className="modal-actions">
              <button type="button" className="btn-cancel" onClick={close}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving...' : `Save ${noun}`}</button>
            </div>
          </form>
        </Modal>
      )}

      {modal?.type === 'bulk' && (
        <Modal title={`Add Multiple ${noun}s`} onClose={close}>
          {error && <div className="form-error" role="alert">{error}</div>}
          <p style={{ marginBottom: '0.75rem' }}>Upload a CSV file or paste one {noun.toLowerCase()} per line.</p>
          <p className="form-hint" style={{ marginBottom: '0.75rem' }}>Order: {bulk.hint}</p>
          <input type="file" accept=".csv,.txt" onChange={readFile} style={{ marginBottom: '0.75rem' }} />
          <textarea
            className="bulk-textarea"
            rows="6"
            placeholder={bulk.hint}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
          />
          {bulk.note && <p className="form-hint">{bulk.note}</p>}
          <div className="modal-actions">
            <button type="button" className="btn-cancel" onClick={close}>Cancel</button>
            <button type="button" className="btn-primary" onClick={importBulk} disabled={!bulkText.trim() || busy}>Import Data</button>
          </div>
        </Modal>
      )}

      {modal?.type === 'delete' && blocked && (
        <Modal title="Cannot Delete" onClose={close}>
          <p>{blocked}</p>
          <div className="modal-actions"><button type="button" className="btn-primary" onClick={close}>OK</button></div>
        </Modal>
      )}

      {modal?.type === 'delete' && !blocked && (
        <ConfirmModal
          title="Confirm Delete"
          message={
            <p>
              Delete <strong>{nameOf(modal.row)}</strong>? It moves to the Archive, where you can restore it anytime.
              {deleteNote?.(modal.row) && <> {deleteNote(modal.row)}</>}
            </p>
          }
          onConfirm={confirmDelete}
          onClose={close}
        />
      )}
    </>
  );
}
