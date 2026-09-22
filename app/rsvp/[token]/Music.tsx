"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Music2, VolumeX } from "lucide-react";

// The wedding's track, if the family set one.
//
// Nothing plays until the guest touches the page: the scroll's unrolling tap
// calls `start()`, which is the gesture browsers require before sound. After
// that a floating button pauses and resumes it, and a guest who turned it off
// stays off on their next visit (per browser, in localStorage). It pauses
// while the tab is hidden, so a phone in a pocket isn't still playing.

const OFF_KEY = "wcd.invite.music.off";

function readOff(): boolean {
  try {
    return window.localStorage.getItem(OFF_KEY) === "1";
  } catch {
    return false;
  }
}

function writeOff(off: boolean) {
  try {
    if (off) window.localStorage.setItem(OFF_KEY, "1");
    else window.localStorage.removeItem(OFF_KEY);
  } catch {
    /* private window — the choice just isn't remembered */
  }
}

export function useInviteMusic(url: string | null) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const resumeOnShow = useRef(false);

  const ensure = useCallback(() => {
    if (!url) return null;
    if (!audioRef.current) {
      const a = new Audio(url);
      a.loop = true;
      a.preload = "none";
      a.volume = 0.5;
      a.addEventListener("play", () => setPlaying(true));
      a.addEventListener("pause", () => setPlaying(false));
      a.addEventListener("error", () => setPlaying(false));
      audioRef.current = a;
    }
    return audioRef.current;
  }, [url]);

  const play = useCallback(() => {
    const a = ensure();
    // A link that won't play just leaves the button showing "off".
    a?.play().catch(() => setPlaying(false));
  }, [ensure]);

  /** From the opening tap: plays unless this guest turned the music off before. */
  const start = useCallback(() => {
    if (readOff()) return;
    play();
  }, [play]);

  const toggle = useCallback(() => {
    const a = audioRef.current;
    if (a && !a.paused) {
      a.pause();
      writeOff(true);
    } else {
      writeOff(false);
      play();
    }
  }, [play]);

  useEffect(() => {
    const onVis = () => {
      const a = audioRef.current;
      if (!a) return;
      if (document.visibilityState === "hidden") {
        resumeOnShow.current = !a.paused;
        a.pause();
      } else if (resumeOnShow.current) {
        resumeOnShow.current = false;
        a.play().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(
    () => () => {
      audioRef.current?.pause();
      audioRef.current = null;
    },
    [url]
  );

  return { available: !!url, playing, start, toggle };
}

export function MusicToggle({
  music,
  title,
}: {
  music: ReturnType<typeof useInviteMusic>;
  title: string | null;
}) {
  if (!music.available) return null;
  const label = music.playing ? "Pause the music" : "Play the music";
  return (
    <button
      type="button"
      className={`music-toggle${music.playing ? " is-playing" : ""}`}
      onClick={music.toggle}
      aria-pressed={music.playing}
      aria-label={title ? `${label}: ${title}` : label}
      title={title || undefined}
    >
      {music.playing ? (
        <span className="music-bars" aria-hidden>
          <span />
          <span />
          <span />
          <span />
        </span>
      ) : (
        <VolumeX size={18} aria-hidden />
      )}
      <Music2 size={11} className="music-note" aria-hidden />
    </button>
  );
}
