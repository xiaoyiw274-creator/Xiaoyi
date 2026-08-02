import { lazy, StrictMode, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { NearFocus3DSelection } from "../../src/near-focus-3d/NearFocus3D";
import type { EchoMoment, EchoSea } from "../../src/core/emotion-types";
import type { RidgeGraph, RidgeSnapshot } from "../../src/core/types";
import "./styles.css";

const GalaxyView = lazy(() => import("../../src/galaxy-view/GalaxyView"));
const NearFocus2D = lazy(() => import("../../src/near-focus-2d/NearFocus2D"));
const NearFocus3D = lazy(() => import("../../src/near-focus-3d/NearFocus3D"));
const EchoStarmap = lazy(() => import("../../src/echo-starmap/EchoStarmap"));
const EchoGalaxy = lazy(() => import("../../src/echo-galaxy/EchoGalaxy"));

type StarmapData = {
  snapshot: RidgeSnapshot;
  graph: RidgeGraph;
  sea: EchoSea;
  generated_at?: string;
  stats?: { memories: number; edges: number; unassigned: number };
};

const TOKEN_KEY = "starmap_t";

/** Same visual language as NearFocus2D's built-in card, so 2D and 3D feel
 * like the same product. */
function Detail3DCard({ snapshot, selection, asteroidCount }: { snapshot: RidgeSnapshot; selection: NearFocus3DSelection; asteroidCount: number }) {
  return (
    <div
      aria-live="polite"
      style={{ borderTop: "1px solid rgba(255,223,146,0.12)", background: "rgba(2,4,8,0.9)", padding: "8px 14px 10px", minHeight: 72, color: "#cdd8ea", fontSize: 11 }}
    >
      {selection?.kind === "planet" ? (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <span style={{ color: "#efede6", fontSize: 12 }}>{selection.planet.name}</span>
            <span style={{ marginLeft: "auto", opacity: 0.55, fontSize: 9 }}>{selection.planet.memoryCount} 条记忆</span>
          </div>
          {selection.planet.definition && (
            <div style={{ marginTop: 5, opacity: 0.8, lineHeight: 1.5 }}>{selection.planet.definition}</div>
          )}
          {(selection.planet.memories || []).slice(0, 3).map((m) => (
            <div key={m.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 5 }}>
              <span style={{ opacity: 0.75, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.title}</span>
              <span style={{ opacity: 0.4, flexShrink: 0, fontSize: 9 }}>{m.date || ""}</span>
            </div>
          ))}
        </>
      ) : selection?.kind === "star" ? (
        <>
          <div style={{ color: "#efede6", fontSize: 12 }}>{snapshot.star.name}</div>
          {snapshot.star.definition && <div style={{ marginTop: 5, opacity: 0.8 }}>{snapshot.star.definition}</div>}
          <div style={{ marginTop: 5, opacity: 0.55, fontSize: 9 }}>{asteroidCount} 条记忆漂在小行星带,还没找到归属。</div>
        </>
      ) : (
        <div style={{ opacity: 0.5 }}>点恒星或行星 — 它的记忆会出现在这里。</div>
      )}
    </div>
  );
}

type Tab = "galaxy" | "near2d" | "near3d" | "echo2d" | "echo3d";

/** Bottom card for the Echo Sea views — same visual language as the others. */
function EchoDetailCard({ moment }: { moment: EchoMoment | null }) {
  return (
    <div
      aria-live="polite"
      style={{ borderTop: "1px solid rgba(255,223,146,0.12)", background: "rgba(2,4,8,0.9)", padding: "8px 14px 10px", minHeight: 56, color: "#cdd8ea", fontSize: 11 }}
    >
      {moment ? (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <span style={{ color: "#efede6", fontSize: 12 }}>{moment.label || "一个时刻"}</span>
            <span style={{ marginLeft: "auto", opacity: 0.55, fontSize: 9 }}>{moment.date}</span>
          </div>
          <div style={{ marginTop: 5, opacity: 0.7 }}>
            明暗 {moment.valence.toFixed(2)} · 汹涌 {moment.arousal.toFixed(2)}
            {moment.kind === "memory" ? " · 晶体" : moment.kind === "event" ? " · 沉淀" : ""}
          </div>
        </>
      ) : (
        <div style={{ opacity: 0.5 }}>点一颗星 — 那一天的心情会出现在这里。</div>
      )}
    </div>
  );
}

function TokenGate({ onSubmit }: { onSubmit: (t: string) => void }) {
  const [v, setV] = useState("");
  return (
    <div className="loading-state" role="status" style={{ flexDirection: "column", gap: 12 }}>
      <div>这片星系上了锁。</div>
      <input
        type="password"
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && v.trim() && onSubmit(v.trim())}
        placeholder="钥匙"
        style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,223,146,0.25)", borderRadius: 6, padding: "8px 12px", color: "#efede6", fontSize: 13, width: 220, textAlign: "center" }}
      />
      <button type="button" className="view-tab" onClick={() => v.trim() && onSubmit(v.trim())}>
        开门
      </button>
    </div>
  );
}

function App() {
  const [tab, setTab] = useState<Tab>("near3d");
  const [sel3d, setSel3d] = useState<NearFocus3DSelection>(null);
  const [echoSel, setEchoSel] = useState<EchoMoment | null>(null);
  const [data, setData] = useState<StarmapData | null>(null);
  const [phase, setPhase] = useState<"loading" | "locked" | "error" | "ready">("loading");
  const [errMsg, setErrMsg] = useState("");

  const load = (token: string) => {
    setPhase("loading");
    fetch(`/api/starmap?t=${encodeURIComponent(token)}`)
      .then(async (r) => {
        if (r.status === 403) {
          localStorage.removeItem(TOKEN_KEY);
          setPhase("locked");
          return;
        }
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = (await r.json()) as StarmapData;
        localStorage.setItem(TOKEN_KEY, token);
        setData(d);
        setPhase("ready");
      })
      .catch((e) => {
        setErrMsg(String(e));
        setPhase("error");
      });
  };

  useEffect(() => {
    const u = new URL(window.location.href);
    const fromUrl = u.searchParams.get("t");
    if (fromUrl) {
      u.searchParams.delete("t");
      window.history.replaceState(null, "", u.pathname + u.search + u.hash);
    }
    const token = fromUrl || localStorage.getItem(TOKEN_KEY) || "";
    if (!token) {
      setPhase("locked");
      return;
    }
    load(token);
  }, []);

  const tabs: Array<{ key: Tab; label: string; shortLabel: string }> = [
    { key: "near3d", label: "星系 3D", shortLabel: "3D" },
    { key: "near2d", label: "星图 2D", shortLabel: "2D" },
    { key: "galaxy", label: "记忆图谱", shortLabel: "图谱" },
    { key: "echo2d", label: "情绪月空", shortLabel: "月空" },
    { key: "echo3d", label: "情绪星云", shortLabel: "星云" },
  ];
  return (
    <div className="app-shell">
      <header className="app-header">
        <strong className="app-title">小宝 · 记忆星系</strong>
        <span className="app-subtitle">
          {data?.stats ? `${data.stats.memories} 条记忆 · ${data.stats.edges} 条羁绊` : "Observatory Ridge"}
        </span>
        <nav className="view-tabs" aria-label="视图">
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`view-tab${tab === item.key ? " is-active" : ""}`}
              aria-pressed={tab === item.key}
            >
              <span className="tab-label-full">{item.label}</span>
              <span className="tab-label-short">{item.shortLabel}</span>
            </button>
          ))}
        </nav>
      </header>
      <main className="view-stage">
        {phase === "locked" ? (
          <TokenGate onSubmit={load} />
        ) : phase === "loading" ? (
          <div className="loading-state" role="status">正在点亮星系…</div>
        ) : phase === "error" ? (
          <div className="loading-state" role="status">星系没能亮起来: {errMsg} — 刷新重试一下。</div>
        ) : data ? (
          <Suspense fallback={<div className="loading-state" role="status">正在点亮星系…</div>}>
            {tab === "galaxy" ? (
              <GalaxyView graph={data.graph} />
            ) : tab === "near2d" ? (
              <NearFocus2D snapshot={data.snapshot} />
            ) : tab === "near3d" ? (
              <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
                <div style={{ flex: 1, minHeight: 0 }}>
                  <NearFocus3D snapshot={data.snapshot} onSelect={setSel3d} />
                </div>
                <Detail3DCard snapshot={data.snapshot} selection={sel3d} asteroidCount={data.snapshot.asteroids.length} />
              </div>
            ) : tab === "echo2d" ? (
              <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
                <div style={{ flex: 1, minHeight: 0 }}>
                  <EchoStarmap sea={data.sea} onSelect={setEchoSel} />
                </div>
                <EchoDetailCard moment={echoSel} />
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
                <div style={{ flex: 1, minHeight: 0 }}>
                  <EchoGalaxy sea={data.sea} onSelect={setEchoSel} />
                </div>
                <EchoDetailCard moment={echoSel} />
              </div>
            )}
          </Suspense>
        ) : null}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
