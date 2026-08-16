import { useState, useCallback } from "react";
import TREE from "./tree";
import { fetchChildren, pageUrl } from "./api";
import { Logo, Spinner, Breadcrumb, TopicCard } from "./components";
import AssistantPanel from "./AssistantPanel";

const HIBID_BLUE = "#0054A6";
const HIBID_DARK = "#003d7a";
const WHITE = "#ffffff";

export default function App() {
  const [view, setView] = useState("home"); // "home" | "role"
  const [role, setRole] = useState(null);
  const [path, setPath] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dynamicChildren, setDynamicChildren] = useState({});
  const [panel, setPanel] = useState(null); // { pageId, pageTitle, global }

  /* Resolve current topic list from path */
  const currentTopics = useCallback(() => {
    if (!role) return [];
    let items = TREE[role].topics;
    for (let i = 1; i < path.length; i++) {
      const node = items.find((t) => t.id === path[i].id);
      if (node?.children) items = node.children;
      else if (dynamicChildren[path[i].id]) items = dynamicChildren[path[i].id];
      else return [];
    }
    return items;
  }, [role, path, dynamicChildren]);

  /* Drill into a topic — static children or fetch dynamically */
  const handleDrill = async (topic) => {
    if (topic.children?.length) {
      setPath((p) => [...p, { label: topic.title, id: topic.id }]);
    } else {
      setLoading(true);
      const kids = dynamicChildren[topic.id] || (await fetchChildren(topic.id));
      if (kids.length) {
        setDynamicChildren((prev) => ({ ...prev, [topic.id]: kids }));
        setPath((p) => [...p, { label: topic.title, id: topic.id }]);
      } else {
        window.open(pageUrl(topic.id), "_blank");
      }
      setLoading(false);
    }
  };

  const openPageAssistant = (topic) =>
    setPanel({ pageId: topic.id, pageTitle: topic.title, global: false });
  const openGlobalAssistant = () =>
    setPanel({ pageId: null, pageTitle: null, global: true });
  const closePanel = () => setPanel(null);

  const selectRole = (r) => {
    setRole(r);
    setView("role");
    setPath([{ label: r, id: null }]);
    setPanel(null);
  };
  const goHome = () => {
    setView("home");
    setRole(null);
    setPath([]);
    setPanel(null);
  };

  /* ── HOME SCREEN ── */
  if (view === "home") {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: `linear-gradient(160deg,${HIBID_BLUE} 0%,${HIBID_DARK} 100%)`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "'Segoe UI',system-ui,-apple-system,sans-serif",
          padding: 24,
        }}
      >
        <div style={{ textAlign: "center", marginBottom: 40 }}>
          <div style={{ marginBottom: 20, display: "flex", justifyContent: "center" }}>
            <Logo height={52} />
          </div>
          <div
            style={{
              fontSize: 28,
              fontWeight: 700,
              color: WHITE,
              letterSpacing: -0.3,
              marginBottom: 6,
            }}
          >
            Knowledge Assistant
          </div>
          <div
            style={{
              fontSize: 14,
              color: "rgba(255,255,255,0.6)",
              maxWidth: 440,
              margin: "0 auto",
              lineHeight: 1.5,
            }}
          >
            Browse documentation, get answers, and draft responses — powered by
            your Confluence knowledge base and Claude AI.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: 16,
            flexWrap: "wrap",
            justifyContent: "center",
            maxWidth: 780,
          }}
        >
          {Object.entries(TREE).map(([name, cfg]) => (
            <button
              key={name}
              onClick={() => selectRole(name)}
              style={{
                background: WHITE,
                border: "none",
                borderRadius: 14,
                padding: "26px 20px",
                width: 225,
                cursor: "pointer",
                textAlign: "center",
                boxShadow: "0 6px 24px rgba(0,0,0,0.14)",
                transition: "all 0.2s",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 8,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-4px)";
                e.currentTarget.style.boxShadow = "0 12px 36px rgba(0,0,0,0.22)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "translateY(0)";
                e.currentTarget.style.boxShadow = "0 6px 24px rgba(0,0,0,0.14)";
              }}
            >
              <div style={{ fontSize: 34 }}>{cfg.icon}</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: cfg.color }}>
                {name}
              </div>
              <div style={{ fontSize: 11, color: "#777", lineHeight: 1.4 }}>
                {cfg.desc}
              </div>
            </button>
          ))}
        </div>

        <div
          style={{ marginTop: 30, color: "rgba(255,255,255,0.25)", fontSize: 10 }}
        >
          Powered by Confluence & Claude • 402 Ventures
        </div>
      </div>
    );
  }

  /* ── ROLE VIEW ── */
  const cfg = TREE[role];
  const topics = currentTopics();

  return (
    <div
      style={{
        minHeight: "100vh",
        background: `linear-gradient(160deg,${HIBID_BLUE} 0%,${HIBID_DARK} 100%)`,
        fontFamily: "'Segoe UI',system-ui,-apple-system,sans-serif",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* ── Header ── */}
      <div
        style={{
          background: "rgba(0,0,0,0.12)",
          padding: "8px 14px",
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <button
          onClick={goHome}
          style={{
            background: "rgba(255,255,255,0.1)",
            border: "none",
            borderRadius: 6,
            color: WHITE,
            padding: "5px 11px",
            cursor: "pointer",
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          ← Home
        </button>
        <Logo height={26} />
        <div
          style={{
            width: 1,
            height: 22,
            background: "rgba(255,255,255,0.15)",
          }}
        />
        <div style={{ flex: 1 }}>
          <div
            style={{
              color: WHITE,
              fontSize: 13,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: 5,
            }}
          >
            <span>{cfg.icon}</span> {role}
          </div>
          <div style={{ color: "rgba(255,255,255,0.4)", fontSize: 9 }}>
            Browse docs • Ask Claude • Draft responses
          </div>
        </div>
      </div>

      {/* ── Global Ask Claude bar ── */}
      <div
        style={{
          background: "rgba(255,255,255,0.07)",
          padding: "10px 14px",
          borderBottom: "1px solid rgba(255,255,255,0.05)",
        }}
      >
        <div style={{ maxWidth: 660, margin: "0 auto" }}>
          <button
            onClick={openGlobalAssistant}
            style={{
              width: "100%",
              padding: "11px 14px",
              borderRadius: 10,
              border: "1px solid rgba(255,255,255,0.12)",
              background: "rgba(255,255,255,0.05)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 10,
              transition: "all 0.15s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "rgba(255,255,255,0.1)";
              e.currentTarget.style.borderColor = "rgba(255,255,255,0.22)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "rgba(255,255,255,0.05)";
              e.currentTarget.style.borderColor = "rgba(255,255,255,0.12)";
            }}
          >
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 7,
                background: "rgba(255,255,255,0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 15,
                flexShrink: 0,
              }}
            >
              💬
            </div>
            <div style={{ flex: 1, textAlign: "left" }}>
              <div style={{ color: WHITE, fontSize: 12, fontWeight: 600 }}>
                Ask Claude anything about {role}
              </div>
              <div style={{ color: "rgba(255,255,255,0.45)", fontSize: 10 }}>
                Search docs, get answers, draft responses — no need to find the
                page first
              </div>
            </div>
            <div style={{ color: "rgba(255,255,255,0.35)", fontSize: 16 }}>→</div>
          </button>
        </div>
      </div>

      {/* ── Topic browser ── */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "12px 14px 24px",
          marginRight: panel ? "min(460px,100vw)" : 0,
          transition: "margin 0.2s",
        }}
      >
        <div style={{ maxWidth: 660, margin: "0 auto" }}>
          <Breadcrumb
            path={path}
            onNav={(i) => setPath((p) => p.slice(0, i + 1))}
          />

          {loading && <Spinner text="Loading..." light />}

          {!loading && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {topics.map((t, i) => (
                <TopicCard
                  key={t.id || i}
                  topic={t}
                  color={cfg.color}
                  onDrill={() => handleDrill(t)}
                  onAsk={() => openPageAssistant(t)}
                />
              ))}
              {topics.length === 0 && path.length > 1 && (
                <div
                  style={{
                    background: WHITE,
                    borderRadius: 9,
                    padding: 16,
                    textAlign: "center",
                  }}
                >
                  <div style={{ fontSize: 12, color: "#777", marginBottom: 8 }}>
                    No sub-topics found.
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      justifyContent: "center",
                    }}
                  >
                    <a
                      href={pageUrl(path[path.length - 1].id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        color: HIBID_BLUE,
                        fontWeight: 600,
                        fontSize: 12,
                        textDecoration: "none",
                      }}
                    >
                      Open in Confluence ↗
                    </a>
                    <button
                      onClick={() =>
                        openPageAssistant({
                          id: path[path.length - 1].id,
                          title: path[path.length - 1].label,
                        })
                      }
                      style={{
                        background: "none",
                        border: "none",
                        color: HIBID_BLUE,
                        fontWeight: 600,
                        fontSize: 12,
                        cursor: "pointer",
                      }}
                    >
                      💬 Ask Claude
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Assistant slide-in panel ── */}
      {panel && (
        <AssistantPanel
          role={role}
          pageId={panel.pageId}
          pageTitle={panel.pageTitle}
          onClose={closePanel}
          globalMode={panel.global}
          space={cfg.space}
        />
      )}
    </div>
  );
}