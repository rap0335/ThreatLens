import { useState } from 'react';
import { KeyRound, LogOut, Monitor, Moon, Sun, UserRound } from 'lucide-react';
import { api } from '../api';
import { useTheme, type ThemePreference } from '../theme';

const APPEARANCE: { value: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
];

export default function Profile({ username, onLogout, onPasswordChanged, logoutError }: {
  username: string;
  onLogout: () => Promise<void>;
  onPasswordChanged: () => void;
  logoutError?: string;
}) {
  const { preference, setPreference } = useTheme();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    if (next !== confirm) { setError('New passwords do not match'); return; }
    setBusy(true);
    setError('');
    try {
      await api.changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      onPasswordChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password change failed');
    } finally {
      setBusy(false);
    }
  }

  return <div className="page profile-page">
    <div className="page-title-row">
      <div><span className="eyebrow">Account</span><h1>My profile</h1>
        <p>Manage your sign-in and workspace appearance.</p></div>
    </div>
    <section className="panel profile-panel">
      <div className="profile-identity"><UserRound size={24} /><div><strong>{username}</strong>
        <span>ThreatLens administrator</span></div></div>
      <button className="btn" onClick={() => void onLogout()}><LogOut size={15} /> Log out</button>
      {logoutError && <div className="inline-error" role="alert">{logoutError}</div>}
    </section>
    <section className="panel profile-panel vertical">
      <div><h2>Appearance</h2><p>Use the OpenCTI-style light or dark workspace, or follow this device.</p></div>
      <div className="appearance-options" role="radiogroup" aria-label="Appearance">
        {APPEARANCE.map(({ value, label, Icon }) =>
          <button key={value} type="button" role="radio" aria-checked={preference === value}
            className={`appearance-option${preference === value ? ' selected' : ''}`}
            onClick={() => setPreference(value)}><Icon size={18} /> {label}</button>)}
      </div>
    </section>
    <section className="panel profile-panel vertical">
      <div><h2><KeyRound size={18} /> Change password</h2>
        <p>Changing your password signs out all ThreatLens sessions, including this one.</p></div>
      <form className="form-stack profile-form" onSubmit={(event) => void changePassword(event)}>
        <label>Current password
          <input type="password" value={current} onChange={(event) => setCurrent(event.target.value)}
            autoComplete="current-password" required />
        </label>
        <label>New password <small>At least 16 characters</small>
          <input type="password" value={next} onChange={(event) => setNext(event.target.value)}
            autoComplete="new-password" minLength={16} maxLength={256} required />
        </label>
        <label>Confirm new password
          <input type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)}
            autoComplete="new-password" required />
        </label>
        {error && <div className="inline-error" role="alert">{error}</div>}
        <button type="submit" className="btn primary" disabled={busy}>
          <KeyRound size={15} /> {busy ? 'Updating…' : 'Update password'}
        </button>
      </form>
    </section>
  </div>;
}
