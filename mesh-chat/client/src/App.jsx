import { useState, useEffect, useRef, useCallback } from "react";

const API_URL = "https://chitchat-api-pyox.onrender.com";
const WS_URL = "wss://chitchat-api-pyox.onrender.com/ws";

async function api(path, opts = {}) {
  const tokens = JSON.parse(localStorage.getItem("tokens") || "{}");
  const headers = { "Content-Type": "application/json", ...opts.headers };
  if (tokens.accessToken) headers["Authorization"] = `Bearer ${tokens.accessToken}`;
  let res = await fetch(`${API_URL}${path}`, { ...opts, headers });
  if (res.status === 401 && tokens.refreshToken) {
    const rr = await fetch(`${API_URL}/api/auth/refresh`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: tokens.refreshToken }),
    });
    if (rr.ok) {
      const nt = await rr.json();
      localStorage.setItem("tokens", JSON.stringify(nt));
      headers["Authorization"] = `Bearer ${nt.accessToken}`;
      res = await fetch(`${API_URL}${path}`, { ...opts, headers });
    } else { localStorage.removeItem("tokens"); localStorage.removeItem("user"); window.location.reload(); }
  }
  return res;
}

function useWebSocket(user, onMessage) {
  const wsRef = useRef(null), retryRef = useRef(null), cbRef = useRef(onMessage);
  cbRef.current = onMessage;
  const connect = useCallback(() => {
    if (!user) return;
    const tokens = JSON.parse(localStorage.getItem("tokens") || "{}");
    if (!tokens.accessToken) return;
    const ws = new WebSocket(`${WS_URL}?token=${tokens.accessToken}`);
    wsRef.current = ws;
    ws.onopen = () => { if (retryRef.current) { clearTimeout(retryRef.current); retryRef.current = null; } };
    ws.onmessage = (e) => { try { cbRef.current(JSON.parse(e.data)); } catch {} };
    ws.onclose = (e) => { if (e.code !== 4001 && e.code !== 4003) retryRef.current = setTimeout(connect, 3000); };
    ws.onerror = () => {};
  }, [user]);
  useEffect(() => { connect(); return () => { wsRef.current?.close(); if (retryRef.current) clearTimeout(retryRef.current); }; }, [connect]);
  const send = useCallback((d) => { if (wsRef.current?.readyState === 1) wsRef.current.send(JSON.stringify(d)); }, []);
  return { send };
}

function timeAgo(d) {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "now"; if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`; if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return new Date(d).toLocaleDateString();
}
function formatTime(d) { return new Date(d).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }

const PAL = ["#b8a9e3","#8ec5b0","#e8a87c","#89b4d4","#d4919a","#a3c98e","#c9a76c","#7fb8c9","#c494cb","#8ec98e"];
function colorFor(id = "") { let h = 0; for (let i = 0; i < id.length; i++) h = id.charCodeAt(i) + ((h << 5) - h); return PAL[Math.abs(h) % PAL.length]; }

function Avatar({ name, color, size = 38, online }) {
  const c = color || colorFor(name);
  return (
    <div style={{ position: "relative", flexShrink: 0 }}>
      <div style={{ width: size, height: size, borderRadius: "50%", background: c, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: size * 0.38, fontWeight: 700, boxShadow: "inset 0 -3px 6px rgba(0,0,0,0.12), inset 0 3px 6px rgba(255,255,255,0.35), 0 2px 8px rgba(0,0,0,0.1)", textShadow: "0 1px 2px rgba(0,0,0,0.15)" }}>
        {(name || "?")[0].toUpperCase()}
      </div>
      {online !== undefined && (
        <div style={{ position: "absolute", bottom: -1, right: -1, width: size * 0.32, height: size * 0.32, borderRadius: "50%", background: online ? "#6dd49e" : "#c4c4c4", border: "2.5px solid #f0eef6", boxShadow: online ? "inset 0 -2px 3px rgba(0,0,0,0.1), inset 0 2px 3px rgba(255,255,255,0.3), 0 0 8px rgba(109,212,158,0.4)" : "inset 0 -2px 3px rgba(0,0,0,0.08), inset 0 2px 3px rgba(255,255,255,0.2)" }} />
      )}
    </div>
  );
}

const Ico = {
  search: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>,
  send: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>,
  logout: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>,
  back: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>,
  chat: <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
};

function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState(""); const [email, setEmail] = useState("");
  const [password, setPassword] = useState(""); const [error, setError] = useState(""); const [loading, setLoading] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setError(""); setLoading(true);
    try {
      const body = mode === "login" ? { username, password } : { username, email, password, displayName: username };
      const res = await fetch(`${API_URL}/api/auth/${mode === "login" ? "login" : "register"}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error);
      localStorage.setItem("tokens", JSON.stringify({ accessToken: data.accessToken, refreshToken: data.refreshToken }));
      localStorage.setItem("user", JSON.stringify(data.user)); onAuth(data.user);
    } catch (err) { setError(err.message); } finally { setLoading(false); }
  };
  return (
    <div className="auth-wrap"><div className="auth-card clay-card">
      <div className="auth-icon-wrap"><div className="auth-icon clay-pill">{Ico.chat}</div></div>
      <h1 className="logo">ChitChat</h1>
      <p className="auth-sub">{mode === "login" ? "Welcome back, friend!" : "Join the conversation"}</p>
      <form onSubmit={submit} className="auth-form">
        <input className="field clay-input" type="text" placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        {mode === "register" && <input className="field clay-input" type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />}
        <input className="field clay-input" type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} required />
        {error && <p className="err">{error}</p>}
        <button className="btn-primary clay-btn" type="submit" disabled={loading}>{loading ? "..." : mode === "login" ? "Sign in" : "Create account"}</button>
      </form>
      <p className="switch-text">{mode === "login" ? "No account? " : "Have one? "}
        <span className="switch-link" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>{mode === "login" ? "Sign up" : "Sign in"}</span>
      </p>
    </div></div>
  );
}

function Sidebar({ conversations, activeChat, onSelect, onlineUsers, user, onLogout, mobileOpen, onClose }) {
  const [search, setSearch] = useState(""); const [results, setResults] = useState([]); const db = useRef(null);
  const handleSearch = (v) => {
    setSearch(v); if (db.current) clearTimeout(db.current);
    if (!v.trim()) { setResults([]); return; }
    db.current = setTimeout(async () => { try { const r = await api(`/api/users/search?q=${encodeURIComponent(v)}`); if (r.ok) setResults(await r.json()); } catch {} }, 300);
  };
  const pick = (u) => { setSearch(""); setResults([]); onSelect(u); onClose?.(); };
  return (
    <aside className={`sidebar ${mobileOpen ? "sidebar--open" : ""}`}>
      <div className="sidebar-head"><h2 className="logo-sm">ChitChat</h2><button className="icon-btn clay-icon-btn" onClick={onLogout} title="Sign out">{Ico.logout}</button></div>
      <div className="search-box"><span className="search-icon">{Ico.search}</span><input className="search-input clay-input" placeholder="Search people..." value={search} onChange={(e) => handleSearch(e.target.value)} /></div>
      <div className="conv-list">
        {search.trim() ? (
          results.length ? <>{<p className="section-label">People</p>}{results.map((u) => (
            <div className="conv-item clay-list-item" key={u.id} onClick={() => pick(u)}>
              <Avatar name={u.displayName} color={u.avatarColor} online={onlineUsers.has(u.id)} />
              <div className="conv-info"><span className="conv-name">{u.displayName}</span><span className="conv-preview">@{u.username}</span></div>
            </div>
          ))}</> : <p className="empty-text">No users found</p>
        ) : conversations.length === 0 ? (
          <div className="empty-state"><div className="empty-icon clay-pill">{Ico.chat}</div><p className="empty-text">No conversations yet</p><p className="empty-hint">Search for someone to start chatting</p></div>
        ) : conversations.map((c) => (
          <div className={`conv-item clay-list-item ${activeChat?.id === c.user.id ? "conv-item--active" : ""}`} key={c.user.id} onClick={() => pick(c.user)}>
            <Avatar name={c.user.displayName} color={c.user.avatarColor} online={onlineUsers.has(c.user.id)} />
            <div className="conv-info">
              <div className="conv-top"><span className="conv-name">{c.user.displayName}</span><span className="conv-time">{timeAgo(c.lastMessageAt)}</span></div>
              <div className="conv-bottom"><span className="conv-preview">{c.lastSenderId === user.id ? "You: " : ""}{c.lastMessage?.length > 32 ? c.lastMessage.slice(0, 32) + "…" : c.lastMessage}</span>
                {c.unreadCount > 0 && <span className="badge clay-badge">{c.unreadCount}</span>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}

function ChatPanel({ chatUser, messages, onSend, onlineUsers, typingUsers, onTyping, onBack }) {
  const [input, setInput] = useState(""); const endRef = useRef(null); const inputRef = useRef(null); const tto = useRef(null); const pid = useRef(null);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);
  useEffect(() => { if (chatUser?.id !== pid.current) { pid.current = chatUser?.id; inputRef.current?.focus(); } }, [chatUser]);
  const doSend = () => { if (!input.trim()) return; onSend(input.trim()); setInput(""); if (tto.current) { clearTimeout(tto.current); onTyping(false); } };
  if (!chatUser) return (<div className="chat-empty"><div><div className="empty-icon-lg clay-pill">{Ico.chat}</div><h2 className="chat-empty-title">ChitChat</h2><p className="chat-empty-text">Select a conversation or search<br/>for someone to start chatting</p></div></div>);
  const isOnline = onlineUsers.has(chatUser.id), isTyping = typingUsers.has(chatUser.id);
  let lastDate = ""; const grouped = [];
  messages.forEach((m) => { const d = new Date(m.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); if (d !== lastDate) { grouped.push({ _date: d }); lastDate = d; } grouped.push(m); });
  return (
    <div className="chat-panel">
      <div className="chat-header clay-header">
        <button className="icon-btn clay-icon-btn mobile-back" onClick={onBack}>{Ico.back}</button>
        <Avatar name={chatUser.displayName} color={chatUser.avatarColor} size={36} online={isOnline} />
        <div className="chat-header-info"><span className="chat-header-name">{chatUser.displayName}</span><span className="chat-header-status">{isTyping ? "typing…" : isOnline ? "online" : "offline"}</span></div>
      </div>
      <div className="messages-area">
        {grouped.map((item, i) => item._date ? (
          <div className="date-divider" key={`d-${item._date}`}><span className="date-pill clay-date">{item._date}</span></div>
        ) : (
          <div className={`msg-row ${item.senderId !== chatUser.id ? "msg-row--mine" : ""}`} key={item.id || i}>
            <div className={`msg-bubble ${item.senderId !== chatUser.id ? "msg--mine clay-bubble-mine" : "msg--theirs clay-bubble-theirs"}`}>
              <p className="msg-text">{item.content}</p>
              <span className="msg-time">{formatTime(item.createdAt)}{item.senderId !== chatUser.id && item.isRead && <span className="msg-read"> ✓</span>}</span>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <div className="input-area"><div className="input-wrap clay-input-bar">
        <textarea ref={inputRef} className="msg-input" placeholder="Type a message…" value={input}
          onChange={(e) => { setInput(e.target.value); onTyping(true); if (tto.current) clearTimeout(tto.current); tto.current = setTimeout(() => onTyping(false), 2000); }}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); doSend(); } }} rows={1} />
        <button className={`send-btn clay-send ${input.trim() ? "send-btn--active" : ""}`} onClick={doSend} disabled={!input.trim()}>{Ico.send}</button>
      </div></div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(() => { try { return JSON.parse(localStorage.getItem("user")); } catch { return null; } });
  const [convos, setConvos] = useState([]); const [active, setActive] = useState(null); const [msgs, setMsgs] = useState([]);
  const [online, setOnline] = useState(new Set()); const [typing, setTyping] = useState(new Set());
  const [mobSidebar, setMobSidebar] = useState(true); const activeRef = useRef(null); const tTimers = useRef({});
  activeRef.current = active;
  const { send } = useWebSocket(user, (data) => {
    switch (data.type) {
      case "online_users": setOnline(new Set(data.users)); break;
      case "presence": setOnline(p => { const n = new Set(p); data.isOnline ? n.add(data.userId) : n.delete(data.userId); return n; }); break;
      case "new_message":
        if (activeRef.current?.id === data.message.senderId) { setMsgs(p => [...p, data.message]); send({ type: "mark_read", senderId: data.message.senderId }); }
        loadConvos(); break;
      case "message_ack": setMsgs(p => p.map(m => m.id === data.tempId ? { ...data.message } : m)); loadConvos(); break;
      case "messages_read": setMsgs(p => p.map(m => m.senderId === user?.id && m.receiverId === data.readBy ? { ...m, isRead: true } : m)); break;
      case "typing":
        setTyping(p => new Set([...p, data.userId]));
        if (tTimers.current[data.userId]) clearTimeout(tTimers.current[data.userId]);
        tTimers.current[data.userId] = setTimeout(() => setTyping(p => { const n = new Set(p); n.delete(data.userId); return n; }), 3000); break;
      case "stop_typing": setTyping(p => { const n = new Set(p); n.delete(data.userId); return n; }); break;
    }
  });
  const loadConvos = async () => { try { const r = await api("/api/conversations"); if (r.ok) setConvos(await r.json()); } catch {} };
  useEffect(() => { if (user) loadConvos(); }, [user]);
  const selectChat = async (u) => {
    setActive(u); setMsgs([]); setMobSidebar(false);
    try { const r = await api(`/api/messages/${u.id}`); if (r.ok) { setMsgs(await r.json()); send({ type: "mark_read", senderId: u.id }); loadConvos(); } } catch {}
  };
  const sendMsg = (content) => {
    if (!active || !content) return;
    const tid = `temp-${Date.now()}-${Math.random()}`;
    setMsgs(p => [...p, { id: tid, senderId: user.id, receiverId: active.id, content, isRead: false, createdAt: new Date().toISOString() }]);
    send({ type: "send_message", receiverId: active.id, content, tempId: tid });
  };
  const handleTyping = (t) => { if (active) send({ type: t ? "typing" : "stop_typing", receiverId: active.id }); };
  const logout = async () => {
    const tk = JSON.parse(localStorage.getItem("tokens") || "{}");
    try { await api("/api/auth/logout", { method: "POST", body: JSON.stringify({ refreshToken: tk.refreshToken }) }); } catch {}
    localStorage.removeItem("tokens"); localStorage.removeItem("user");
    setUser(null); setConvos([]); setActive(null); setMsgs([]);
  };
  if (!user) return <><style>{CSS}</style><AuthScreen onAuth={setUser} /></>;
  return (<><style>{CSS}</style><div className="app">
    <Sidebar conversations={convos} activeChat={active} onSelect={selectChat} onlineUsers={online} user={user} onLogout={logout} mobileOpen={mobSidebar} onClose={() => setMobSidebar(false)} />
    <ChatPanel chatUser={active} messages={msgs} onSend={sendMsg} onlineUsers={online} typingUsers={typing} onTyping={handleTyping} onBack={() => { setMobSidebar(true); setActive(null); }} />
  </div></>);
}

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Nunito:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400&display=swap');
*{margin:0;padding:0;box-sizing:border-box}
:root{
  --bg:#f0eef6;--bg2:#e8e5f0;--bg3:#ddd9ea;
  --bg-hover:rgba(255,255,255,0.45);--bg-active:rgba(255,255,255,0.65);
  --border:rgba(255,255,255,0.5);--text:#3a3153;--text2:#6e6589;--text3:#9d95b0;
  --accent:#8b6cc7;--accent-light:#a78bda;
  --bubble-mine:#8b6cc7;--bubble-theirs:rgba(255,255,255,0.6);
  --radius:16px;--radius-lg:22px;
  --font:'Nunito',-apple-system,BlinkMacSystemFont,sans-serif;--mono:'IBM Plex Mono',monospace;
  --clay:inset 0 -4px 8px rgba(0,0,0,0.06),inset 0 4px 8px rgba(255,255,255,0.7),0 4px 16px rgba(0,0,0,0.08),0 1px 3px rgba(0,0,0,0.06);
  --clay-sm:inset 0 -2px 4px rgba(0,0,0,0.05),inset 0 2px 4px rgba(255,255,255,0.6),0 2px 8px rgba(0,0,0,0.06);
  --clay-inset:inset 0 2px 6px rgba(0,0,0,0.08),inset 0 -1px 3px rgba(255,255,255,0.5);
  --clay-accent:inset 0 -4px 8px rgba(0,0,0,0.15),inset 0 4px 8px rgba(255,255,255,0.25),0 4px 16px rgba(139,108,199,0.3),0 1px 4px rgba(0,0,0,0.1);
}
body{font-family:var(--font);background:var(--bg);color:var(--text);-webkit-font-smoothing:antialiased}
::selection{background:rgba(139,108,199,.2)}
::-webkit-scrollbar{width:6px}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:var(--bg3);border-radius:10px}
textarea{font-family:inherit;resize:none}input,textarea{outline:none}input::placeholder,textarea::placeholder{color:var(--text3)}

.auth-wrap{min-height:100vh;display:flex;align-items:center;justify-content:center;background:var(--bg);padding:24px}
.auth-card.clay-card{width:100%;max-width:380px;padding:40px 32px;background:rgba(255,255,255,0.5);border-radius:var(--radius-lg);box-shadow:var(--clay);border:1px solid rgba(255,255,255,0.6);text-align:center}
.auth-icon-wrap{display:flex;justify-content:center;margin-bottom:16px}
.auth-icon.clay-pill{width:56px;height:56px;border-radius:18px;background:linear-gradient(135deg,var(--accent-light),var(--accent));display:flex;align-items:center;justify-content:center;color:#fff;box-shadow:var(--clay-accent)}
.logo{font-size:28px;font-weight:800;letter-spacing:-.02em;color:var(--text);margin-bottom:2px}
.auth-sub{font-size:14px;color:var(--text3);margin-bottom:28px;font-weight:500}
.auth-form{display:flex;flex-direction:column;gap:10px;text-align:left}
.clay-input{width:100%;padding:12px 16px;background:rgba(255,255,255,0.45);border:1px solid rgba(255,255,255,0.6);border-radius:14px;color:var(--text);font-size:14px;font-weight:500;font-family:var(--font);box-shadow:var(--clay-inset);transition:all .25s}
.clay-input:focus{background:rgba(255,255,255,0.7);border-color:var(--accent-light);box-shadow:var(--clay-inset),0 0 0 3px rgba(139,108,199,0.12)}
.btn-primary.clay-btn{width:100%;padding:13px;margin-top:6px;background:linear-gradient(135deg,var(--accent-light),var(--accent));color:#fff;border:none;border-radius:14px;font-size:15px;font-weight:700;font-family:var(--font);cursor:pointer;box-shadow:var(--clay-accent);transition:all .2s}
.btn-primary.clay-btn:hover{transform:translateY(-1px);box-shadow:var(--clay-accent),0 6px 20px rgba(139,108,199,0.25)}
.btn-primary.clay-btn:active{transform:translateY(1px)}.btn-primary.clay-btn:disabled{opacity:.5;cursor:default;transform:none}
.err{color:#d4626e;font-size:13px;font-weight:600;text-align:center}
.switch-text{margin-top:22px;text-align:center;font-size:13px;color:var(--text3);font-weight:500}
.switch-link{color:var(--accent);cursor:pointer;font-weight:700;text-decoration:none}.switch-link:hover{text-decoration:underline}

.app{display:flex;height:100vh;overflow:hidden;background:var(--bg)}
.sidebar{width:340px;min-width:340px;display:flex;flex-direction:column;background:rgba(255,255,255,0.3);border-right:1px solid rgba(255,255,255,0.5);backdrop-filter:blur(12px);transition:transform .3s ease}
.sidebar-head{padding:18px 22px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(255,255,255,0.4)}
.logo-sm{font-size:20px;font-weight:800;letter-spacing:-.02em;color:var(--text)}
.icon-btn.clay-icon-btn{background:rgba(255,255,255,0.5);border:1px solid rgba(255,255,255,0.6);color:var(--text3);cursor:pointer;padding:8px;border-radius:12px;display:flex;box-shadow:var(--clay-sm);transition:all .2s}
.icon-btn.clay-icon-btn:hover{color:var(--accent);background:rgba(255,255,255,0.7);transform:translateY(-1px)}
.search-box{padding:14px 18px;position:relative}
.search-icon{position:absolute;left:32px;top:50%;transform:translateY(-50%);color:var(--text3);pointer-events:none;display:flex}
.search-input.clay-input{padding:11px 14px 11px 38px;border-radius:14px;font-size:13.5px}
.section-label{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:var(--text3);padding:12px 22px 6px}
.conv-list{flex:1;overflow-y:auto;padding:4px 10px}
.conv-item.clay-list-item{display:flex;align-items:center;gap:12px;padding:11px 14px;border-radius:14px;cursor:pointer;transition:all .2s;border:1px solid transparent;margin-bottom:2px}
.conv-item.clay-list-item:hover{background:rgba(255,255,255,0.5);border-color:rgba(255,255,255,0.6);box-shadow:var(--clay-sm);transform:translateY(-1px)}
.conv-item--active.clay-list-item{background:rgba(255,255,255,0.65)!important;border-color:rgba(255,255,255,0.7)!important;box-shadow:var(--clay)!important}
.conv-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.conv-top{display:flex;justify-content:space-between;align-items:center}
.conv-name{font-size:14px;font-weight:700;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.conv-time{font-size:11px;color:var(--text3);flex-shrink:0;font-weight:600}
.conv-bottom{display:flex;justify-content:space-between;align-items:center}
.conv-preview{font-size:13px;color:var(--text2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.badge.clay-badge{background:linear-gradient(135deg,var(--accent-light),var(--accent));color:#fff;font-size:10px;font-weight:800;min-width:20px;height:20px;padding:0 6px;border-radius:10px;display:flex;align-items:center;justify-content:center;flex-shrink:0;box-shadow:0 2px 8px rgba(139,108,199,0.3)}
.empty-state{padding:48px 20px;text-align:center}
.empty-icon.clay-pill{width:48px;height:48px;border-radius:16px;margin:0 auto 12px;background:rgba(255,255,255,0.5);color:var(--text3);display:flex;align-items:center;justify-content:center;box-shadow:var(--clay-sm)}
.empty-text{font-size:14px;color:var(--text3);padding:4px 20px;font-weight:600}
.empty-hint{font-size:13px;color:var(--text3);opacity:.6;margin-top:2px;font-weight:500}

.chat-panel{flex:1;display:flex;flex-direction:column;background:var(--bg);min-width:0}
.chat-header.clay-header{padding:14px 22px;display:flex;align-items:center;gap:12px;background:rgba(255,255,255,0.35);border-bottom:1px solid rgba(255,255,255,0.4);backdrop-filter:blur(12px)}
.chat-header-info{display:flex;flex-direction:column}
.chat-header-name{font-size:15px;font-weight:700}.chat-header-status{font-size:12px;color:var(--text3);font-weight:600}
.chat-empty{flex:1;display:flex;align-items:center;justify-content:center;background:var(--bg);text-align:center}
.empty-icon-lg.clay-pill{width:64px;height:64px;border-radius:20px;margin:0 auto 16px;background:rgba(255,255,255,0.5);color:var(--text3);display:flex;align-items:center;justify-content:center;box-shadow:var(--clay)}
.chat-empty-title{font-size:30px;font-weight:800;letter-spacing:-.02em;color:var(--text3);margin-bottom:6px}
.chat-empty-text{font-size:14px;color:var(--text3);opacity:.6;line-height:1.6;font-weight:500}

.messages-area{flex:1;overflow-y:auto;padding:18px 24px;display:flex;flex-direction:column;gap:6px}
.date-divider{text-align:center;padding:16px 0 10px}
.date-pill.clay-date{font-size:11px;color:var(--text3);font-weight:700;letter-spacing:.03em;background:rgba(255,255,255,0.45);padding:5px 14px;border-radius:10px;box-shadow:var(--clay-sm);border:1px solid rgba(255,255,255,0.5)}
.msg-row{display:flex;margin-bottom:2px}.msg-row--mine{justify-content:flex-end}
.msg-bubble{max-width:62%;padding:10px 16px;border-radius:18px}
.msg--mine.clay-bubble-mine{background:linear-gradient(135deg,var(--accent-light),var(--accent));color:#fff;border-bottom-right-radius:6px;box-shadow:inset 0 -3px 6px rgba(0,0,0,0.12),inset 0 3px 6px rgba(255,255,255,0.2),0 3px 12px rgba(139,108,199,0.25),0 1px 3px rgba(0,0,0,0.08)}
.msg--theirs.clay-bubble-theirs{background:rgba(255,255,255,0.6);color:var(--text);border-bottom-left-radius:6px;border:1px solid rgba(255,255,255,0.7);box-shadow:var(--clay-sm)}
.msg-text{font-size:14px;line-height:1.5;word-break:break-word;white-space:pre-wrap;font-weight:500}
.msg-time{font-size:10px;margin-top:4px;display:block;text-align:right;font-family:var(--mono);font-weight:400}
.msg--mine .msg-time{color:rgba(255,255,255,.55)}.msg--theirs .msg-time{color:var(--text3)}.msg-read{opacity:.7}

.input-area{padding:12px 24px 18px;background:var(--bg)}
.input-wrap.clay-input-bar{display:flex;align-items:flex-end;gap:8px;background:rgba(255,255,255,0.5);border-radius:18px;padding:5px 5px 5px 18px;border:1px solid rgba(255,255,255,0.6);box-shadow:var(--clay);transition:all .25s}
.input-wrap.clay-input-bar:focus-within{border-color:var(--accent-light);box-shadow:var(--clay),0 0 0 3px rgba(139,108,199,0.1)}
.msg-input{flex:1;background:transparent;border:none;color:var(--text);font-size:14px;padding:9px 0;max-height:120px;line-height:1.45;font-family:var(--font);font-weight:500}
.send-btn.clay-send{background:rgba(255,255,255,0.5);border:1px solid rgba(255,255,255,0.6);border-radius:14px;width:38px;height:38px;display:flex;align-items:center;justify-content:center;cursor:pointer;color:var(--text3);box-shadow:var(--clay-sm);transition:all .2s;flex-shrink:0}
.send-btn--active.clay-send{background:linear-gradient(135deg,var(--accent-light),var(--accent));color:#fff;border-color:transparent;box-shadow:var(--clay-accent)}
.send-btn.clay-send:hover:not(:disabled){transform:translateY(-1px)}.send-btn.clay-send:active:not(:disabled){transform:translateY(1px)}.send-btn.clay-send:disabled{cursor:default}

.mobile-back{display:none}
@media(max-width:740px){.sidebar{position:fixed;inset:0;z-index:10;width:100%;min-width:0;transform:translateX(-100%)}.sidebar--open{transform:translateX(0)}.mobile-back{display:flex}.chat-panel{width:100%}}
`;
