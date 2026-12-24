import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { api, type AccountProfile, type ProfileDetails } from '../api';
import { useTheme, type ThemePreference } from '../theme';

export default function Profile({ username, profile, onUpdate, onPasswordChanged }: {
  username: string;
  profile: AccountProfile;
  onUpdate: (changes: Partial<AccountProfile>) => void;
  onPasswordChanged: () => void;
}) {
  const { preference, setPreference } = useTheme();
  const [details, setDetails] = useState<ProfileDetails>(() => ({
    first_name: profile.first_name, last_name: profile.last_name, email: profile.email, description: profile.description,
  }));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [themeBusy, setThemeBusy] = useState(false);
  const [themeError, setThemeError] = useState('');
  async function chooseTheme(theme: ThemePreference) {
    setThemeBusy(true);
    setThemeError('');
    setPreference(theme);
    try {
      await api.saveTheme(theme);
      onUpdate({ theme });
    } catch {
      setPreference(preference);
      setThemeError('Theme could not be saved. Try again.');
    } finally { setThemeBusy(false); }
  }
  function edit(key: keyof ProfileDetails, value: string) {
    setMessage('');
    setDetails(old => ({ ...old, [key]: value }));
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    const clean = { first_name: details.first_name.trim(), last_name: details.last_name.trim(),
      email: details.email.trim(), description: details.description.trim() };
    try {
      await api.saveProfile(clean);
      setDetails(clean);
      onUpdate(clean);
      setMessage('Profile saved');
    } catch { setMessage('Could not save profile. Check your details and retry.'); }
    finally { setSaving(false); }
  }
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
    <h1>Profile</h1>
    <form className="panel profile-panel form-stack" onSubmit={save}>
      <label>Username<input readOnly value={username} autoComplete="username" /></label>
      <label>Email address<input type="email" autoComplete="email" maxLength={254} disabled={saving}
        value={details.email} onChange={e => edit('email', e.target.value)} /></label>
      <label>First name<input autoComplete="given-name" maxLength={80} disabled={saving}
        value={details.first_name} onChange={e => edit('first_name', e.target.value)} /></label>
      <label>Last name<input autoComplete="family-name" maxLength={80} disabled={saving}
        value={details.last_name} onChange={e => edit('last_name', e.target.value)} /></label>
      <label>Description<textarea rows={3} maxLength={1000} disabled={saving}
        value={details.description} onChange={e => edit('description', e.target.value)} /></label>
      <div className="title-actions">
        <button className="btn primary" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button>
        <span role="status">{message}</span>
      </div>
    </form>
    <h2>User experience</h2>
    <section className="panel profile-panel form-stack">
      <label>Theme
        <select value={preference} disabled={themeBusy} onChange={e => void chooseTheme(e.target.value as ThemePreference)}>
          <option value="system">Default (system)</option>
          <option value="light">ThreatLens Light</option>
          <option value="dark">ThreatLens Dark</option>
        </select>
      </label>
      {themeError && <p role="alert">{themeError}</p>}
    </section>
    <h2>Authentication</h2>
    <section className="panel profile-panel">
      <div><h3>Change password</h3>
        <p>Changing your password signs out all ThreatLens sessions, including this one.</p></div>
      <form className="form-stack profile-form" onSubmit={(event) => void changePassword(event)}>
        <input hidden readOnly autoComplete="username" value={username} />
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
