import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Radio } from 'lucide-react';
import { navigate } from '../router';
import { useTheme } from '../theme';

const PROFILE = 'https://x.com/DarkWebInformer';
const SCRIPT = 'https://platform.twitter.com/widgets.js';

type XWidgets = { widgets: { load: (element: HTMLElement) => void } };
declare global { interface Window { twttr?: XWidgets } }

export default function XTimeline({ compact = false }: { compact?: boolean }) {
  const { theme } = useTheme();
  const host = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const target = host.current;
    if (!target) return;
    setUnavailable(false);
    // X's widget owns and mutates this DOM; React only owns its container.
    target.replaceChildren();
    const anchor = document.createElement('a');
    anchor.className = 'twitter-timeline';
    anchor.href = PROFILE;
    anchor.textContent = 'Posts by @DarkWebInformer';
    anchor.dataset.theme = theme;
    anchor.dataset.height = compact ? '440' : '700';
    anchor.dataset.dnt = 'true';
    target.append(anchor);
    const render = () => window.twttr?.widgets.load(target);
    if (window.twttr) {
      render();
    } else {
      let script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
      if (!script) {
        script = document.createElement('script');
        script.src = SCRIPT;
        script.async = true;
        script.charset = 'utf-8';
        document.head.append(script);
      }
      script.addEventListener('load', render, { once: true });
      script.addEventListener('error', () => setUnavailable(true), { once: true });
    }
  }, [compact, enabled, theme]);

  return <section className="panel x-timeline" aria-label="DarkWebInformer X timeline">
    <header className="panel-head">
      <div><h3><Radio size={16} /> DarkWebInformer · X</h3>
        <p>Public account timeline with media, supplied by X · not imported CTI objects</p></div>
      {compact
        ? <button type="button" className="link-btn" onClick={() => navigate('/sources/x/darkwebinformer')}>View timeline →</button>
        : <a className="link-btn" href={PROFILE} target="_blank" rel="noopener noreferrer">
          Open on X <ExternalLink size={14} /></a>}
    </header>
    <div className="panel-body">
      <p className="x-timeline-note">X serves this free public embed directly to your browser. It may require sign-in or rate-limit access; there is no local archive.</p>
      {!enabled && <button type="button" className="btn" onClick={() => setEnabled(true)}>
        <Radio size={15} /> Load public timeline
      </button>}
      {unavailable && <p className="x-timeline-note" role="alert">The X timeline could not load in this browser.</p>}
      {enabled && <div ref={host} className="x-timeline-host" />}
    </div>
  </section>;
}
