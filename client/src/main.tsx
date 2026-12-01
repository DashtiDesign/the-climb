import { createRoot } from "react-dom/client";
import { useEffect, useRef } from "react";
import "./styles/global.css";
import { ScreenApp } from "./screen/ScreenApp";
import { PhoneApp } from "./phone/PhoneApp";
import { PracticePage } from "./phone/PracticePage";

/** Routes: /tv = big screen (open in the TV browser), /join/CODE = phones, / = picker. */
function Home() {
  const tvBtn = useRef<HTMLAnchorElement>(null);
  useEffect(() => tvBtn.current?.focus(), []);
  return (
    <div className="phone" style={{ maxWidth: 720 }}>
      <div className="phone-main center col" style={{ gap: 20 }}>
        <div className="logo" style={{ fontSize: 56 }}>The <span>Climb</span></div>
        <p className="lead">A party race up a 24-tile board. One big screen, one phone each.</p>
        <a ref={tvBtn} className="btn btn-primary btn-huge" href="/tv" style={{ textDecoration: "none", display: "grid", placeItems: "center" }}>
          📺 Open the big screen
        </a>
        <a className="btn btn-block btn-huge" href="/join" style={{ textDecoration: "none", display: "grid", placeItems: "center", fontSize: 28 }}>
          📱 Join on this phone
        </a>
        <a className="btn btn-block btn-ghost" href="/practice" style={{ textDecoration: "none", display: "grid", placeItems: "center" }}>
          🎮 Practice the mini-games
        </a>
        <div className="card col" style={{ textAlign: "left" }}>
          <b>How to play</b>
          <span className="muted">1. Open the big screen on the TV. 2. Everyone scans the QR code. 3. The first phone to join is the host and starts the game.</span>
          <span className="muted">On your turn: roll, move, play a quick phone mini-game. Fail it and you draw a forfeit card. First to the crown on tile 23 wins.</span>
          <span className="muted">Green tiles are easy going. Red tiles are harder, with bolder forfeits. Anything that involves touching you needs your OK first.</span>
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
