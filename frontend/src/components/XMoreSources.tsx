import { useEffect, useState } from 'react';
import { api, type XFeedResponse } from '../api';
import XPosts from './XPosts';

export default function XMoreSources() {
  const [sources, setSources] = useState<Omit<XFeedResponse, 'posts' | 'last_new_count'>[]>([]);
  useEffect(() => {
    api.xSources().then(setSources).catch(() => setSources([]));
  }, []);
  const collected = sources.filter((source) => source.count > 0);
  if (!collected.length) return null;
  return <div className="x-source-previews">
    {collected.map((source) => <XPosts key={source.account} account={source.account} compact />)}
  </div>;
}
