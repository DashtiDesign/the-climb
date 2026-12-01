import { createRoot } from "react-dom/client";
import { useEffect, useRef } from "react";
import "./styles/global.css";
import { ScreenApp } from "./screen/ScreenApp";
import { PhoneApp } from "./phone/PhoneApp";
import { PracticePage } from "./phone/PracticePage";
import { ART, Art } from "./components/common";

/** Routes: /tv = big screen (open in the TV browser), /join/CODE = phones, / = picker. */
function Home() {
  const tvBtn = useRef<HTMLAnchorElement>(null);
  // Pre-focus for TV remotes only; on phones a focus ring on load looks like a bug.
  useEffect(() => { if (window.innerWidth >= 900) tvBtn.current?.focus(); }, []);
  const link = { textDecoration: "none", display: "grid", placeItems: "center" } as const;
  return (
    <div className="phone-bg">
      <div className="phone" style={{ maxWidth: 720 }}>
        <Art src={ART.hero} className="hero-img" alt="" />
        <div className="phone-main" style={{ justifyContent: "flex-start", marginTop: -54, gap: 16 }}>
          <Art src={ART.logo} className="logo-img" alt="The Climb" fallback={<h1 className="title-text">The Climb</h1>} />
          <a ref={tvBtn} className="btn btn-primary btn-huge" href="/tv" style={link}>📺 Open the big screen</a>
          <a className="btn btn-sky btn-huge" href="/join" style={{ ...link, fontSize: 26 }}>📱 Join on this phone</a>
          <a className="btn btn-block" href="/practice" style={link}>🎮 Practice the mini-games</a>
          <div className="card col">
            <b>How to play</b>
            <span className="muted">1. Open the big screen on the TV. 2. Everyone scans the QR code. 3. The first phone to join is the host and starts the game.</span>
            <span className="muted">On your turn: roll, move, play a quick phone mini-game. Fail it and you draw a forfeit card. First to the crown on tile 23 wins.</span>
            <span className="muted">● Green tiles are easy going. ▲ Red tiles are harder, with bolder forfeits. Anything that involves touching you needs your OK first.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/tv" || path === "/screen") return <ScreenApp />;
  if (path === "/practice") return <PracticePage />;
  const m = path.match(/^\/join(?:\/([A-Za-z0-9]{0,4}))?$/);
  if (m) return <PhoneApp initialCode={(m[1] ?? "").toUpperCase()} />;
  return <Home />;
}

createRoot(document.getElementById("root")!).render(<App />);
