import React, { useState as state, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Layers,
  Blocks,
  Settings2,
  Plus,
  Search,
  SlidersHorizontal,
  Monitor,
  Smartphone,
  Laptop,
  Ellipsis,
  CircleDashed,
  CircleCheck,
  LoaderCircle,
  X,
  ArrowRight,
  ChevronDown,
  Globe,
  UserRound,
  Copy,
  Check,
  ArrowUpRight,
  Settings,
  Orbit,
} from "lucide-react";
const pages = { Queue: Layers, Agents: Blocks, Settings },
  clients = ["Claude Code", "Codex", "Other MCP client"],
  devices = { Unknown: Globe, Laptop, Phone: Smartphone, Desktop: Monitor },
  statuses = ["All", "Queued", "In progress", "Completed"];
const Logo = ({ name }) => (name === "MindQ" ? <UserRound /> : <Orbit />);
const Device = ({ name }) => React.createElement(devices[name] || Globe);
const date = (n) => new Date(n).toDateString();
function age(n) {
  let m = Math.floor((Date.now() - n) / 60000);
  return m < 1
    ? "Just now"
    : m < 60
      ? m + "m ago"
      : m < 1440
        ? Math.floor(m / 60) + "h ago"
        : Math.floor(m / 1440) + "d ago";
}
function Wave() {
  return (
    <svg
      className="wave"
      viewBox="0 0 600 160"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {Array.from({ length: 39 }, (_, i) => (
        <path
          key={i}
          d={`M0 ${104 - i * 0.9} C145 ${130 - i * 3} 146 ${-55 + i * 5} 285 ${78 + i * 1.25} S440 ${-30 + i * 4.5} 600 ${55 + i * 0.95}`}
          fill="none"
          stroke="#ff692b"
          strokeWidth=".85"
        />
      ))}
    </svg>
  );
}
async function api(path, data) {
  const r = await fetch(
    "/api/" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const json = await r.json();
  if (!r.ok) throw Error(json.error);
  return json;
}
function App() {
  const [db, set] = state();
  const [chosen, pick] = state("Personal"),
    [grant, consent] = state(null);
  const request = location.hash.match(/^#connect=([0-9a-f]{64})$/)?.[1];
  useEffect(() => {
    if (!request && !db?.hosted) return;
    if (!request && db?.user.email) return;
    if (db?.user.email)
      api("oauth", { request, action: "inspect" })
        .then(consent)
        .catch(() => fail("Connection expired. Reconnect from your client."));
    else if (db) open("Sign in");
  }, [db?.user.id]);
  const [page, go] = state("Queue"),
    [tab, select] = state("All"),
    [query, search] = state(""),
    [filter, by] = state(""),
    [modal, show] = state(""),
    [error, fail] = state(""),
    [offline, lost] = state(false),
    [token, key] = state(""),
    [copied, copy] = state(false),
    [busy, wait] = state(false),
    [finding, find] = state(false);
  async function refresh() {
    try {
      let d = await api("state");
      if (!d.user) d = await api("state");
      set(d);
      lost(false);
    } catch {
      lost(true);
    }
  }
  function open(m = "") {
    show(m);
    fail("");
    key("");
    copy(false);
  }
  function reset() {
    search("");
    by("");
    select("All");
    find(false);
  }
  useEffect(() => {
    refresh();
    function resume() {
      if (!document.hidden) refresh();
    }
    document.addEventListener("visibilitychange", resume);
    let t = setInterval(resume, location.protocol === "https:" ? 60000 : 5000);
    const esc = (e) => {
      if (e.key === "Escape") open();
    };
    window.addEventListener("keydown", esc);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("keydown", esc);
    };
  }, []);
  async function save(op, b = {}) {
    wait(true);
    fail("");
    try {
      const r = await api(op, b);
      if (r.redirect) {
        location.replace(r.redirect);
        return;
      }
      if (r.space || ["logout", "auth"].includes(op)) {
        pick(r.space || "Personal");
        reset();
      }
      if (r.token) {
        key(r.token);
        show("Connection key");
      } else open();
      if (["logout", "auth", "add"].includes(op)) {
        reset();
        go("Queue");
      }
      await refresh();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  if (!db) return <main>{offline ? "Reconnecting…" : "Loading MindQ…"}</main>;
  const { user, spaces } = db,
    space = spaces.includes(chosen) ? chosen : "Personal",
    agents = db.agents.filter((x) => x.space === space),
    tasks = db.tasks.filter((x) => x.space === space),
    demo = !user.email,
    t = tasks.find((x) => x.id === modal);
  const matched = tasks.filter(
    (x) =>
      (!filter || filter === x.creator) &&
      [x.title, x.context, x.creator, x.owner, x.notes]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const inTab = (s) => matched.filter((x) => s === "All" || x.status === s);
  const groups = Object.groupBy(inTab(tab), (x) => date(x.created));
  const connect = () => open(demo ? "Create account" : "Connect agent");
  const change = (action) =>
    save("change", {
      id: t.id,
      version: t.version,
      action,
      note: document.querySelector("textarea")?.value || "",
    });
  const submit =
    (op, extra = {}) =>
    (e) => {
      e.preventDefault();
      save(op, {
        space,
        ...Object.fromEntries(new FormData(e.currentTarget)),
        ...extra,
      });
    };
  const config = JSON.stringify(
    {
      mcpServers: {
        mindq: {
          type: "http",
          url: location.origin + "/mcp",
          headers: { Authorization: "Bearer " + token },
        },
      },
    },
    null,
    2,
  );
  return (
    <>
      <header>
        <div className="bar">
          <button
            className="brand"
            onClick={() => {
              go("Queue");
              reset();
            }}
          >
            <span className="mark">
              <i />
              <i />
              <i />
            </span>
            MindQ
          </button>
          <nav>
            {Object.entries(pages).map(([p, I]) => (
              <button
                key={p}
                onClick={() => go(p)}
                className={p === page ? "active" : ""}
              >
                <I />
                {p}
              </button>
            ))}
          </nav>
          <button
            className="account"
            onClick={() => open(db.hosted && demo ? "Sign in" : "Account")}
          >
            <b>{demo ? "D" : user.email[0].toUpperCase()}</b>
            <span>
              {demo
                ? db.hosted
                  ? "Sign in"
                  : "Demo"
                : user.email.split("@")[0]}
            </span>
            <ChevronDown />
          </button>
        </div>
      </header>
      <main>
        <div className="hero">
          <Wave />
          <h1>{page}</h1>
          {page === "Queue" && (
            <span className={"live " + (offline ? "off" : "")}>
              <i />
              {offline ? "Offline" : "Live"}
            </span>
          )}
          {page !== "Settings" && (
            <button
              className="dark"
              onClick={() =>
                page === "Queue"
                  ? open(db.hosted && demo ? "Sign in" : "New task")
                  : connect()
              }
            >
              <Plus />
              {page === "Queue" ? "New task" : "Connect agent"}
            </button>
          )}
        </div>
        {grant && user.email && (
          <article className="card">
            <h2>Authorize a client</h2>
            <p>
              Signed in as {user.email}. The client calls itself {grant.label}.
              Check the callback before approving.
            </p>
            <pre>{grant.redirect}</pre>
            <p>
              This allows reading every task, adding summaries and updating
              claimed tasks in one space. Revoke access under Agents.
            </p>
            <form onSubmit={submit("oauth", { request, action: "allow" })}>
              <label>
                Space
                <select name="space" defaultValue={space}>
                  {spaces.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label>
                Connection name
                <input name="name" required maxLength={40} />
              </label>
              <label>
                Device
                <select name="device">
                  {Object.keys(devices).map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <footer>
                <button
                  type="button"
                  onClick={() => save("oauth", { request, action: "deny" })}
                >
                  Deny
                </button>
                <button className="dark" disabled={busy}>
                  Allow access
                </button>
              </footer>
            </form>
          </article>
        )}
        {page !== "Settings" && (
          <div className="spacebar">
            <Layers />
            <select
              aria-label="Active space"
              value={space}
              onChange={(e) => {
                pick(e.target.value);
                reset();
              }}
            >
              {spaces.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <button onClick={() => open("New space")}>
              <Plus />
              New space
            </button>
            <button onClick={() => go("Settings")}>
              {user.mode}
              <Settings2 />
            </button>
          </div>
        )}
        {db.approvals.map((a) => (
          <article className="card" key={a.id}>
            <h2>Allow one task from {a.name}?</h2>
            <p>
              {a.space} · {a.intent} · Request {a.id.slice(0, 8)}. Match this
              code and the proposed summary in your chat. Approval permits one
              submission and does not verify its contents.
            </p>
            <footer>
              <button
                onClick={() => save("approve", { id: a.id, allow: false })}
              >
                Deny
              </button>
              <button
                className="dark"
                onClick={() => save("approve", { id: a.id, allow: true })}
              >
                Allow once
              </button>
            </footer>
          </article>
        ))}
        {error && !modal && <p className="error">{error}</p>}
        {page === "Queue" ? (
          <>
            <section className="tools">
              <div className="tabs">
                {statuses.map((s) => (
                  <button
                    key={s}
                    className={s === tab ? "selected" : ""}
                    onClick={() => select(s)}
                  >
                    {s}
                    <small>{inTab(s).length}</small>
                  </button>
                ))}
              </div>
              <div className="actions">
                <button
                  aria-label="Search"
                  className={finding ? "active" : ""}
                  onClick={() => {
                    find(!finding);
                    search("");
                  }}
                >
                  <Search />
                </button>
                <button
                  aria-label="Filter"
                  className={filter ? "active" : ""}
                  onClick={() => open("Filter by creator")}
                >
                  <SlidersHorizontal />
                </button>
              </div>
            </section>
            {finding && (
              <input
                autoFocus
                placeholder="Search tasks, agents and notes"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            )}
            {filter && (
              <button className="active" onClick={() => by("")}>
                {filter}
                <X />
              </button>
            )}
            {Object.entries(groups).map(([day, list]) => (
              <section key={day}>
                <h3>
                  {day === date(Date.now())
                    ? "Today"
                    : day === date(new Date().setDate(new Date().getDate() - 1))
                      ? "Yesterday"
                      : day}
                  <span>{list.length}</span>
                </h3>
                <div className="card">
                  {list.map((x) => (
                    <button
                      className="row"
                      key={x.id}
                      onClick={() => open(x.id)}
                    >
                      <span className="info">
                        <strong>{x.title}</strong>
                        <span className="meta">
                          <Logo name={x.provider} />
                          {x.creator}
                          <em>·</em>
                          <Device name={x.device} />
                          {x.device}
                          {x.owner && x.owner !== x.creator && (
                            <span className="owner">
                              <ArrowRight />
                              {x.owner}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className={"status s" + statuses.indexOf(x.status)}>
                        {x.status === "Queued" ? (
                          <CircleDashed />
                        ) : x.status === "Completed" ? (
                          <CircleCheck />
                        ) : (
                          <LoaderCircle />
                        )}
                        {x.status}
                      </span>
                      <time>{age(x.created)}</time>
                      <Ellipsis />
                    </button>
                  ))}
                </div>
              </section>
            ))}
            {!inTab(tab).length && (
              <div className="empty card">
                <Layers />
                <h2>
                  {tasks.length ? "No matching tasks" : "Your queue is clear"}
                </h2>
                <button onClick={tasks.length ? reset : connect}>
                  {tasks.length ? "Show all tasks" : "Connect an agent"}
                  <ArrowUpRight />
                </button>
              </div>
            )}
          </>
        ) : page === "Agents" ? (
          <>
            <article className="card">
              <h2>Connections · {space}</h2>
              <p>
                Each connection grants one space. The Claude Code and Codex
                plugins classify prompts locally. Install from plugins/mindq in
                the source package. For OAuth use {location.origin}/mcp and
                approve access in your browser. Or issue a key for {space}.
              </p>
              {demo && (
                <button onClick={connect} className="active">
                  Create an account to connect <ArrowRight />
                </button>
              )}
              {!demo && !agents.length && <p>No keys issued yet.</p>}
              {agents.map((a) => (
                <div className="line" key={a.id}>
                  <Logo name={a.provider} />
                  <div>
                    {a.name}
                    <p>
                      {a.space} · {a.provider} · {a.device} ·{" "}
                      {a.last
                        ? "Last seen " + age(a.last)
                        : "Awaiting connection"}
                    </p>
                  </div>
                  <button onClick={() => open("Revoke " + a.name)}>
                    Revoke
                  </button>
                </div>
              ))}
            </article>
            <article className="card">
              <h2>Chat instructions</h2>
              <p>
                Add this to each client's instructions or start hook. MindQ can
                only check chats when the client calls it.
              </p>
              <blockquote>
                At the start of each task, classify it locally and call MindQ
                check_capture with intent only. Skip private material, local
                reviews and one-off questions. Ask before sharing uncertain
                work. Use explicit only for a direct queue request. If asked for
                approval, show the proposed summary and request prefix, wait for
                MindQ approval and retry check_capture with the same intent and
                requestId. If approved, enqueue a short summary and next steps
                without secrets. Report only the count unless I ask for details.
                To resume, list tasks, claim one, read its context and release
                with notes or complete with a result.
              </blockquote>
            </article>
          </>
        ) : (
          <>
            <article className="card">
              <h2>Task capture</h2>
              <p>
                Applies to all spaces. Agents can still read and update tasks.
                Only share summaries you have permission to disclose. Changing
                modes cancels pending approvals.
              </p>
              {Object.entries({
                Automatic:
                  "Queue follow-ups and handoffs. Skip quick questions and local reviews. Ask when unsure.",
                "Ask me":
                  "Approve each new task in MindQ before its summary is sent.",
                Manual:
                  "Only queue when you explicitly request it in chat. The agent reports your intent.",
              }).map(([mode, d]) => (
                <button
                  key={mode}
                  className="line"
                  onClick={() => save("mode", { mode })}
                >
                  <div>
                    {mode}
                    <p>{d}</p>
                  </div>
                  {mode === user.mode && <Check />}
                </button>
              ))}
            </article>
            <article className="card">
              <h2>Privacy</h2>
              <a href="/privacy">Read the privacy notice</a>
              <p>
                MindQ stores account details, device labels, last connection
                times and task history in this server’s database until removed.
                Agents in the same space can read its tasks. Your AI provider
                processes whatever its client receives. Deleting a task here
                cannot erase copies already shared.
              </p>
              <p>
                Use a separate space for each trust boundary. Never share
                credentials, private conversations, personal identifiers or
                restricted material. Revoke access in Agents.
              </p>
            </article>
            <article className="card">
              <h2>{user.email || "Demo workspace"}</h2>
              <p>
                {demo
                  ? "Sample tasks and demo changes stay here. New accounts start empty."
                  : "Your MindQ account"}
              </p>
              <button
                className="active"
                onClick={() => open(db.hosted && demo ? "Sign in" : "Account")}
              >
                Manage account
              </button>
            </article>
          </>
        )}
      </main>
      {modal !== "" && (
        <div
          className="veil"
          onMouseDown={(e) => e.target === e.currentTarget && open()}
        >
          <article className="dialog" role="dialog" aria-modal="true">
            <div className="top">
              <h2>{t ? "Task details" : modal}</h2>
              <button aria-label="Close" onClick={() => open()}>
                <X />
              </button>
            </div>
            {modal === "New space" && (
              <form onSubmit={submit("space")}>
                <p>
                  Start an empty queue. Existing connections cannot access it.
                </p>
                <label>
                  Space name
                  <input name="name" required autoFocus maxLength={40} />
                </label>
                <button className="dark">Create space</button>
              </form>
            )}
            {t && (
              <>
                <h2>{t.title}</h2>
                <p>
                  {t.creator} · {t.device} ·{" "}
                  {new Date(t.created).toLocaleString()}
                </p>
                <b>
                  {t.status}
                  {t.owner && " · " + t.owner}
                </b>
                <p className="context">
                  {t.context || "No additional context"}
                </p>
                {t.notes && <blockquote>{t.notes.trim()}</blockquote>}
                <textarea
                  placeholder="Add a result or handoff note"
                  maxLength={8000}
                />
                <footer>
                  {t.status === "Queued" && (
                    <button onClick={() => change("claim")}>Claim</button>
                  )}
                  {t.status === "In progress" && (
                    <button onClick={() => change("release")}>Release</button>
                  )}
                  <button onClick={() => change("note")}>Save note</button>
                  {t.status === "Completed" ? (
                    <button className="dark" onClick={() => change("reopen")}>
                      Reopen
                    </button>
                  ) : (
                    <button className="dark" onClick={() => change("complete")}>
                      Complete
                    </button>
                  )}
                </footer>
                <button
                  onClick={() => {
                    if (
                      window.confirm(
                        "Permanently delete this task and its notes?",
                      )
                    )
                      save("delete", { id: t.id, version: t.version });
                  }}
                >
                  Delete task
                </button>
              </>
            )}
            {modal === "Filter by creator" &&
              ["", ...new Set(tasks.map((x) => x.creator))].map((n) => (
                <button
                  className="line"
                  key={n}
                  onClick={() => {
                    by(n);
                    open();
                  }}
                >
                  {n || "All creators"}
                  {filter === n && <Check />}
                </button>
              ))}
            {modal === "Account" &&
              (demo ? (
                <>
                  <p>
                    You’re viewing sample tasks. Create a private queue to
                    connect your agents. Demo tasks stay separate.
                  </p>
                  <footer>
                    <button onClick={() => open("Sign in")}>Sign in</button>
                    <button className="dark" onClick={connect}>
                      Create account
                    </button>
                  </footer>
                </>
              ) : (
                <>
                  <p>{user.email}</p>
                  <button onClick={() => save("logout")}>Sign out</button>
                </>
              ))}
            {["Sign in", "Create account"].includes(modal) && (
              <form
                onSubmit={submit("auth", {
                  register: modal === "Create account",
                })}
              >
                <label>
                  Email
                  <input required name="email" type="email" />
                </label>
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={10}
                    placeholder="10 or more characters"
                  />
                </label>
                {db.hosted && (
                  <p>
                    Private test. Use fictional tasks only.{" "}
                    <a href="/privacy" target="_blank" rel="noreferrer">
                      Privacy notice
                    </a>
                  </p>
                )}
                {db.hosted && modal === "Create account" && (
                  <label>
                    Invitation code
                    <input
                      required
                      type="password"
                      name="invite"
                      autoComplete="off"
                    />
                  </label>
                )}
                <button className="dark" disabled={busy}>
                  {modal}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    open(modal === "Sign in" ? "Create account" : "Sign in")
                  }
                >
                  {modal === "Sign in" ? "Create account" : "Sign in"}
                </button>
              </form>
            )}
            {["New task", "Connect agent"].includes(modal) && (
              <form onSubmit={submit(modal === "New task" ? "add" : "connect")}>
                <b>Space · {space}</b>
                {modal === "New task" ? (
                  <>
                    <label>
                      Task
                      <input
                        autoFocus
                        name="title"
                        required
                        maxLength={140}
                        placeholder="What needs doing?"
                      />
                    </label>
                    <label>
                      Context
                      <textarea
                        name="context"
                        maxLength={8000}
                        placeholder="Progress, references and next steps"
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <label>
                      Client
                      <select name="provider">
                        {clients.map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Unique name
                      <input
                        name="name"
                        required
                        maxLength={40}
                        placeholder="Claude · Work"
                      />
                    </label>
                    <p>
                      This key allows reading, adding and updating tasks in{" "}
                      <b>{space}</b>. Use a client with HTTP MCP and bearer
                      header support.
                    </p>
                  </>
                )}
                <label>
                  Device
                  <select name="device">
                    {Object.keys(devices).map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <button className="dark" disabled={busy}>
                  {modal === "New task" ? "Add task" : "Create key"}
                </button>
              </form>
            )}
            {modal === "Connection key" && (
              <>
                <p>
                  Save this secret now. It’s shown once. Use the URL and
                  Authorization header in your local MCP client.
                </p>
                <pre>{config}</pre>
                <button
                  className="dark"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(config);
                      copy(true);
                    } catch {
                      fail("Select and copy the configuration above.");
                    }
                  }}
                >
                  <Copy />
                  {copied ? "Copied" : "Copy configuration"}
                </button>
              </>
            )}
            {String(modal).startsWith("Revoke ") && (
              <>
                <p>Access stops and unfinished claims return to the queue.</p>
                <button
                  className="dark"
                  onClick={() =>
                    save("revoke", {
                      id: agents.find((a) => "Revoke " + a.name === modal)?.id,
                    })
                  }
                >
                  Revoke key
                </button>
              </>
            )}
            {error && <p className="error">{error}</p>}
          </article>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
