import React from "react";

const HIBID_BLUE = "#0054A6";
const WHITE = "#ffffff";

/* ── Logo ── */
export function Logo({ height = 40, style = {} }) {
  // In production, replace "/logo.png" with your hosted logo URL
  return (
    <img
      src="/logo.png"
      alt="HiBid"
      style={{ height, objectFit: "contain", ...style }}
      onError={(e) => {
        e.target.style.display = "none";
        e.target.insertAdjacentHTML(
          "afterend",
          `<span style="color:white;font-size:${Math.round(height * 0.55)}px;font-weight:800">HiBid</span>`
        );
      }}
    />
  );
}

/* ── Spinner ── */
export function Spinner({ text = "Working...", light = false }) {
  const borderColor = light ? "rgba(255,255,255,0.2)" : "rgba(0,84,166,0.12)";
  const activeColor = light ? WHITE : HIBID_BLUE;
  const textColor = light ? "rgba(255,255,255,0.8)" : "#888";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 7, padding: 2 }}>
      <div
        style={{
          width: 15,
          height: 15,
          border: `2.5px solid ${borderColor}`,
          borderTop: `2.5px solid ${activeColor}`,
          borderRadius: "50%",
          animation: "spin .7s linear infinite",
          flexShrink: 0,
        }}
      />
      <span style={{ color: textColor, fontSize: 12 }}>{text}</span>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}

/* ── Breadcrumb ── */
export function Breadcrumb({ path, onNav }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 3,
        flexWrap: "wrap",
        marginBottom: 8,
        fontSize: 12,
      }}
    >
      {path.map((p, i) => (
        <span key={i} style={{ display: "flex", alignItems: "center", gap: 3 }}>
          {i > 0 && (
            <span style={{ color: "rgba(255,255,255,0.3)" }}>›</span>
          )}
          <button
            onClick={() => onNav(i)}
            style={{
              background:
                i === path.length - 1
                  ? "rgba(255,255,255,0.18)"
                  : "rgba(255,255,255,0.06)",
              border: "none",
              borderRadius: 5,
              padding: "2px 8px",
              color: WHITE,
              cursor: "pointer",
              fontWeight: i === path.length - 1 ? 700 : 400,
              fontSize: 11,
            }}
          >
            {p.label}
          </button>
        </span>
      ))}
    </div>
  );
}

/* ── Topic Card ── */
export function TopicCard({ topic, color, onDrill, onAsk }) {
  const has = topic.children?.length > 0;
  return (
    <div
      style={{
        background: WHITE,
        borderRadius: 9,
        overflow: "hidden",
        boxShadow: "0 1px 6px rgba(0,0,0,0.05)",
        border: "1px solid rgba(0,0,0,0.04)",
        transition: "all 0.15s",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = "translateY(-1px)";
        e.currentTarget.style.boxShadow = "0 4px 14px rgba(0,0,0,0.09)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "translateY(0)";
        e.currentTarget.style.boxShadow = "0 1px 6px rgba(0,0,0,0.05)";
      }}
    >
      <div
        onClick={onDrill}
        style={{
          padding: "11px 14px",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          gap: 9,
        }}
      >
        <div
          style={{
            width: 30,
            height: 30,
            borderRadius: 6,
            flexShrink: 0,
            fontSize: 14,
            background: has ? `${color}10` : "#f7f7f7",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {has ? "📂" : "📄"}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "#222",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {topic.title}
          </div>
          {has && (
            <div style={{ fontSize: 10, color: "#aaa", marginTop: 1 }}>
              {topic.children.length} sub-topics
            </div>
          )}
        </div>
        <span style={{ fontSize: 13, color: has ? color : "#ccc", flexShrink: 0 }}>
          {has ? "→" : "↗"}
        </span>
      </div>
      <div
        style={{
          borderTop: "1px solid #f0f0f0",
          padding: "5px 14px",
          display: "flex",
          gap: 6,
          alignItems: "center",
        }}
      >
        <button
          onClick={onAsk}
          style={{
            background: "none",
            border: "none",
            fontSize: 10,
            color: HIBID_BLUE,
            cursor: "pointer",
            fontWeight: 500,
            display: "flex",
            alignItems: "center",
            gap: 3,
            padding: "2px 0",
          }}
        >
          💬 Ask Claude
        </button>
        <span style={{ color: "#e8e8e8", fontSize: 10 }}>|</span>
        <a
          href={`https://402ventures.atlassian.net/wiki/pages/${topic.id}`}
          target="_blank"
          rel="noopener noreferrer"
          style={{ fontSize: 10, color: "#aaa", textDecoration: "none", padding: "2px 0" }}
        >
          Confluence ↗
        </a>
      </div>
    </div>
  );
}

/* ── Render markdown-light bold ── */
export function RichText({ text }) {
  return (
    <>
      {text.split(/\*\*(.*?)\*\*/g).map((part, j) =>
        j % 2 === 1 ? <strong key={j}>{part}</strong> : part
      )}
    </>
  );
}