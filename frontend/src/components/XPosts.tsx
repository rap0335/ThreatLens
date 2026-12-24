import { useEffect, useState } from 'react';
import { ExternalLink, Images, Radio } from 'lucide-react';
import { api, type XFeedResponse } from '../api';
import { formatDate, navigate } from '../router';

export default function XPosts({ compact = false }: { compact?: boolean }) {
  const [feed, setFeed] = useState<XFeedResponse | null>(null);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  useEffect(() => {
    let active = true;
    api.xFeed(compact ? 3 : 50).then((data) => { if (active) setFeed(data); })
      .catch(() => { if (active) setError('Unable to load collected X posts.'); });
    return () => { active = false; };
  }, [compact]);

  async function loadMore() {
    if (!feed || loadingMore) return;
    setLoadingMore(true);
    setError('');
    try {
      const next = await api.xFeed(50, feed.posts.length);
      setFeed({ ...next, posts: [...feed.posts, ...next.posts] });
    } catch {
      setError('Could not load older posts. Please retry.');
    } finally {
      setLoadingMore(false);
    }
  }

  return <section className="panel x-post-feed" aria-label="DarkWebInformer collected posts">
    <header className="panel-head">
      <div><h3><Radio size={16} /> DarkWebInformer · X</h3>
        <p>Collected post text and media · separate from imported CTI object counts</p></div>
      {compact
        ? <button type="button" className="link-btn" onClick={() => navigate('/sources/x/darkwebinformer')}>View posts →</button>
        : <a className="link-btn" href="https://x.com/DarkWebInformer" target="_blank" rel="noopener noreferrer">
          View source <ExternalLink size={14} /></a>}
    </header>
    <div className="panel-body">
      {error && <p className="x-feed-note" role="alert">{error}</p>}
      {!feed && !error && <p className="x-feed-note">Loading collected posts…</p>}
      {feed && <>
        <p className="x-feed-note">
          {feed.count.toLocaleString()} collected posts
          {feed.last_checked_at && <> · last checked {formatDate(new Date(feed.last_checked_at * 1000).toISOString(), true)}</>}
          {feed.status === 'awaiting_browser_session' && <> · awaiting signed-in browser collection</>}
          {feed.status === 'stale' && <> · refresh overdue; showing saved posts</>}
        </p>
        {feed.posts.length === 0 && <p className="x-feed-empty">
          No posts collected yet. The signed-in browser collector must complete its first successful run.
        </p>}
        <div className="x-posts">
          {feed.posts.map((post) => <article className="x-post" key={post.id}>
            <div className="x-post-meta"><strong>@{feed.account}</strong><span>{formatDate(post.created_at, true)}</span>
              <a href={post.url} target="_blank" rel="noopener noreferrer" aria-label="View original post"><ExternalLink size={14} /></a></div>
            <p>{post.text}</p>
            {post.media.length > 0 && <div className="x-media">
              {post.media.map((media, index) => <a href={post.url} target="_blank"
                rel="noopener noreferrer" key={`${post.id}-${index}`} title={`View ${media.type} at source`}>
                {media.url
                  ? <img src={media.url} alt={media.alt || `${media.type} attached to this post`} loading="lazy" referrerPolicy="no-referrer" />
                  : <span className="x-media-placeholder"><Images size={20} /> {media.type}</span>}
                {media.type !== 'photo' && <span className="x-media-type">{media.type}</span>}
              </a>)}
            </div>}
          </article>)}
        </div>
        {!compact && feed.posts.length < feed.count &&
          <button type="button" className="btn" onClick={() => void loadMore()}
            disabled={loadingMore}>{loadingMore ? 'Loading…' : 'Load older posts'}</button>}
      </>}
    </div>
  </section>;
}
