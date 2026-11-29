import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { apiFetch, type Me } from "../lib/api";
import { Icon } from "../components/ui";

type Msg = { role: "user" | "assistant"; content: string };

const PRESETS = [
  { tag: "Contabil", text: "Cum recuperez acciza pe motorină în Italia și care sunt termenele?" },
  { tag: "Avocat", text: "Ce clauze obligatorii trebuie să conțină un contract de transport conto terzi în Italia?" },
  { tag: "Secretară", text: "Fă-mi un rezumat al scadențelor urgente și ce trebuie să programez săptămâna asta." },
  { tag: "Contabil", text: "Ce trebuie verificat lunar la F24 și la salariile șoferilor?" },
];

/** Minimal, safe markdown: paragraphs, bullet/numbered lists, **bold**, `code`, headings. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part.startsWith("`") && part.endsWith("`") ? <code key={i}>{part.slice(1, -1)}</code> : <Fragment key={i}>{part}</Fragment>,
  );
}
function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const L = list.ordered ? "ol" : "ul";
    blocks.push(<L key={blocks.length}>{list.items.map((it, i) => <li key={i}>{inline(it)}</li>)}</L>);
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const ul = line.match(/^\s*[-*•]\s+(.*)/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)/);
    if (ul || ol) {
      const ordered = Boolean(ol);
      if (!list || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      list.items.push((ul ?? ol)![1]);
      continue;
    }
    flush();
    if (!line.trim()) continue;
    const h = line.match(/^#{1,4}\s+(.*)/);
    blocks.push(h ? <h4 key={blocks.length}>{inline(h[1])}</h4> : <p key={blocks.length}>{inline(line)}</p>);
  }
  flush();
  return <>{blocks}</>;
}

export function Assistant({ me }: { me: Me }) {
  const [messages, setMessages] = useState<Msg[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem("tl:chat") ?? "[]");
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sessionStorage.setItem("tl:chat", JSON.stringify(messages.slice(-30)));
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    const next: Msg[] = [...messages, { role: "user", content }];
    setMessages([...next, { role: "assistant", content: "" }]);
    setInput("");
    setBusy(true);
    try {
      const res = await apiFetch("/ai", { method: "POST", body: JSON.stringify({ messages: next }) });
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        setMessages([...next, { role: "assistant", content: acc }]);
      }
    } catch (e) {
      setMessages([...next, { role: "assistant", content: `**Eroare:** ${(e as Error).message}` }]);
    } finally {
      setBusy(false);
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send(input);
  };

  return (
    <div className="assistant">
      <div className="page-head">
        <div>
          <p className="eyebrow">Asistent AI executiv</p>
          <h1>Secretară, contabil și avocat.</h1>
        </div>
        {messages.length > 0 && (
          <button className="btn btn--ghost" onClick={() => setMessages([])} disabled={busy}>Conversație nouă</button>
        )}
      </div>

      <section className="chat card">
        {messages.length === 0 ? (
          <div className="chat__intro">
            <div className="chat__orb"><Icon name="spark" size={26} /></div>
            <h3>Cu ce te ajut azi, {(me.name || me.email).split(/[\s@]/)[0]}?</h3>
            <p className="muted">Asistentul vede scadențele din sistem și răspunde în română, cu termenii italieni oficiali.</p>
            <div className="presets">
              {PRESETS.map((p) => (
                <button key={p.text} onClick={() => send(p.text)}>
                  <span className="tag">{p.tag}</span>
                  {p.text}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="chat__log">
            {messages.map((m, i) => (
              <div key={i} className={`bubble bubble--${m.role}`}>
                {m.role === "assistant" ? (m.content ? <Markdown text={m.content} /> : <span className="typing"><i /><i /><i /></span>) : m.content}
              </div>
            ))}
            <div ref={endRef} />
          </div>
        )}
        <form className="chat__input" onSubmit={submit}>
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder="Întreabă orice: accize, contracte, CMR, F24, timpi de conducere…"
          />
          <button className="btn btn--primary" disabled={busy || !input.trim()} aria-label="Trimite"><Icon name="send" /></button>
        </form>
      </section>
      <p className="muted small disclaimer">Răspunsurile AI sunt orientative. Pentru decizii fiscale sau juridice importante, confirmă cu commercialista sau avvocato.</p>
    </div>
  );
}
