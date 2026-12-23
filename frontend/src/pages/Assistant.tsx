import { useEffect, useState } from 'react';
import { Bot, Loader2, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { api } from '../api';
import type { AiBrief, AiStatus } from '../api';
import { formatDate } from '../router';

export default function Assistant() {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [brief, setBrief] = useState<AiBrief | null>(null);
  const [message, setMessage] = useState('');
  const [reply, setReply] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    api.aiStatus().then(setStatus).catch(() => undefined);
    void generateBrief();
  }, []);

  const generateBrief = async () => {
    setLoadingBrief(true);
    setError(null);
    try {
      setBrief(await api.aiBrief());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate brief');
    } finally {
      setLoadingBrief(false);
    }
  };

  const send = async () => {
    if (!message.trim()) return;
    setSending(true);
    setError(null);
    setReply(null);
    try {
      const res = await api.aiChat(message.trim());
      setReply(res.reply);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant request failed');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="page">
      <div className="page-title-row">
        <div>
          <h1>ThreatLens Assistant</h1>
          <p>Private, local-only assistant placeholder — replacing third-party AI/chatbot services</p>
        </div>
      </div>

      <div className="assistant-layout">
        <section className="panel assistant-status-card">
          <header className="panel-head">
            <div><h3><Bot size={17} /> Local AI runtime</h3><p>No external calls · model runs inside your infrastructure</p></div>
          </header>
          <div className="panel-body">
            <div className="assistant-runtime-row">
              <span className={`status-dot ${status?.configured ? 'ok' : 'idle'}`} />
              <div>
                <strong>{status?.configured ? 'Local model connected' : 'Local model not connected yet'}</strong>
                <p>{status?.configured ? `Model: ${status.model} at ${status.endpoint}` : 'Set OLLAMA_URL (and optionally THREATLENS_AI_MODEL) on the backend service to enable chat.'}</p>
              </div>
            </div>
            <div className="assistant-facts">
              <div><span>Provider</span><strong>{status?.provider || 'ollama'}</strong></div>
              <div><span>Planned default model</span><strong>{status?.model || 'qwen2.5:7b'}</strong></div>
              <div><span>Cloud calls</span><strong>Disabled</strong></div>
              <div><span>Data boundary</span><strong>Server-side context only</strong></div>
            </div>
            <div className="assistant-note">
              <ShieldCheck size={15} />
              <p>{status?.note || 'This gateway never sends data to external AI services.'}</p>
            </div>
          </div>
        </section>

        <section className="panel assistant-brief-card">
          <header className="panel-head">
            <div><h3><Sparkles size={17} /> Offline data brief</h3><p>Rule-based summary generated locally from the live aggregation API</p></div>
            <button className="btn" onClick={() => void generateBrief()} disabled={loadingBrief}>
              {loadingBrief ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />} Regenerate
            </button>
          </header>
          <div className="panel-body">
            {error && <div className="inline-error">{error}</div>}
            {brief ? (
              <article className="brief-article">
                <div className="brief-meta">{brief.title} · {formatDate(brief.generated_at, true)} · mode: {brief.mode}</div>
                {brief.paragraphs.map((p, i) => <p key={i} className={i === 0 ? 'brief-lead' : 'brief-secondary'}>{p}</p>)}
                <ul className="brief-list">{brief.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>
              </article>
            ) : (
              <div className="widget-loading">{loadingBrief ? <Loader2 size={15} className="spin" /> : null} Building brief…</div>
            )}
          </div>
        </section>

        <section className="panel assistant-chat-card">
          <header className="panel-head">
            <div><h3>Ask the assistant</h3><p>{status?.configured ? `Connected to local model ${status.model}` : 'Chat stays disabled until a local model is configured'}</p></div>
          </header>
          <div className="panel-body">
            <div className="chat-log">
              {reply && <div className="chat-bubble assistant"><Bot size={15} /><p>{reply}</p></div>}
              {!reply && !error && (
                <div className="chat-placeholder">
                  <Bot size={22} />
                  <p>When Ollama is connected, ask questions like “what changed in the last 24 hours?” or “summarize ransomware activity by sector”.</p>
                </div>
              )}
            </div>
            <div className="chat-input-row">
              <input
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void send(); }}
                placeholder={status?.configured ? 'Ask about threats, sectors, sources…' : 'Configure OLLAMA_URL on backend to enable chat'}
                disabled={!status?.configured || sending}
              />
              <button className="btn primary" onClick={() => void send()} disabled={!status?.configured || sending || !message.trim()}>
                {sending ? <Loader2 size={14} className="spin" /> : <Send size={14} />} Send
              </button>
            </div>
            {!status?.configured && (
              <p className="chat-hint">The deterministic brief above already works offline; chat will start working as soon as the local model endpoint is configured.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
