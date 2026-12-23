import { useEffect, useState } from 'react';
import { LockKeyhole, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import App from '../App';
import { navigate } from '../router';

interface Session {
  authenticated: boolean;
  username: string | null;
}

export default function AuthGate() {
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.session().then((result) => { if (active) setSession(result); })
      .catch(() => { if (active) setError('Unable to reach ThreatLens. Please retry.'); })
      .finally(() => { if (active) setChecking(false); });
    const expired = () => setSession({ authenticated: false, username: null });
    window.addEventListener('threatlens-session-expired', expired);
    return () => { active = false; window.removeEventListener('threatlens-session-expired', expired); };
  }, []);

  async function logout() {
    await api.logout();
    setSession({ authenticated: false, username: null });
    navigate('/login');
  }

  if (checking) return <div className="auth-loading">Checking ThreatLens session…</div>;
  if (session?.authenticated) {
    return <App username={session.username || 'admin'} onLogout={logout}
      onPasswordChanged={() => {
        setSession({ authenticated: false, username: null });
        navigate('/login');
      }} />;
  }
  return <Login onLogin={(username) => { setSession({ authenticated: true, username }); navigate('/'); }}
    initialError={error} />;
}

function Login({ onLogin, initialError }: { onLogin: (username: string) => void; initialError: string }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const result = await api.login(username, password);
      setPassword('');
      onLogin(result.username);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-screen">
    <section className="auth-card panel">
      <div className="auth-mark"><ShieldCheck size={26} /></div>
      <span className="eyebrow">ThreatLens · CTI Command</span>
      <h1>Sign in</h1>
      <p>Access your threat intelligence workspace.</p>
      <form onSubmit={(event) => void submit(event)} className="form-stack">
        <label>Username
          <input value={username} onChange={(event) => setUsername(event.target.value)}
            autoComplete="username" required maxLength={120} />
        </label>
        <label>Password
          <input value={password} onChange={(event) => setPassword(event.target.value)}
            type="password" autoComplete="current-password" required />
        </label>
        {error && <div className="inline-error" role="alert">{error}</div>}
        <button className="btn primary auth-submit" type="submit" disabled={busy}>
          <LockKeyhole size={15} /> {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <small>Protected by HTTPS · Authorized personnel only</small>
    </section>
  </main>;
}
