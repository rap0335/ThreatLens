import { useEffect, useState } from 'react';
import { Radio } from 'lucide-react';
import { api, type XFeedResponse } from '../api';
import XPosts from './XPosts';

export default function XMoreSources() {
  const [sources, setSources] = useState<Omit<XFeedResponse, 'posts' | 'last_new_count'>[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    api.xSources().then(setSources).catch(() => setSources([])).finally(() => setLoaded(true));
  }, []);
  const collected = sources.filter((source) => source.count > 0);
  if (!loaded) return <p className="x-feed-note">Checking attributed X sources…</p>;
  if (!collected.length) {
    return <section className="panel x-post-feed x-source-empty">
      <header className="panel-head"><div><h3><Radio size={16} /> More attributed X sources</h3>
        <p>Allowlisted accounts appear here after the signed-in browser collector completes a run</p></div></header>
      <div className="panel-body"><p className="x-feed-empty">No additional X source posts collected yet.</p></div>
    </section>;
  }
  return <div className="x-source-previews">
    {collected.map((source) => <XPosts key={source.account} account={source.account} compact />)}
  </div>;
}
