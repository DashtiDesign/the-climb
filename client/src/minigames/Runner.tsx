import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { MiniGameDefinition } from "../../../shared/content-schema";
import type { Tier } from "../../../shared/renderer-contract";
import { sfx } from "../state/audio";
import { GAME_COMPONENTS } from "./registry";
import { num } from "./types";
import { GameIcon } from "../components/common";

class Boundary extends Component<{ onCrash: (e: Error) => void; children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false };
  static getDerivedStateFromError() {
    return { crashed: true };
  }
  componentDidCatch(e: Error) {
    this.props.onCrash(e);
  }
  render() {
    return this.state.crashed ? <div className="mg-center">Something broke. This game will be skipped.</div> : this.props.children;
  }
}

export interface RunnerProps {
  def: MiniGameDefinition;
  difficulty: Tier;
  practice: boolean;
  reducedMotion: boolean;
  onProgress?: (text: string) => void;
  onFinish: (outcome: "SUCCESS" | "FAILURE" | "VOID", detail?: string) => void;
}

/** 3-2-1 countdown, timer bar, crash guard, single-result latch. */
export function MiniGameRunner({ def, difficulty, practice, reducedMotion, onProgress, onFinish }: RunnerProps) {
  const config = difficulty === "RED" ? def.redConfig : def.greenConfig;
  const seconds = num(config, "seconds", def.maxDurationMs / 1000);
  const [count, setCount] = useState(3);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [result, setResult] = useState<null | { outcome: "SUCCESS" | "FAILURE" | "VOID"; detail?: string }>(null);
  const doneRef = useRef(false);
  const lastProgress = useRef(0);
  const pendingProgress = useRef<string | null>(null);
  // Games capture callbacks at mount, so route everything through refs to avoid stale closures.
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;

  useEffect(() => {
    if (count <= 0) {
      setStartedAt(Date.now());
      return;
    }
    const t = setTimeout(() => setCount((c) => c - 1), 750);
    return () => clearTimeout(t);
  }, [count]);

  const finish = useCallback(
    (outcome: "SUCCESS" | "FAILURE" | "VOID", detail?: string) => {
      if (doneRef.current) return;
      doneRef.current = true;
      setResult({ outcome, detail });
      if (outcome === "SUCCESS") sfx.success();
      else if (outcome === "FAILURE") sfx.failure();
      // Let the player see the result briefly before handing back.
      setTimeout(() => onFinishRef.current(outcome, detail), practice ? 1400 : 700);
    },
    [practice]
  );

  useEffect(() => {
    if (startedAt === null || result) return;
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n - startedAt >= seconds * 1000) finish("FAILURE", "timeout");
      if (pendingProgress.current && n - lastProgress.current > 300) {
        onProgressRef.current?.(pendingProgress.current);
        pendingProgress.current = null;
        lastProgress.current = n;
      }
    }, 100);
    return () => clearInterval(t);
  }, [startedAt, seconds, finish, result]);

  const progress = useCallback((text: string) => {
    if (!practice) pendingProgress.current = text;
  }, [practice]);

  const Game = GAME_COMPONENTS[def.id];
  const remaining = startedAt ? Math.max(0, seconds - (now - startedAt) / 1000) : seconds;

  return (
    <div className={`mg-runner tier-${difficulty.toLowerCase()}`}>
      <div className="mg-top">
        <GameIcon id={def.id} />
        <span className="mg-title">{def.name}{practice ? " · Practice" : ""}</span>
        <span className={`badge badge-${difficulty.toLowerCase()}`}>{difficulty === "RED" ? "▲ Red" : "● Green"}</span>
        <span className="mg-time" aria-label="seconds left">{Math.ceil(remaining)}s</span>
      </div>
      <div className="mg-timebar"><div style={{ width: `${(remaining / seconds) * 100}%` }} /></div>
      <div className="mg-stage">
        {count > 0 ? (
          <div className="mg-countdown" aria-live="assertive">{count}</div>
        ) : !Game ? (
          <div className="mg-center">Unknown game.</div>
        ) : (
          <Boundary onCrash={(e) => finish("VOID", "crash: " + e.message)}>
            <Game
              config={config}
              difficulty={difficulty}
              practice={practice}
              reducedMotion={reducedMotion}
              onProgress={progress}
              onDone={(o, d) => finish(o, d)}
            />
          </Boundary>
        )}
        {result && (
          <div className={`mg-result mg-result-${result.outcome.toLowerCase()}`} role="status">
            {result.outcome === "SUCCESS" ? "Nailed it!" : result.outcome === "FAILURE" ? (result.detail === "timeout" ? "Time's up!" : "Missed!") : "Skipped"}
          </div>
        )}
      </div>
    </div>
  );
}
