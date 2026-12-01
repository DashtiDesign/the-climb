import { createRoot } from "react-dom/client";
import { lazy, Suspense } from "react";
import "./styles/global.css";
import { ART, Art } from "./components/common";

const WorldCheck = lazy(() => import("./world-check"));
const Screen = lazy(() => import("./screen/ScreenApp").then(m => ({ default: m.ScreenApp })));
const Host = lazy(() => import("./phone/HostApp").then(m => ({ default: m.HostApp })));

function Home() {
  return <main className="phone-bg">
    <div className="phone climb-home">
      <Art src={ART.hero} className="hero-img" />
      <div className="climb-launch">
        <Art src={ART.logo} className="logo-img" alt="The Climb" fallback={<h1>The Climb</h1>} />
        <div className="card climb-welcome">
          <h2>Race your team to the summit</h2>
          <p>Roll a real die, take on a challenge together, and race through six biomes to the summit.</p>
          <a className="btn btn-primary" href="/tv">Open the big screen</a>
          <small>Pair one host phone from the TV. Everyone else plays in the room.</small>
        </div>
      </div>
    </div>
  </main>;
}

function App() {
  const path = location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/tv" || path === "/screen") return <Screen />;
  if (/^\/host(?:\/[A-Za-z0-9]{4})?$/.test(path)) return <Host />;
  if (path === "/world-check") return <WorldCheck />;
  return <Home />;
}

createRoot(document.getElementById("root")!).render(<Suspense fallback={<p className="climb-load">Opening The Climb…</p>}><App /></Suspense>);
