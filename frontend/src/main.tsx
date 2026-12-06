import React, { useEffect, useState, useRef, useCallback } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  NavLink,
  useNavigate,
  useParams,
  Routes,
  Route,
} from "react-router-dom";
import Hls from "hls.js";
import { Client } from "@stomp/stompjs";
import {
  Radio,
  Video,
  Bell,
  LogOut,
  Plus,
  Search,
  ArrowRight,
  Play,
  Upload,
  MessageCircle,
  KeyRound,
  Menu,
  X,
} from "lucide-react";
import { api, getToken } from "./api";
import BrowserBroadcaster from "./BrowserBroadcaster";
import "./style.css";

type Dict = Record<string, unknown>;
type UserData = {
  id: string;
  email: string;
  display_name: string;
  role: string;
  enabled: boolean;
};
type Stream = {
  id: string;
  creator_id: string;
  creator_name: string;
  title: string;
  description: string;
  scheduled_at: string | null;
  status: string;
};
type Vod = {
  id: string;
  creator_id: string;
  creator_name: string;
  title: string;
  description: string;
  size_bytes: number;
  published?: boolean;
  content_type?: string;
};
type Message = {
  id: string;
  display_name: string;
  body: string;
  created_at: string;
};
function App() {
  const [user, setUser] = useState<UserData | null>(null),
    [notice, setNotice] = useState(""),
    [notifications, setNotifications] = useState<Dict[]>([]),
    [menuOpen, setMenuOpen] = useState(false);
  const nav = useNavigate();
  useEffect(() => {
    if (getToken())
      api<UserData>("/me")
        .then(setUser)
        .catch(() => localStorage.removeItem("sl_token"));
  }, []);
  useEffect(() => {
    if (user)
      api<Dict[]>("/notifications")
        .then(setNotifications)
        .catch(() => {});
  }, [user]);
  useEffect(() => {
    if (!user) return;
    const c = new Client({
      brokerURL:
        (location.protocol === "https:" ? "wss" : "ws") +
        "://" +
        location.host +
        "/ws",
      connectHeaders: { Authorization: "Bearer " + getToken() },
      reconnectDelay: 3000,
      onConnect: () =>
        c.subscribe("/user/queue/notifications", (m) => {
          const n = JSON.parse(m.body);
          setNotifications((x) => [n, ...x]);
          setNotice(n.body);
        }),
    });
    c.activate();
    return () => {
      void c.deactivate();
    };
  }, [user]);
  async function logout() {
    const tasks: Promise<void>[] = [];
    window.dispatchEvent(
      new CustomEvent("stratalive:before-logout", { detail: tasks }),
    );
    await Promise.allSettled(tasks);
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {}
    localStorage.removeItem("sl_token");
    setUser(null);
    setNotifications([]);
    nav("/");
  }
  const unread = notifications.filter((n) => !n.is_read).length;
  return (
    <>
      <header className="topbar">
        <div className="shell nav">
          <Link className="logo" to="/">
            <span className="logoMark">
              <Radio size={21} />
            </span>
            STRATA<span>LIVE</span>
          </Link>
          <nav
            className={"links " + (menuOpen ? "open" : "")}
            onClick={() => setMenuOpen(false)}
          >
            <NavLink to="/">Discover</NavLink>
            <NavLink to="/videos">Videos</NavLink>
            {user && (
              <NavLink to="/notifications">
                Notifications {unread > 0 && <b className="count">{unread}</b>}
              </NavLink>
            )}
            {user && ["CREATOR", "ADMIN"].includes(user.role) && (
              <NavLink to="/creator">Creator studio</NavLink>
            )}
            {user?.role === "ADMIN" && <NavLink to="/admin">Admin</NavLink>}
          </nav>
          <div className="navActions">
            <button
              className="iconButton mobileMenu"
              title="Menu"
              onClick={() => setMenuOpen((x) => !x)}
            >
              {menuOpen ? <X size={21} /> : <Menu size={21} />}
            </button>
            {user ? (
              <>
                <Link className="userChip" to="/profile">
                  <span className="avatar">
                    {user.display_name[0]?.toUpperCase()}
                  </span>
                  <span>{user.display_name}</span>
                </Link>
                <button className="iconButton" title="Log out" onClick={logout}>
                  <LogOut size={18} />
                </button>
              </>
            ) : (
              <>
                <Link className="textButton" to="/login">
                  Log in
                </Link>
                <Link className="button small" to="/register">
                  Get started <ArrowRight size={15} />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      {notice && (
        <button className="toast" onClick={() => setNotice("")}>
          {notice} ×
        </button>
      )}
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/streams/:id" element={<StreamPage user={user} />} />
          <Route path="/videos" element={<Videos />} />
          <Route path="/videos/:id" element={<VideoPage user={user} />} />
          <Route
            path="/login"
            element={<Auth mode="login" onLogin={setUser} />}
          />
          <Route
            path="/register"
            element={<Auth mode="register" onLogin={setUser} />}
          />
          <Route
            path="/profile"
            element={
              <Guard user={user}>
                <Profile user={user} setUser={setUser} />
              </Guard>
            }
          />
          <Route
            path="/notifications"
            element={
              <Guard user={user}>
                <Notifications
                  list={notifications}
                  setList={setNotifications}
                />
              </Guard>
            }
          />
          <Route
            path="/creator"
            element={
              <Guard user={user} creator>
                <Creator />
              </Guard>
            }
          />
          <Route
            path="/admin"
            element={
              <Guard user={user} admin>
                <Admin />
              </Guard>
            }
          />
          <Route
            path="*"
            element={
              <section className="shell empty">
                <h1>Page not found</h1>
                <Link className="button" to="/">
                  Back to discover
                </Link>
              </section>
            }
          />
        </Routes>
      </main>
      <footer>
        <div className="shell footerInner">
          <span>
            STRATA<span className="accent">LIVE</span>
          </span>
          <span>Broadcast your world. Built for local exploration.</span>
        </div>
      </footer>
    </>
  );
}
function Guard({
  user,
  creator,
  admin,
  children,
}: {
  user: UserData | null;
  creator?: boolean;
  admin?: boolean;
  children: React.ReactNode;
}) {
  if (!user)
    return (
      <section className="shell empty">
        <h1>Sign in to continue</h1>
        <Link className="button" to="/login">
          Log in
        </Link>
      </section>
    );
  if (
    (creator && !["CREATOR", "ADMIN"].includes(user.role)) ||
    (admin && user.role !== "ADMIN")
  )
    return (
      <section className="shell empty">
        <h1>Access restricted</h1>
        <p>This page needs a {admin ? "admin" : "creator"} account.</p>
      </section>
    );
  return children;
}
function useLoad<T>(path: string, refreshMs = 0) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState("");
  const reload = useCallback(
    () =>
      api<T>(path)
        .then((value) => {
          setData(value);
          setError("");
        })
        .catch((e) => setError(e.message)),
    [path],
  );
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError("");
    const refresh = () =>
      api<T>(path, { signal: controller.signal })
        .then((value) => {
          if (!controller.signal.aborted) {
            setData(value);
            setError("");
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(e.message);
        });
    void refresh();
    const timer = refreshMs
      ? setInterval(() => void refresh(), refreshMs)
      : undefined;
    return () => {
      controller.abort();
      if (timer) clearInterval(timer);
    };
  }, [path, refreshMs]);
  return { data, error, reload };
}
function status(s: string) {
  return (
    <span className={"badge " + s.toLowerCase()}>
      <span className="dot" />
      {s}
    </span>
  );
}
function StreamCard({ s }: { s: Stream }) {
  return (
    <Link to={"/streams/" + s.id} className="card">
      <div className={"poster " + (s.status === "LIVE" ? "livePoster" : "")}>
        <div className="posterOrb">
          <Radio size={42} />
        </div>
        <span className="posterStatus">{status(s.status)}</span>
      </div>
      <div className="cardBody">
        <div className="cardTitle">{s.title}</div>
        <div className="muted">{s.creator_name}</div>
        <div className="cardMeta">
          {s.scheduled_at
            ? new Date(s.scheduled_at).toLocaleString()
            : "Explore stream"}{" "}
          <ArrowRight size={16} />
        </div>
      </div>
    </Link>
  );
}
function Home() {
  const { data, error } = useLoad<Stream[]>("/streams", 5000);
  const [search, setSearch] = useState("");
  const list = (data || []).filter(
    (x) =>
      x.title.toLowerCase().includes(search.toLowerCase()) ||
      x.creator_name.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <section className="hero">
        <div className="shell heroGrid">
          <div>
            <div className="eyebrow">
              <span className="liveDot" /> THE LIVE SPACE
            </div>
            <h1>
              Every moment
              <br />
              has a <em>stage.</em>
            </h1>
            <p>
              Discover live voices, upcoming shows, and stories worth staying
              for.
            </p>
            <a href="#explore" className="button heroButton">
              Explore streams <ArrowRight size={17} />
            </a>
          </div>
          <div className="heroArt">
            <div className="artRing ringOne" />
            <div className="artRing ringTwo" />
            <div className="heroPlay">
              <Play fill="currentColor" size={42} />
            </div>
            <div className="artLabel">
              <span className="liveDot" /> LIVE NOW{" "}
              <strong>
                {(data || []).filter((x) => x.status === "LIVE").length} streams
              </strong>
            </div>
          </div>
        </div>
      </section>
      <section className="shell section" id="explore">
        <div className="sectionHead">
          <div>
            <div className="eyebrow">EXPLORE THE MOMENT</div>
            <h2>On your radar</h2>
          </div>
          <div className="search">
            <Search size={18} />
            <input
              placeholder="Search streams or creators"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        {error ? (
          <p className="error">{error}</p>
        ) : !data ? (
          <p>Loading streams...</p>
        ) : list.length ? (
          <div className="cardGrid">
            {list.map((s) => (
              <StreamCard key={s.id} s={s} />
            ))}
          </div>
        ) : (
          <div className="emptyPanel">
            <Radio size={35} />
            <h3>No streams yet</h3>
            <p>When creators schedule or go live, you’ll find them here.</p>
          </div>
        )}
      </section>
    </>
  );
}
function Auth({
  mode,
  onLogin,
}: {
  mode: "login" | "register";
  onLogin: (u: UserData) => void;
}) {
  const nav = useNavigate(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const d = new FormData(e.currentTarget);
    try {
      const out = await api<{ token: string; user: UserData }>(
        "/auth/" + (mode === "login" ? "login" : "register"),
        { method: "POST", body: JSON.stringify(Object.fromEntries(d)) },
      );
      localStorage.setItem("sl_token", out.token);
      onLogin(out.user);
      nav("/");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="authWrap">
      <div className="authPanel">
        <div className="eyebrow">WELCOME TO STRATALIVE</div>
        <h1>
          {mode === "login" ? "Back in the spotlight." : "Your stage awaits."}
        </h1>
        <p>
          {mode === "login"
            ? "Sign in to join the conversation."
            : "Create an account to watch, connect, and explore."}
        </p>
        <form onSubmit={submit}>
          {mode === "register" && (
            <label>
              Display name
              <input
                name="displayName"
                required
                maxLength={80}
                placeholder="Your name"
              />
            </label>
          )}
          <label>
            Email
            <input
              name="email"
              type="email"
              required
              placeholder="you@example.com"
            />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              required
              minLength={8}
              placeholder="At least 8 characters"
            />
          </label>
          {error && <div className="error">{error}</div>}
          <button className="button full" disabled={busy}>
            {busy
              ? "Please wait..."
              : mode === "login"
                ? "Log in"
                : "Create account"}{" "}
            <ArrowRight size={17} />
          </button>
        </form>
        <div className="authFoot">
          {mode === "login" ? "New here?" : "Already have an account?"}{" "}
          <Link to={mode === "login" ? "/register" : "/login"}>
            {mode === "login" ? "Join StrataLive" : "Log in"}
          </Link>
        </div>
      </div>
      <div className="authVisual">
        <div className="authVisualInner">
          <Radio size={65} />
          <h2>
            Go further
            <br />
            together.
          </h2>
          <p>A home for live stories and the people behind them.</p>
        </div>
      </div>
    </div>
  );
}
function Player({ url }: { url: string }) {
  const ref = useRef<HTMLVideoElement>(null),
    [err, setErr] = useState(""),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let h: Hls | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    setErr("");
    const retry = () => {
      setErr("Waiting for video. Reconnecting automatically…");
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        if (h) {
          h.loadSource(url);
          h.startLoad();
        } else {
          v.src = url;
          v.load();
        }
      }, 2000);
    };
    const nativeError = () => {
      if (!h) retry();
    };
    v.addEventListener("error", nativeError);
    if (Hls.isSupported()) {
      h = new Hls();
      h.loadSource(url);
      h.attachMedia(v);
      h.on(Hls.Events.MANIFEST_PARSED, () => setErr(""));
      h.on(Hls.Events.ERROR, (_, d) => {
        if (!d.fatal) return;
        if (d.type === Hls.ErrorTypes.NETWORK_ERROR) retry();
        else if (d.type === Hls.ErrorTypes.MEDIA_ERROR) h?.recoverMediaError();
        else setErr("Playback stopped. Use Retry to reconnect.");
      });
    } else if (v.canPlayType("application/vnd.apple.mpegurl")) v.src = url;
    else setErr("This browser cannot play HLS.");
    return () => {
      if (retryTimer) clearTimeout(retryTimer);
      v.removeEventListener("error", nativeError);
      h?.destroy();
      v.removeAttribute("src");
      v.load();
    };
  }, [url, attempt]);
  return (
    <div className="player">
      <video
        ref={ref}
        controls
        playsInline
        autoPlay
        muted
        onPlaying={() => setErr("")}
      />
      {err && (
        <div className="playerError">
          {err} <button onClick={() => setAttempt((x) => x + 1)}>Retry</button>
        </div>
      )}
    </div>
  );
}
function StreamPage({ user }: { user: UserData | null }) {
  const { id } = useParams(),
    { data: s, error } = useLoad<Stream>("/streams/" + id, 3000),
    [chat, setChat] = useState<Message[]>([]),
    [message, setMessage] = useState(""),
    [chatError, setChatError] = useState("");
  const client = useRef<Client | null>(null);
  useEffect(() => {
    if (!id) return;
    api<Message[]>("/streams/" + id + "/chat")
      .then((x) => setChat(x.reverse()))
      .catch(() => {});
    if (!user) return;
    const c = new Client({
      brokerURL:
        (location.protocol === "https:" ? "wss" : "ws") +
        "://" +
        location.host +
        "/ws",
      connectHeaders: { Authorization: "Bearer " + getToken() },
      reconnectDelay: 3000,
      onConnect: () => {
        setChatError("");
        c.subscribe("/topic/streams/" + id + "/chat", (m) =>
          setChat((x) => [...x, JSON.parse(m.body)]),
        );
        c.subscribe("/user/queue/errors", (m) =>
          setChatError(JSON.parse(m.body).error),
        );
      },
      onStompError: () =>
        setChatError("Chat authorization failed. Log in again to reconnect."),
    });
    client.current = c;
    c.activate();
    return () => {
      void c.deactivate();
    };
  }, [id, user]);
  function send(e: React.FormEvent) {
    e.preventDefault();
    if (!client.current?.connected) {
      setChatError("Chat is connecting. Try again.");
      return;
    }
    client.current.publish({
      destination: "/app/chat/" + id,
      body: JSON.stringify({ body: message }),
    });
    setMessage("");
    setChatError("");
  }
  if (error)
    return (
      <section className="shell empty">
        <h1>Stream unavailable</h1>
        <p>{error}</p>
      </section>
    );
  if (!s) return <section className="shell section">Loading...</section>;
  return (
    <section className="shell section streamLayout">
      <div>
        <div className="sectionHead">
          <div>
            {status(s.status)}
            <h1>{s.title}</h1>
            <p className="muted">Hosted by {s.creator_name}</p>
          </div>
        </div>
        {s.status === "LIVE" ? (
          <Player url={"/hls/" + s.id + ".m3u8"} />
        ) : (
          <div className="offline">
            <Radio size={45} />
            <h2>
              {s.status === "UPCOMING" ? "Coming soon" : "Stream is offline"}
            </h2>
            <p>
              {s.scheduled_at
                ? "Scheduled for " + new Date(s.scheduled_at).toLocaleString()
                : "Check back for the next broadcast."}
            </p>
          </div>
        )}
        <div className="detailBlock">
          <h3>About this stream</h3>
          <p>{s.description || "No description yet."}</p>
          {user && <Report target="streamId" id={s.id} />}
        </div>
      </div>
      <aside className="chatBox">
        <div className="chatHead">
          <MessageCircle size={19} /> Live chat
        </div>
        <div className="chatScroll">
          {chat.map((m) => (
            <div className="chatMsg" key={m.id}>
              <strong>{m.display_name}</strong> {m.body}
            </div>
          ))}
          {chat.length === 0 && (
            <p className="muted">The conversation starts here.</p>
          )}
        </div>
        {user && s.status === "LIVE" ? (
          <form className="chatForm" onSubmit={send}>
            <input
              value={message}
              maxLength={500}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Say something..."
              required
            />
            <button className="button small">Send</button>
            {chatError && <span className="error">{chatError}</span>}
          </form>
        ) : (
          <div className="chatForm muted">
            {!user ? "Log in to chat." : "Chat opens when live."}
          </div>
        )}
      </aside>
    </section>
  );
}
function Report({
  target,
  id,
}: {
  target: "streamId" | "videoId";
  id: string;
}) {
  const [done, setDone] = useState("");
  async function report() {
    const reason = prompt("Why are you reporting this?");
    if (!reason) return;
    try {
      await api("/reports", {
        method: "POST",
        body: JSON.stringify({ [target]: id, reason }),
      });
      setDone("Report sent. Thank you.");
    } catch (e) {
      setDone((e as Error).message);
    }
  }
  return (
    <div className="report">
      <button onClick={report}>Report content</button>
      {done && <span>{done}</span>}
    </div>
  );
}
function Videos() {
  const { data, error } = useLoad<Vod[]>("/videos");
  return (
    <section className="shell section">
      <div className="sectionHead">
        <div>
          <div className="eyebrow">WATCH ON YOUR TIME</div>
          <h1>Video library</h1>
          <p className="muted">Great stories stay with you.</p>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {!data ? (
        <p>Loading videos...</p>
      ) : data.length ? (
        <div className="cardGrid">
          {data.map((v) => (
            <Link className="card" to={"/videos/" + v.id} key={v.id}>
              <div className="poster vodPoster">
                <div className="posterOrb">
                  <Video size={39} />
                </div>
              </div>
              <div className="cardBody">
                <div className="cardTitle">{v.title}</div>
                <div className="muted">{v.creator_name}</div>
                <div className="cardMeta">
                  Watch video <ArrowRight size={16} />
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="emptyPanel">
          <Video size={35} />
          <h3>No videos yet</h3>
          <p>Creator uploads will appear here.</p>
        </div>
      )}
    </section>
  );
}
function VideoPage({ user }: { user: UserData | null }) {
  const { id } = useParams(),
    { data: v, error } = useLoad<Vod>("/videos/" + id),
    [source, setSource] = useState(""),
    [playError, setPlayError] = useState("");
  useEffect(() => {
    setSource("");
    setPlayError("");
    if (!v) return;
    if (v.published) {
      setSource("/api/videos/" + v.id + "/content");
      return;
    }
    const controller = new AbortController();
    let url = "";
    fetch("/api/videos/" + v.id + "/content", {
      headers: { Authorization: "Bearer " + getToken() },
      signal: controller.signal,
    })
      .then((r) => {
        if (!r.ok) throw new Error("Could not load private video");
        return r.blob();
      })
      .then((b) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(b);
        setSource(url);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setPlayError(e.message);
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [v, user?.id]);
  if (error)
    return (
      <section className="shell empty">
        <h1>Video unavailable</h1>
        <p>{error}</p>
      </section>
    );
  if (!v) return <section className="shell section">Loading...</section>;
  return (
    <section className="shell section narrow">
      <div className="eyebrow">ON DEMAND</div>
      <h1>{v.title}</h1>
      <p className="muted">By {v.creator_name}</p>
      <div className="player">
        {source ? (
          <video
            controls
            src={source}
            onError={() =>
              setPlayError(
                "This browser could not play the video. Try an H.264 MP4 or a supported WebM file.",
              )
            }
          />
        ) : (
          <p>{playError || "Loading video..."}</p>
        )}
        {source && playError && <div className="playerError">{playError}</div>}
      </div>
      <div className="detailBlock">
        <h3>About this video</h3>
        <p>{v.description || "No description yet."}</p>
        {user && <Report target="videoId" id={v.id} />}
      </div>
    </section>
  );
}
function Profile({
  user,
  setUser,
}: {
  user: UserData | null;
  setUser: (u: UserData) => void;
}) {
  const [message, setMessage] = useState("");
  if (!user) return null;
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    try {
      setUser(
        await api<UserData>("/me", {
          method: "PUT",
          body: JSON.stringify({ displayName: d.get("displayName") }),
        }),
      );
      setMessage("Profile saved.");
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  return (
    <section className="shell section narrow">
      <div className="eyebrow">YOUR ACCOUNT</div>
      <h1>Profile</h1>
      <div className="panel">
        <div className="profileTop">
          <span className="avatar big">{user.display_name[0]}</span>
          <div>
            <h2>{user.display_name}</h2>
            <span className="badge">{user.role}</span>
          </div>
        </div>
        <form onSubmit={save}>
          <label>
            Display name
            <input
              name="displayName"
              defaultValue={user.display_name}
              maxLength={80}
              required
            />
          </label>
          <label>
            Email
            <input value={user.email} readOnly />
          </label>
          <button className="button">Save changes</button>
          {message && <p>{message}</p>}
        </form>
      </div>
    </section>
  );
}
function Notifications({
  list,
  setList,
}: {
  list: Dict[];
  setList: React.Dispatch<React.SetStateAction<Dict[]>>;
}) {
  const [error, setError] = useState("");
  async function read(n: Dict) {
    setError("");
    try {
      await api("/notifications/" + n.id + "/read", { method: "POST" });
      setList((current) =>
        current.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <section className="shell section narrow">
      <div className="eyebrow">STAY IN THE LOOP</div>
      <h1>Notifications</h1>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="stack">
        {list.length ? (
          list.map((n) => (
            <div className="listRow" key={String(n.id)}>
              <Bell size={20} />
              <div>
                <strong>{String(n.body)}</strong>
                <small>{new Date(String(n.created_at)).toLocaleString()}</small>
              </div>
              {!n.is_read && <button onClick={() => read(n)}>Mark read</button>}
            </div>
          ))
        ) : (
          <div className="emptyPanel">All caught up.</div>
        )}
      </div>
    </section>
  );
}
function toLocalInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
function Creator() {
  const streams = useLoad<Stream[]>("/creator/streams", 5000),
    videos = useLoad<Vod[]>("/creator/videos"),
    [tab, setTab] = useState<"streams" | "videos">("streams"),
    [error, setError] = useState(""),
    [publish, setPublish] = useState(""),
    [broadcastStream, setBroadcastStream] = useState<Stream | null>(null),
    [broadcastBusy, setBroadcastBusy] = useState(false),
    [editing, setEditing] = useState<Stream | null>(null),
    [saving, setSaving] = useState(false),
    [uploading, setUploading] = useState(false),
    [progress, setProgress] = useState(0);
  const reloadStreams = streams.reload;
  const onBroadcastStateChange = useCallback(
    (busy: boolean) => {
      setBroadcastBusy(busy);
      void reloadStreams();
    },
    [reloadStreams],
  );
  async function makeStream(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const form = e.currentTarget;
    const d = new FormData(form);
    setSaving(true);
    try {
      const payload = {
        title: d.get("title"),
        description: d.get("description"),
        scheduledAt: d.get("scheduledAt")
          ? new Date(String(d.get("scheduledAt"))).toISOString()
          : null,
      };
      if (editing) {
        await api("/creator/streams/" + editing.id, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        const x = await api<{ stream: Stream; publishUrl: string }>(
          "/creator/streams",
          {
            method: "POST",
            body: JSON.stringify(payload),
          },
        );
        setPublish("");
        setBroadcastStream(x.stream);
      }
      setEditing(null);
      streams.reload();
      form.reset();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  async function key(s: Stream, rotate = false) {
    if (
      rotate &&
      !confirm("Rotate this stream key? Any current broadcast will stop.")
    )
      return;
    try {
      const x = await api<{ publishUrl: string }>(
        "/creator/streams/" + s.id + (rotate ? "/rotate-key" : "/key"),
        { method: rotate ? "POST" : "GET" },
      );
      setPublish(x.publishUrl);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function remove(s: Stream) {
    if (!confirm("Remove this stream?")) return;
    try {
      await api("/creator/streams/" + s.id, { method: "DELETE" });
      streams.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setUploading(true);
    setProgress(0);
    setError("");
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/creator/videos");
    xhr.setRequestHeader("Authorization", "Bearer " + getToken());
    xhr.upload.onprogress = (x) => {
      if (x.lengthComputable)
        setProgress(Math.round((x.loaded / x.total) * 100));
    };
    xhr.onload = () => {
      setUploading(false);
      if (xhr.status >= 200 && xhr.status < 300) {
        form.reset();
        videos.reload();
      } else {
        try {
          setError(JSON.parse(xhr.responseText).error);
        } catch {
          setError("Upload failed");
        }
      }
    };
    xhr.onerror = () => {
      setUploading(false);
      setError("Upload failed");
    };
    xhr.send(data);
  }
  async function saveVideo(
    v: Vod,
    title: string,
    description: string,
    published: boolean,
  ) {
    try {
      await api("/creator/videos/" + v.id, {
        method: "PUT",
        body: JSON.stringify({ title, description, published }),
      });
      videos.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function editVideo(v: Vod) {
    const title = prompt("Video title", v.title);
    if (!title) return;
    const description = prompt("Description", v.description);
    if (description === null) return;
    void saveVideo(v, title, description, !!v.published);
  }
  function toggleVideo(v: Vod) {
    void saveVideo(v, v.title, v.description, !v.published);
  }
  async function deleteVideo(v: Vod) {
    if (!confirm("Delete this video?")) return;
    try {
      await api("/creator/videos/" + v.id, { method: "DELETE" });
      videos.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <section className="shell section">
      <div className="sectionHead">
        <div>
          <div className="eyebrow">MAKE SOMETHING GREAT</div>
          <h1>Creator studio</h1>
          <p className="muted">Manage your broadcasts and video library.</p>
        </div>
      </div>
      <div className="tabs">
        <button
          className={tab === "streams" ? "selected" : ""}
          onClick={() => setTab("streams")}
        >
          <Radio size={17} /> Streams
        </button>
        <button
          className={tab === "videos" ? "selected" : ""}
          onClick={() => setTab("videos")}
        >
          <Video size={17} /> Videos
        </button>
      </div>
      {broadcastStream && (
        <BrowserBroadcaster
          key={broadcastStream.id}
          stream={broadcastStream}
          onClose={() => setBroadcastStream(null)}
          onStateChange={onBroadcastStateChange}
        />
      )}
      {error && <p className="error">{error}</p>}
      {publish && (
        <div className="publish">
          <KeyRound size={20} />
          <div>
            <strong>Advanced encoder connection</strong>
            <code>{publish}</code>
            <small>
              Keep this URL private. Browser broadcasting uses the Go Live
              studio above and does not need this key.
            </small>
          </div>
          <button onClick={() => navigator.clipboard.writeText(publish)}>
            Copy
          </button>
        </div>
      )}
      {tab === "streams" ? (
        <div className="studioGrid">
          <div className="panel">
            <h2>
              <Plus size={19} /> {editing ? "Edit stream" : "New stream"}
            </h2>
            <form key={editing?.id || "new"} onSubmit={makeStream}>
              <label>
                Title
                <input
                  name="title"
                  maxLength={150}
                  required
                  placeholder="What are you streaming?"
                  defaultValue={editing?.title || ""}
                />
              </label>
              <label>
                Description
                <textarea
                  name="description"
                  maxLength={5000}
                  placeholder="Tell people what to expect"
                  defaultValue={editing?.description || ""}
                />
              </label>
              <label>
                Schedule (optional)
                <input
                  name="scheduledAt"
                  type="datetime-local"
                  defaultValue={toLocalInput(editing?.scheduled_at || null)}
                />
              </label>
              <button className="button full" disabled={saving || (broadcastBusy && !editing)}>
                {saving ? "Saving…" : editing ? "Save stream" : "Create stream"}
              </button>
              {editing && (
                <button
                  type="button"
                  className="button full"
                  onClick={() => setEditing(null)}
                >
                  Cancel edit
                </button>
              )}
            </form>
          </div>
          <div className="panel">
            <h2>Your streams</h2>
            {streams.data?.length ? (
              streams.data.map((s) => (
                <div className="managerRow" key={s.id}>
                  <div>
                    <Link to={"/streams/" + s.id}>
                      <strong>{s.title}</strong>
                    </Link>
                    <div>{status(s.status)}</div>
                  </div>
                  <div className="rowActions">
                    <button
                      className="button small"
                      disabled={
                        (broadcastBusy && broadcastStream?.id !== s.id) ||
                        (s.status === "LIVE" && broadcastStream?.id !== s.id) ||
                        s.status === "REMOVED"
                      }
                      onClick={() => {
                        setPublish("");
                        setBroadcastStream(s);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      {broadcastStream?.id === s.id
                        ? "Open studio"
                        : s.status === "LIVE"
                          ? "Live"
                          : "Go live"}
                    </button>
                    <button
                      onClick={() => {
                        setEditing(s);
                        setError("");
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Edit
                    </button>
                    <details className="encoderSettings">
                      <summary>Advanced</summary>
                      <button onClick={() => key(s)}>Stream key</button>
                      <button onClick={() => key(s, true)}>Rotate key</button>
                    </details>
                    <button onClick={() => remove(s)}>Remove</button>
                  </div>
                </div>
              ))
            ) : (
              <p className="muted">No streams yet.</p>
            )}
          </div>
        </div>
      ) : (
        <div className="studioGrid">
          <div className="panel">
            <h2>
              <Upload size={19} /> Upload video
            </h2>
            <form onSubmit={upload}>
              <label>
                Title
                <input name="title" required maxLength={150} />
              </label>
              <label>
                Description
                <textarea name="description" maxLength={5000} />
              </label>
              <label>
                MP4 or WebM (up to 500 MB)
                <input
                  name="file"
                  type="file"
                  accept="video/mp4,video/webm"
                  required
                />
              </label>
              <button className="button full" disabled={uploading}>
                {uploading ? "Uploading " + progress + "%" : "Upload video"}
              </button>
              {uploading && <progress max="100" value={progress} />}
            </form>
          </div>
          <div className="panel">
            <h2>Your videos</h2>
            {videos.data?.length ? (
              videos.data.map((v) => (
                <div className="managerRow" key={v.id}>
                  <div>
                    <Link to={"/videos/" + v.id}>
                      <strong>{v.title}</strong>
                    </Link>
                    <div className="muted">
                      {v.published ? "Published" : "Private"} ·{" "}
                      {(v.size_bytes / 1000000).toFixed(1)} MB
                    </div>
                  </div>
                  <div className="rowActions">
                    <button onClick={() => editVideo(v)}>Edit</button>
                    <button onClick={() => toggleVideo(v)}>
                      {v.published ? "Unpublish" : "Publish"}
                    </button>
                    <button onClick={() => deleteVideo(v)}>Delete</button>
                  </div>
                </div>
              ))
            ) : (
              <p className="muted">No videos yet.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
function Admin() {
  const users = useLoad<Dict[]>("/admin/users"),
    streams = useLoad<Stream[]>("/admin/streams"),
    reports = useLoad<Dict[]>("/admin/reports"),
    stats = useLoad<Dict>("/admin/stats"),
    [error, setError] = useState(""),
    [query, setQuery] = useState("");
  async function action(path: string, body?: Dict) {
    try {
      await api(path, {
        method: "POST",
        body: body ? JSON.stringify(body) : undefined,
      });
      users.reload();
      streams.reload();
      reports.reload();
      stats.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <section className="shell section">
      <div className="eyebrow">PLATFORM CONTROL</div>
      <h1>Admin dashboard</h1>
      {error && <p className="error">{error}</p>}
      <div className="stats">
        {stats.data &&
          Object.entries(stats.data).map(([k, v]) => (
            <div className="stat" key={k}>
              <strong>{String(v)}</strong>
              <span>{k}</span>
            </div>
          ))}
      </div>
      <div className="adminColumns">
        <div className="panel">
          <h2>Users</h2>
          <input
            placeholder="Search users"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {users.data
            ?.filter(
              (u) =>
                String(u.email).toLowerCase().includes(query.toLowerCase()) ||
                String(u.display_name)
                  .toLowerCase()
                  .includes(query.toLowerCase()),
            )
            .map((u) => (
              <div className="managerRow" key={String(u.id)}>
                <div>
                  <strong>{String(u.display_name)}</strong>
                  <small>
                    {String(u.email)} · {String(u.role)}
                  </small>
                </div>
                <div className="rowActions">
                  <select
                    value={String(u.role)}
                    onChange={(e) =>
                      action("/admin/users/" + u.id + "/role", {
                        role: e.target.value,
                      })
                    }
                  >
                    <option>VIEWER</option>
                    <option>CREATOR</option>
                    <option>ADMIN</option>
                  </select>
                  <button
                    onClick={() =>
                      action("/admin/users/" + u.id + "/enabled", {
                        enabled: !u.enabled,
                      })
                    }
                  >
                    {u.enabled ? "Disable" : "Enable"}
                  </button>
                </div>
              </div>
            ))}
        </div>
        <div className="panel">
          <h2>Streams</h2>
          {streams.data?.map((s) => (
            <div className="managerRow" key={s.id}>
              <div>
                <strong>{s.title}</strong>
                <small>{s.status}</small>
              </div>
              <button
                onClick={() => action("/admin/streams/" + s.id + "/remove")}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className="panel reportPanel">
        <h2>Reports</h2>
        {reports.data?.length ? (
          reports.data.map((r) => (
            <div className="managerRow" key={String(r.id)}>
              <div>
                <strong>{String(r.reason)}</strong>
                <small>
                  {String(r.status)} · {String(r.stream_id || r.video_id)}
                </small>
              </div>
              {r.status === "OPEN" && (
                <div className="rowActions">
                  {Boolean(r.stream_id) && (
                    <button
                      onClick={() =>
                        action("/admin/streams/" + r.stream_id + "/remove")
                      }
                    >
                      Remove stream
                    </button>
                  )}
                  {Boolean(r.video_id) && (
                    <button
                      onClick={() =>
                        action("/admin/videos/" + r.video_id + "/unpublish")
                      }
                    >
                      Unpublish video
                    </button>
                  )}
                  <button
                    onClick={() =>
                      action("/admin/reports/" + r.id + "/resolve")
                    }
                  >
                    Resolve
                  </button>
                </div>
              )}
            </div>
          ))
        ) : (
          <p className="muted">No reports.</p>
        )}
      </div>
    </section>
  );
}
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
