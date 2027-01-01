"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Master clock for the editor. Drives the playhead in real time while playing,
 * supports J/K/L shuttle rates and frame stepping.
 */
export function usePlayback(duration: number, fps: number) {
  const [time, setTimeState] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const timeRef = useRef(0);
  const raf = useRef<number | null>(null);
  const last = useRef<number | null>(null);

  const setTime = useCallback(
    (t: number) => {
      const clamped = Math.max(0, Math.min(duration || 0, t));
      timeRef.current = clamped;
      setTimeState(clamped);
    },
    [duration],
  );

  useEffect(() => {
    if (!playing) {
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = null;
      last.current = null;
      return;
    }
    const tick = (now: number) => {
      if (last.current != null) {
        const dt = ((now - last.current) / 1000) * rate;
        let next = timeRef.current + dt;
        if (next >= duration) {
          next = duration;
          setPlaying(false);
        }
        if (next <= 0) {
          next = 0;
          if (rate < 0) setPlaying(false);
        }
        timeRef.current = next;
        setTimeState(next);
      }
      last.current = now;
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = null;
      last.current = null;
    };
  }, [playing, rate, duration]);

  useEffect(() => {
    if (timeRef.current > duration) setTime(duration);
  }, [duration, setTime]);

  const toggle = useCallback(() => {
    if (!playing && timeRef.current >= duration && duration > 0) setTime(0);
    if (!playing) setRate(1);
    setPlaying((p) => !p);
  }, [playing, duration, setTime]);

  const step = useCallback(
    (frames: number) => {
      setPlaying(false);
      setTime(timeRef.current + frames / fps);
    },
    [fps, setTime],
  );

  /** J = reverse faster, K = pause, L = forward faster. */
  const shuttle = useCallback(
    (dir: "J" | "K" | "L") => {
      if (dir === "K") {
        setPlaying(false);
        setRate(1);
        return;
      }
      setRate((r) => {
        if (dir === "L") return r <= 0 ? 1 : Math.min(8, r * 2);
        return r >= 0 ? -1 : Math.max(-8, r * 2);
      });
      setPlaying(true);
    },
    [],
  );

  return { time, setTime, playing, setPlaying, rate, setRate, toggle, step, shuttle };
}
