import { useState } from 'react';
import { api } from './api';
import { DEFAULT_PASSWORD, PASSWORD_HINT, passwordProblem } from './data';

// Shown right after the first login with the default password. The user cannot skip it.
export default function ChangePasswordScreen({ onDone, onLogout, notify }) {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const problem = passwordProblem(form.next);
    if (problem) return setError(problem);
    if (form.next === DEFAULT_PASSWORD) return setError('Please choose a password other than the default one.');
    if (form.next === form.current) return setError('New password must be different from the current one.');
    if (form.next !== form.confirm) return setError('New passwords do not match.');
    setBusy(true);
    try {
      await api.put('/auth/password', { current: form.current, next: form.next });
      notify('Password changed. Welcome!');
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const fields = [
    { name: 'current', label: 'Current (temporary) Password', autoComplete: 'current-password' },
    { name: 'next', label: 'New Password', autoComplete: 'new-password', hint: PASSWORD_HINT },
    { name: 'confirm', label: 'Confirm New Password', autoComplete: 'new-password' },
  ];

  return (
    <div className="login-container">
      <div className="login-box">
        <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Change Your Password</h2>
        <p className="login-subtitle">You are using a temporary password. Please choose a new one to continue.</p>
        <form onSubmit={submit} style={{ marginTop: '2rem' }}>
          {error && <div className="form-error" role="alert">{error}</div>}
          {fields.map((f) => (
            <div className="form-group" key={f.name}>
              <label htmlFor={`cp-${f.name}`}>{f.label}</label>
              <input id={`cp-${f.name}`} name={f.name} type="password" value={form[f.name]} onChange={set} autoComplete={f.autoComplete} required />
              {f.hint && <small className="form-hint">{f.hint}</small>}
            </div>
          ))}
          <button type="submit" className="login-submit-btn" disabled={busy}>{busy ? 'Please wait...' : 'Save New Password'}</button>
        </form>
        <div className="login-footer">
          <p className="login-footer-text">
            <span className="login-link" role="button" tabIndex={0} onClick={onLogout} onKeyDown={(e) => e.key === 'Enter' && onLogout()}>Log out</span>
          </p>
        </div>
      </div>
    </div>
  );
}
