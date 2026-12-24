import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Images, Radio, X } from 'lucide-react';
import { api, type XFeedResponse } from '../api';
import { formatDate, navigate } from '../router';

type Post = XFeedResponse['posts'][number];
interface Lightbox {
  post: Post;
  index: number;
}

export default function XPosts({ compact = false, account = 'DarkWebInformer' }: { compact?: boolean; account?: string }) {
  const primary = account.toLowerCase() === 'darkwebinformer';
  const [feed, setFeed] = useState<XFeedResponse | null>(null);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [lightbox, setLightbox] = useState<Lightbox | null>(null);
  const generationRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const loadAllRemaining = useCallback(async (source: XFeedResponse, generation: number) => {
    if (compact || loadingMoreRef.current || source.posts.length >= source.count) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError('');
    let posts = [...source.posts];
    let total = source.count;
    try {
      while (posts.length < total) {
        const next = await (primary
          ? api.xFeed(100, posts.length)
          : api.xSource(account, 100, posts.length));
        if (generationRef.current !== generation) return;
        if (!next.posts.length) break;
        const seen = new Set(posts.map((post) => post.id));
        const fresh = next.posts.filter((post) => !seen.has(post.id));
        posts = [...posts, ...fresh];
        total = next.count;
        setFeed((current) => current && current.account === next.account ? { ...next, posts } : current);
        if (!fresh.length) break;
      }
    } catch {
      if (generationRef.current === generation) {
        setError('Could not load all collected posts. Retry to continue loading older posts.');
      }
    } finally {
      if (generationRef.current === generation) setLoadingMore(false);
      loadingMoreRef.current = false;
    }
  }, [compact, primary, account]);

  useEffect(() => {
    let active = true;
    const generation = ++generationRef.current;
    loadingMoreRef.current = false;
    setFeed(null);
    setError('');
    setLoadingMore(false);
    setLightbox(null);
    (primary ? api.xFeed(compact ? 3 : 100) : api.xSource(account, compact ? 3 : 100))
      .then((data) => {
        if (!active || generationRef.current !== generation) return;
        setFeed(data);
        if (!compact && data.posts.length < data.count) {
          void loadAllRemaining(data, generation);
        }
      })
      .catch(() => {
        if (active && generationRef.current === generation) {
          setError('Unable to load collected X posts.');
        }
      });
    return () => {
      active = false;
      if (generationRef.current === generation) generationRef.current += 1;
    };
  }, [compact, account, primary, loadAllRemaining]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(null);
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        setLightbox((current) => {
          if (!current) return current;
          const next = current.index + delta;
          if (next < 0 || next >= current.post.media.length) return current;
          return { ...current, index: next };
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const activeMedia = lightbox?.post.media[lightbox.index];

  return <>
    <section className="panel x-post-feed" aria-label={`${account} collected posts`}>
      <header className="panel-head">
        <div><h3><Radio size={16} /> {feed?.name || account} · X</h3>
          <p>{feed?.focus || 'Collected post text and media'} · separate from imported CTI object counts</p></div>
        {compact
          ? <button type="button" className="link-btn" onClick={() => navigate(`/sources/x/${account}`)}>View all posts →</button>
          : <span className="x-cache-badge">Media cached in ThreatLens</span>}
      </header>
      <div className="panel-body">
        {error && <p className="x-feed-note" role="alert">{error}</p>}
        {!feed && !error && <p className="x-feed-note">Loading collected posts…</p>}
        {feed && <>
          <p className="x-feed-note">
            {feed.count.toLocaleString()} collected posts
            {!compact && feed.posts.length < feed.count && <> · showing {feed.posts.length.toLocaleString()}{loadingMore ? ' · loading remaining…' : ''}</>}
            {!compact && feed.posts.length >= feed.count && feed.count > 0 && <> · all posts loaded</>}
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
                {post.media.length > 0 && <span className="x-post-media-count"><Images size={12} /> {post.media.length}</span>}</div>
              <p>{post.text}</p>
              {post.media.length > 0 && <div className="x-media">
                {post.media.map((media, index) => media.local_url
                  ? <button type="button" className="x-media-button" key={`${post.id}-${index}`}
                      onClick={() => setLightbox({ post, index })} aria-label={`Open ${media.type} preview`}
                      title="Open preview">
                      <img src={media.local_url} alt={media.alt || `${media.type} attached to this post`} loading="lazy" />
                      {media.type !== 'photo' && <span className="x-media-type">{media.type}</span>}
                      <span className="x-media-zoom">Preview</span>
                    </button>
                  : <span className="x-media-placeholder" key={`${post.id}-${index}`}><Images size={20} /> {media.type} · caching</span>)}
              </div>}
            </article>)}
          </div>
          {!compact && feed.posts.length < feed.count &&
            <button type="button" className="btn" onClick={() => void loadAllRemaining(feed, generationRef.current)}
              disabled={loadingMore}>{loadingMore
                ? `Loading collected posts… ${feed.posts.length.toLocaleString()} of ${feed.count.toLocaleString()}`
                : 'Retry loading remaining posts'}</button>}
        </>}
      </div>
    </section>
    {lightbox && activeMedia && <div className="x-lightbox-backdrop" role="dialog" aria-modal="true"
      aria-label={`Image preview from @${feed?.account || account}`} onClick={() => setLightbox(null)}>
      <div className="x-lightbox" onClick={(event) => event.stopPropagation()}>
        <header className="x-lightbox-head">
          <div><strong>@{feed?.account || account}</strong>
            <span>{formatDate(lightbox.post.created_at, true)} · {lightbox.index + 1} of {lightbox.post.media.length}</span></div>
          <button type="button" className="x-lightbox-close" onClick={() => setLightbox(null)} aria-label="Close preview"><X size={18} /></button>
        </header>
        <div className="x-lightbox-stage">
          {lightbox.post.media.length > 1 && <button type="button" className="x-lightbox-nav prev"
            onClick={() => setLightbox({ ...lightbox, index: lightbox.index - 1 })}
            disabled={lightbox.index === 0} aria-label="Previous image"><ChevronLeft size={22} /></button>}
          <img src={activeMedia.local_url || ''} alt={activeMedia.alt || `Image attached to post by @${feed?.account || account}`} />
          {lightbox.post.media.length > 1 && <button type="button" className="x-lightbox-nav next"
            onClick={() => setLightbox({ ...lightbox, index: lightbox.index + 1 })}
            disabled={lightbox.index === lightbox.post.media.length - 1} aria-label="Next image"><ChevronRight size={22} /></button>}
        </div>
        <footer className="x-lightbox-foot">
          {activeMedia.alt && <p className="x-lightbox-alt">{activeMedia.alt}</p>}
          <p>{lightbox.post.text}</p>
          <span className="x-lightbox-note">Served from ThreatLens private cache · source @{feed?.account || account}</span>
        </footer>
      </div>
    </div>}
  </>;
}
