import { useState, useRef, useEffect } from "react";
import { Spinner, RichText } from "./components";
import { fetchPageContent, askAssistant, pageUrl } from "./api";

const HIBID_BLUE = "#0054A6";
const WHITE = "#ffffff";

export default function AssistantPanel({ role, pageId, pageTitle, onClose, globalMode, space }) {
  const [msgs, setMsgs] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [ctx, setCtx] = useState("");
  const [ready, setReady] = useState(false);
  const end = useRef(null);
  const inp = useRef(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, loading]);

  useEffect(() => {
    if (globalMode) {
      setReady(true);
      setMsgs([
        {
          role: "assistant",
          text: `I'm ready to help with anything in the **${role}** space. Ask me a question and I'll search the documentation, then give you an answer or draft a response.\n\nTry things like:\n• "How do I handle a new customer onboarding?"\n• "Draft a follow-up email for a prospect who saw a demo"\n• "What's the process for submitting a refund?"\n• "Summarize our Global Payments pitch"`,
        },
      ]);
      setTimeout(() => inp.current?.focus(), 100);
    } else {
      loadPage();
    }
  }, [pageId, globalMode]);

  const loadPage = async () => {
    setReady(false);
    setLoading(true);
    try {
      const content = await fetchPageContent(pageId);
      setCtx(content);
      setReady(true);
      setMsgs([
        {
          role: "assistant",
          text: `I've loaded **${pageTitle}**. What would you like to do?\n\n• **Draft a response** — describe the situation\n• **Summarize** — key points from this doc\n• **Find an answer** — ask me anything about it\n• **Create talking points** — for calls or meetings`,
        },
      ]);
    } catch {
      setCtx("");
      setReady(true);
      setMsgs([
        {
          role: "assistant",
          text: `I had trouble loading the page, but I can still search the ${space} space to help. What's your question?`,
        },
      ]);
    }
    setLoading(false);
    setTimeout(() => inp.current?.focus(), 100);
  };

  const send = async () => {
    if (!input.trim() || loading) return;
    const q = input.trim();
    setInput("");
    setMsgs((prev) => [...prev, { role: "user", text: q }]);
    setLoading(true);

    try {
      const history = msgs.map((m) => ({ role: m.role, content: m.text }));
      const answer = await askAssistant({
        role,
        space,
        question: q,
        history,
        pageTitle: globalMode ? null : pageTitle,
        pageContent: globalMode ? null : ctx,
        globalMode,
      });
      setMsgs((prev) => [...prev, { role: "assistant", text: answer }]);
    } catch {
      setMsgs((prev) => [
        ...prev,
        { role: "assistant", text: "Something went wrong. Please try again." },
      ]);
    }
    setLoading(false);
  };

  const quickActions = globalMode
    ? [
        "What are our onboarding steps?",
        "Draft a follow-up email",
        "How do I handle a refund?",
        "Summarize our pitch process",
      ]
    : [
        "Summarize this page",
        "Draft a customer response",
        "Give me the key steps",
        "Create talking points",
      ];

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        right: 0,
        bottom: 0,
        width: "min(460px, 100vw)",
        background: "#f8f9fb",
        boxShadow: "-4px 0 20px rgba(0,0,0,0.12)",
        display: "flex",
        flexDirection: "column",
        zIndex: 1000,
        fontFamily: "'Segoe UI',system-ui,-apple-system,sans-serif",
      }}
    >
      {/* Header */}
      <div
        style={{
          background: HIBID_BLUE,
          padding: "10px 14px",
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ color: WHITE, fontSize: 13, fontWeight: 700 }}>
            💬 Claude Assistant
          </div>
          <div
            style={{
              color: "rgba(255,255,255,0.6)",
              fontSize: 10,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {globalMode
              ? `Searching all ${role} documentation`
              : pageTitle}
          </div>
        </div>
        {!globalMode && (
          <a
            href={pageUrl(pageId)}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              background: "rgba(255,255,255,0.13)",
              border: "none",
              borderRadius: 5,
              color: WHITE,
              padding: "4px 9px",
              fontSize: 10,
              textDecoration: "none",
              fontWeight: 600,
            }}
          >
            View Page ↗
          </a>
        )}
        <button
          onClick={onClose}
          style={{
            background: "rgba(255,255,255,0.13)",
            border: "none",
            borderRadius: 5,
            color: WHITE,
            padding: "4px 9px",
            cursor: "pointer",
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          ✕
        </button>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: 14 }}>
        {msgs.map((m, i) => (
          <div
            key={i}
            style={{
              marginBottom: 8,
              display: "flex",
              justifyContent: m.role === "user" ? "flex-end" : "flex-start",
            }}
          >
            <div
              style={{
                maxWidth: "88%",
                padding: "9px 13px",
                fontSize: 12.5,
                lineHeight: 1.6,
                borderRadius:
                  m.role === "user"
                    ? "11px 11px 3px 11px"
                    : "11px 11px 11px 3px",
                background: m.role === "user" ? HIBID_BLUE : WHITE,
                color: m.role === "user" ? WHITE : "#333",
                boxShadow:
                  m.role === "assistant"
                    ? "0 1px 3px rgba(0,0,0,0.05)"
                    : "none",
                whiteSpace: "pre-wrap",
              }}
            >
              <RichText text={m.text} />
            </div>
          </div>
        ))}
        {loading && (
          <div
            style={{
              background: WHITE,
              borderRadius: 9,
              padding: 9,
              display: "inline-block",
              boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
            }}
          >
            <Spinner text={ready ? "Thinking..." : "Loading docs..."} />
          </div>
        )}
        <div ref={end} />
      </div>

      {/* Quick actions */}
      {msgs.length <= 1 && ready && (
        <div
          style={{
            padding: "0 14px 6px",
            display: "flex",
            gap: 5,
            flexWrap: "wrap",
          }}
        >
          {quickActions.map((q) => (
            <button
              key={q}
              onClick={() => setInput(q)}
              style={{
                background: WHITE,
                border: `1px solid ${HIBID_BLUE}18`,
                borderRadius: 14,
                padding: "4px 10px",
                fontSize: 10,
                color: HIBID_BLUE,
                cursor: "pointer",
                fontWeight: 500,
              }}
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <div
        style={{
          padding: "8px 14px 12px",
          borderTop: "1px solid #e8e8e8",
          display: "flex",
          gap: 7,
        }}
      >
        <input
          ref={inp}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder={
            globalMode
              ? `Ask anything about ${role} docs...`
              : "Ask about this page or request a draft..."
          }
          style={{
            flex: 1,
            padding: "9px 12px",
            borderRadius: 7,
            border: "1px solid #ddd",
            fontSize: 12,
            outline: "none",
          }}
        />
        <button
          onClick={send}
          disabled={loading || !input.trim()}
          style={{
            background: HIBID_BLUE,
            border: "none",
            borderRadius: 7,
            color: WHITE,
            padding: "9px 14px",
            fontSize: 12,
            fontWeight: 700,
            cursor: "pointer",
            opacity: loading || !input.trim() ? 0.4 : 1,
          }}
        >
          Send
        </button>
      </div>
    </div>
  );
}