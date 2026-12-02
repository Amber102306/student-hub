import { useState } from 'react';
import { Eye, EyeOff, Moon, Sun } from 'lucide-react';
import { ADMIN, DEMO_STUDENT } from './data';
import { api, setToken } from './api';
import { buildSession } from './store';

function PasswordInput({ id, value, onChange, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <div className="password-input-wrapper">
      <input id={id} type={show ? 'text' : 'password'} value={value} onChange={onChange} className="password-field" autoComplete={autoComplete} required />
      <button type="button" className="eye-icon-btn" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}

export default function Login({ theme, toggleTheme, onLogin, notify }) {
  const [role, setRole] = useState('student');
  const [email, setEmail] = useState(DEMO_STUDENT.email);
  const [password, setPassword] = useState(DEMO_STUDENT.password);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const demo = role === 'admin' ? ADMIN : DEMO_STUDENT;

  const switchRole = (next) => {
    const d = next === 'admin' ? ADMIN : DEMO_STUDENT;
    setRole(next);
    setEmail(d.email);
    setPassword(d.password);
    setError('');
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api.post('/auth/login', { email: email.trim(), password });
      // The Admin tab only accepts admins. The Student tab only accepts students.
      if (res.user.role !== role) throw new Error('Wrong email or password. Please try again.');
      setToken(res.token);
      onLogin(buildSession(res));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-container">
      <button className="login-theme-btn" onClick={toggleTheme} aria-label="Toggle theme">
        {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
      </button>

      <div className="login-box">
            <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>
              {role === 'admin' ? 'Admin Login' : 'Welcome Back'}
            </h2>
            <p className="login-subtitle">Please enter your email and password to sign in. Accounts are made by the admin.</p>

            <form onSubmit={handleLogin} style={{ marginTop: '2rem' }}>
              {error && <div className="form-error" role="alert">{error}</div>}
              <div className="form-group">
                <label htmlFor="login-email">School Email</label>
                <input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
              </div>
              <div className="form-group">
                <label htmlFor="login-password">Password</label>
                <PasswordInput id="login-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              </div>
              <button type="submit" className="login-submit-btn" disabled={busy}>{busy ? 'Please wait...' : 'Log In'}</button>
            </form>

            <div className="login-footer">
              <p className="login-footer-text" style={{ marginTop: '0.5rem' }}>
                {role === 'student' ? 'Are you an Administrator? ' : 'Are you a student? '}
                <span className="login-link" role="button" tabIndex={0} onClick={() => switchRole(role === 'student' ? 'admin' : 'student')} onKeyDown={(e) => e.key === 'Enter' && switchRole(role === 'student' ? 'admin' : 'student')}>
                  {role === 'student' ? 'Login as Admin here' : 'Login as Student here'}
                </span>
              </p>
            </div>
      </div>
    </div>
  );
}
