import { useEffect, useRef, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Send, Brain, AlertTriangle, Phone, Square, History, Plus, MapPin } from 'lucide-react';
import toast from 'react-hot-toast';
import ReactMarkdown from 'react-markdown';
import { chatApi } from '../../services/chat.api';
import { userApi } from '../../services/user.api';
import Card from '../../components/shared/Card';
import { useAuth } from '../../contexts/AuthContext';

const CHUNK_DELAY_MS = 40;
const INITIAL_GREETING = "Hi, I'm here to listen. What's on your mind today?";

const ChatPage = () => {
  const { user, setUser } = useAuth();
  const [messages, setMessages] = useState([
    { role: 'ai', content: INITIAL_GREETING },
  ]);
  const [input, setInput] = useState('');
  const [sessionId, setSessionId] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [emergencyBanner, setEmergencyBanner] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [recommendedCounselors, setRecommendedCounselors] = useState([]);
  const [matchConcerns, setMatchConcerns] = useState([]);
  const scrollRef = useRef(null);
  const abortRef = useRef(null);
  const storageKey = user?._id ? `mindmitra-chat-session-${user._id}` : null;

  // Chunk rendering queue
  const chunkQueueRef = useRef([]);
  const renderedContentRef = useRef('');
  const renderIntervalRef = useRef(null);

  const flushChunks = useCallback(() => {
    if (renderIntervalRef.current) {
      clearInterval(renderIntervalRef.current);
      renderIntervalRef.current = null;
    }
    if (chunkQueueRef.current.length > 0) {
      const batch = chunkQueueRef.current.join('');
      chunkQueueRef.current = [];
      renderedContentRef.current += batch;
      setStreamingContent(renderedContentRef.current);
    }
  }, []);

  const scrollToBottom = useCallback(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamingContent, recommendedCounselors, scrollToBottom]);

  useEffect(() => {
    if (!user?._id || user.location?.latitude != null || !navigator.geolocation) return undefined;
    let cancelled = false;

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        if (cancelled) return;
        try {
          const { latitude, longitude } = position.coords;
          let detected = {};
          try {
            const geo = await userApi.reverseGeocode(latitude, longitude);
            detected = geo.data?.data || {};
          } catch {
            // Fall back to coordinates-only matching if reverse geocoding is unavailable.
          }
          const res = await userApi.updateMyProfile({
            location: {
              latitude,
              longitude,
              ...(detected.city ? { city: detected.city } : {}),
              ...(detected.state ? { state: detected.state } : {}),
              ...(detected.pincode ? { pincode: detected.pincode } : {}),
            },
          });
          if (!cancelled) setUser(res.data.data);
        } catch {
          // Location remains unset; city/college matching is still used when available.
        }
      },
      () => {},
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );

    return () => {
      cancelled = true;
    };
  }, [user?._id, user?.location?.latitude, setUser]);

  const refreshSessions = useCallback(async () => {
    try {
      const res = await chatApi.getSessions();
      setSessions(res.data.data || []);
    } catch {
      // Keep the current list if refreshing fails
    }
  }, []);

  const loadSession = useCallback(async (id) => {
    if (!id || sending) return;
    try {
      const res = await chatApi.getHistory(id);
      const history = res.data.data?.messages || [];
      setSessionId(id);
      if (storageKey) localStorage.setItem(storageKey, id);
      setMessages(
        history.length
          ? history.map((m) => ({ role: m.role, content: m.content }))
          : [{ role: 'ai', content: INITIAL_GREETING }]
      );
      setEmergencyBanner(false);
      setShowHistory(false);
    } catch {
      toast.error('Could not load that chat');
    }
  }, [storageKey, sending]);

  // Restore the latest or previously active chat on mount
  useEffect(() => {
    if (!storageKey) return undefined;
    let cancelled = false;

    (async () => {
      let list = [];
      try {
        const res = await chatApi.getSessions();
        list = res.data.data || [];
        if (!cancelled) setSessions(list);
      } catch {
        // Ignore; the chat still works without the session list
      }
      if (cancelled) return;

      const savedId = localStorage.getItem(storageKey);
      const targetId = savedId || list[0]?.sessionId;
      if (!targetId) return;

      try {
        const res = await chatApi.getHistory(targetId);
        if (cancelled) return;
        const history = res.data.data?.messages || [];
        setSessionId(targetId);
        localStorage.setItem(storageKey, targetId);
        if (history.length) {
          setMessages(history.map((m) => ({ role: m.role, content: m.content })));
        }
      } catch {
        // Fall back to the greeting
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [storageKey]);

  const startNewChat = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (renderIntervalRef.current) {
      clearInterval(renderIntervalRef.current);
      renderIntervalRef.current = null;
    }
    chunkQueueRef.current = [];
    renderedContentRef.current = '';
    setStreamingContent('');
    setSending(false);
    setSessionId(null);
    if (storageKey) localStorage.removeItem(storageKey);
    setMessages([{ role: 'ai', content: INITIAL_GREETING }]);
    setEmergencyBanner(false);
    setRecommendedCounselors([]);
    setMatchConcerns([]);
    setShowHistory(false);
  };

  // Cleanup: abort stream and clear interval on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (renderIntervalRef.current) clearInterval(renderIntervalRef.current);
    };
  }, []);

  const handleSend = async (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;

    setMessages((m) => [...m, { role: 'user', content: text }]);
    setInput('');
    setSending(true);
    setStreamingContent('');
    setRecommendedCounselors([]);
    setMatchConcerns([]);
    chunkQueueRef.current = [];
    renderedContentRef.current = '';
    if (renderIntervalRef.current) {
      clearInterval(renderIntervalRef.current);
      renderIntervalRef.current = null;
    }

    const locationPayload = user?.location?.latitude != null && user?.location?.longitude != null
      ? {
        latitude: user.location.latitude,
        longitude: user.location.longitude,
        city: user.location.city || undefined,
      }
      : {};

    const controller = chatApi.streamMessage(text, sessionId, {
      onStart: (event) => {
        setSessionId(event.sessionId);
        if (storageKey) localStorage.setItem(storageKey, event.sessionId);
        if (event.emergency) setEmergencyBanner(true);
        setRecommendedCounselors(event.counselors || []);
        setMatchConcerns(event.concerns || []);
      },
      onChunk: (event) => {
        chunkQueueRef.current.push(event.content);
        if (!renderIntervalRef.current) {
          renderIntervalRef.current = setInterval(() => {
            if (chunkQueueRef.current.length > 0) {
              const chunk = chunkQueueRef.current.shift();
              renderedContentRef.current += chunk;
              setStreamingContent(renderedContentRef.current);
            }
          }, CHUNK_DELAY_MS);
        }
      },
      onDone: () => {
        flushChunks();
        const finalContent = renderedContentRef.current;
        if (finalContent) {
          setMessages((m) => [...m, { role: 'ai', content: finalContent }]);
        }
        setStreamingContent('');
        renderedContentRef.current = '';
        setSending(false);
        abortRef.current = null;
        refreshSessions();
      },
      onError: (message) => {
        flushChunks();
        const partial = renderedContentRef.current;
        if (partial) {
          setMessages((m) => [...m, { role: 'ai', content: partial }]);
        }
        setStreamingContent('');
        renderedContentRef.current = '';
        setSending(false);
        abortRef.current = null;
        toast.error(message || 'Failed to get response');
      },
    }, locationPayload);

    abortRef.current = controller;
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    flushChunks();
    const partial = renderedContentRef.current;
    if (partial) {
      setMessages((m) => [...m, { role: 'ai', content: partial }]);
    }
    setStreamingContent('');
    renderedContentRef.current = '';
    setSending(false);
  };

  return (
    <div className="max-w-3xl mx-auto flex flex-col h-[calc(100vh-8rem)]">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-teal-600 dark:bg-sage-400 flex items-center justify-center">
            <Brain className="w-5 h-5 text-white dark:text-ink-950" />
          </div>
          <div>
            <h1 className="font-display font-semibold text-teal-900 dark:text-sage-100">AI Mental Health Assistant</h1>
            <p className="text-xs text-teal-600/70 dark:text-sage-300">Not a replacement for professional care</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-600/20 dark:border-white/10 bg-white px-3 py-2 text-xs font-medium text-teal-700 hover:bg-teal-600/5 dark:hover:bg-white/[0.04] dark:bg-ink-800 dark:text-sage-100"
          >
            <Plus className="w-4 h-4" /> New chat
          </button>
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-600/20 dark:border-white/10 bg-white px-3 py-2 text-xs font-medium text-teal-700 hover:bg-teal-600/5 dark:hover:bg-white/[0.04] dark:bg-ink-800 dark:text-sage-100"
          >
            <History className="w-4 h-4" /> History
          </button>
        </div>
      </div>

      {showHistory && (
        <div className="mb-4 max-h-64 overflow-y-auto rounded-2xl bg-sand-50 p-4 shadow-card dark:bg-ink-800">
          {sessions.length === 0 ? (
            <p className="text-sm text-teal-700/70 dark:text-sage-300">No previous chats yet.</p>
          ) : (
            <div className="space-y-2">
              {sessions.map((s) => (
                <button
                  key={s.sessionId}
                  type="button"
                  disabled={sending}
                  onClick={() => loadSession(s.sessionId)}
                  className={`w-full rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                    s.sessionId === sessionId
                      ? 'bg-teal-600/10 text-teal-900 dark:bg-white/[0.06] dark:text-sage-100'
                      : 'text-teal-800 hover:bg-teal-600/5 dark:hover:bg-white/[0.04] dark:text-sage-200'
                  }`}
                >
                  <p className="truncate">{s.lastMessage || 'New conversation'}</p>
                  <p className="text-xs text-teal-600/60 dark:text-sage-400">
                    {new Date(s.updatedAt).toLocaleString()}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {emergencyBanner && (
        <div className="bg-clay-500/10 dark:bg-[#e08b72]/10 border border-clay-500/30 dark:border-[#e08b72]/35 rounded-2xl p-4 mb-4 flex gap-3 items-start">
          <AlertTriangle className="w-5 h-5 text-clay-600 dark:text-[#e08b72] flex-shrink-0 mt-0.5" />
          <div className="text-sm text-clay-600 dark:text-[#e08b72]">
            <p className="font-semibold mb-1">You don't have to go through this alone.</p>
            <p className="mb-2">A counselor has been notified. If you're in immediate danger, please reach out right now:</p>
            <p className="flex items-center gap-2 font-semibold"><Phone className="w-4 h-4" /> iCall: 9152987821 · Vandrevala Foundation: 1860-2662-345</p>
          </div>
        </div>
      )}

      <Card className="flex-1 flex flex-col overflow-hidden p-0">
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-teal-600 dark:bg-sage-400 text-white dark:text-ink-950 rounded-tr-sm'
                    : 'bg-teal-600/10 text-teal-900 dark:text-sage-100 dark:bg-white/[0.06] rounded-tl-sm'
                }`}
              >
                {m.role === 'user' ? (
                  m.content
                ) : (
                  <ReactMarkdown
                    components={{
                      ul: ({ children }) => <ul className="list-disc pl-5 my-2 space-y-1.5">{children}</ul>,
                      li: ({ children }) => <li>{children}</li>,
                      p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
                      a: ({ href, children }) => (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 mt-2 px-4 py-2 bg-teal-600 dark:bg-sage-400 hover:bg-teal-700 dark:hover:bg-sage-300 text-white dark:text-ink-950 font-medium rounded-xl text-xs transition-colors shadow-sm no-underline"
                        >
                          {children}
                        </a>
                      ),
                    }}
                  >
                    {m.content}
                  </ReactMarkdown>
                )}
              </div>
            </div>
          ))}

          {/* Streaming AI response — progressive rendering */}
          {streamingContent && (
            <div className="flex justify-start">
              <div className="max-w-[85%] bg-teal-600/10 text-teal-900 dark:text-sage-100 dark:bg-white/[0.06] rounded-2xl rounded-tl-sm px-4 py-3 text-sm leading-relaxed">
                <ReactMarkdown
                  components={{
                    ul: ({ children }) => <ul className="list-disc pl-5 my-2 space-y-1.5">{children}</ul>,
                    li: ({ children }) => <li>{children}</li>,
                    p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
                    a: ({ href, children }) => (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 mt-2 px-4 py-2 bg-teal-600 dark:bg-sage-400 hover:bg-teal-700 dark:hover:bg-sage-300 text-white dark:text-ink-950 font-medium rounded-xl text-xs transition-colors shadow-sm no-underline"
                      >
                        {children}
                      </a>
                    ),
                  }}
                >
                  {streamingContent}
                </ReactMarkdown>
              </div>
            </div>
          )}

          {/* Typing indicator — shown while waiting for first chunk */}
          {sending && !streamingContent && (
            <div className="flex justify-start">
              <div className="bg-teal-600/10 dark:bg-sage-400/10 rounded-2xl rounded-tl-sm px-4 py-2.5">
                <span className="loading loading-dots loading-sm text-teal-600 dark:text-sage-300" />
              </div>
            </div>
          )}

          {recommendedCounselors.length > 0 && (
            <div className="rounded-2xl border border-teal-600/20 dark:border-white/10 bg-teal-600/5 dark:bg-white/[0.03] p-4 space-y-3">
              <div>
                <p className="text-sm font-semibold text-teal-900 dark:text-sage-100">Best counselor matches for you</p>
                {matchConcerns.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {matchConcerns.map((concern) => (
                      <span key={concern.tag} className="text-[11px] px-2 py-0.5 rounded-full bg-teal-600/10 dark:bg-sage-400/10 text-teal-700 dark:text-sage-200">
                        {concern.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {recommendedCounselors.map((c) => (
                <div key={c._id} className="rounded-xl bg-white/80 dark:bg-ink-900/60 p-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-teal-900 dark:text-sage-100">
                        {c.name}
                        {c.matchLabel && (
                          <span className="ml-2 text-[10px] uppercase tracking-wide px-2 py-0.5 rounded-full bg-teal-600 dark:bg-sage-400 text-white dark:text-ink-950 align-middle">
                            {c.matchLabel}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-teal-600/70 dark:text-sage-300">
                        {[c.qualification, c.yearsOfExperience ? `${c.yearsOfExperience} yrs experience` : null, c.averageRating > 0 ? `★ ${c.averageRating} (${c.ratingCount})` : null].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-teal-700 dark:text-sage-300">
                    {c.specialization?.slice(0, 4).join(', ')}
                    {c.specialization?.length > 4 ? '…' : ''}
                  </p>
                  <p className="text-xs text-teal-600/80 dark:text-sage-300 flex flex-wrap items-center gap-x-2 gap-y-1">
                    {c.locationText && <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" /> {c.locationText}{c.officeLocation ? ` · ${c.officeLocation}` : ''}</span>}
                    {!c.locationText && c.officeLocation && <span>{c.officeLocation}</span>}
                    {c.consultationModes?.length > 0 && <span>· {c.consultationModes.join(' / ')}</span>}
                    <span>· {c.consultationFee > 0 ? `₹${c.consultationFee}` : 'Free'}</span>
                  </p>
                  {c.matchReasons?.length > 0 && (
                    <p className="text-xs text-teal-700/80 dark:text-sage-300">{c.matchReasons.join(' · ')}</p>
                  )}
                  <Link
                    to={`/dashboard/student/appointments?counselor=${c._id}`}
                    className="inline-flex items-center justify-center rounded-xl bg-teal-600 dark:bg-sage-400 hover:bg-teal-700 dark:hover:bg-sage-300 px-3 py-1.5 text-xs font-medium text-white dark:text-ink-950 transition-colors"
                  >
                    Book appointment
                  </Link>
                </div>
              ))}
            </div>
          )}
          <div ref={scrollRef} />
        </div>

        <form onSubmit={handleSend} className="flex gap-2 p-4 border-t border-teal-600/10 dark:border-white/[0.06]">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type how you're feeling..."
            className="focus-ring flex-1 rounded-xl border border-teal-600/20 dark:border-white/10 bg-white dark:bg-ink-900 px-4 py-2.5 text-sm text-teal-900 dark:text-sage-100"
          />
          {sending ? (
            <button type="button" onClick={handleStop} className="btn bg-clay-500 hover:bg-clay-600 dark:hover:bg-[#d17a61] text-white border-none rounded-xl px-4">
              <Square className="w-4 h-4" />
            </button>
          ) : (
            <button type="submit" disabled={!input.trim()} className="btn bg-teal-600 dark:bg-sage-400 hover:bg-teal-700 dark:hover:bg-sage-300 text-white dark:text-ink-950 border-none rounded-xl px-4">
              <Send className="w-4 h-4" />
            </button>
          )}
        </form>
      </Card>
    </div>
  );
};

export default ChatPage;
