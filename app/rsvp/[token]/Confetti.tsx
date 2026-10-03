"use client";

import React, { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./invitation";

// Something thrown in celebration, drawn on one canvas and gone in about two
// seconds. Two kinds:
//
//   burst   paper confetti thrown up from the bottom corners of whatever it is
//           placed in — the quiz, when a guest finishes it.
//   shower  what a Bengali wedding actually throws: marigold petals, white
//           rajanigandha petals and grains of rice, falling over the whole
//           screen — when a guest says they're coming.
//
// Colours are read from the theme tokens at the moment it fires, so it
// matches light or dark. Nothing at all for anyone who asked for less motion.

type Shape = "paper" | "petal" | "rice";
type Bit = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  spin: number;
  w: number;
  h: number;
  c: string;
  shape: Shape;
  sway: number;
};

const FRAMES = { burst: 100, shower: 140 };

export default function Confetti({
  fire,
  variant = "burst",
  fixed = false,
}: {
  /** Bump to fire again; 0 never fires. */
  fire: number;
  variant?: "burst" | "shower";
  /** Over the whole screen rather than the element it sits in. */
  fixed?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!fire || prefersReducedMotion()) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = canvas.getBoundingClientRect();
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const css = getComputedStyle(canvas);
    const token = (v: string) => css.getPropertyValue(v).trim();
    const colours = ["--color-primary", "--color-accent", "--color-gold-leaf", "--color-primary-light"]
      .map(token)
      .filter(Boolean);
    const marigolds = ["--color-accent", "--color-gold-leaf", "--marigold-edge"].map(token).filter(Boolean);
    const white = token("--shola") || "white";

    const bits: Bit[] =
      variant === "shower"
        ? Array.from({ length: Math.round(Math.min(150, width / 6)) }, (_, i) => {
            const shape: Shape = i % 3 === 2 ? "rice" : "petal";
            const isWhite = shape === "rice" || i % 4 === 1;
            return {
              x: Math.random() * width,
              // Staggered above the top edge so they arrive as a fall, not a wall.
              y: -20 - Math.random() * height * 0.6,
              vx: (Math.random() - 0.5) * 1.2,
              vy: 2 + Math.random() * 2.5,
              r: Math.random() * Math.PI * 2,
              spin: (Math.random() - 0.5) * 0.12,
              w: shape === "rice" ? 2.2 : 5 + Math.random() * 4,
              h: shape === "rice" ? 5 : 9 + Math.random() * 6,
              c: isWhite ? white : marigolds[i % marigolds.length] || colours[0],
              shape,
              sway: Math.random() * Math.PI * 2,
            };
          })
        : Array.from({ length: 90 }, (_, i) => {
            const fromLeft = i % 2 === 0;
            return {
              x: fromLeft ? width * 0.15 : width * 0.85,
              y: height * 0.75,
              vx: (fromLeft ? 1 : -1) * (2 + Math.random() * 5),
              vy: -(6 + Math.random() * 7),
              r: Math.random() * Math.PI,
              spin: (Math.random() - 0.5) * 0.3,
              w: 5 + Math.random() * 5,
              h: 3 + Math.random() * 4,
              c: colours[i % colours.length] || "currentColor",
              shape: "paper" as Shape,
              sway: 0,
            };
          });

    const total = FRAMES[variant];
    let frame = 0;
    let raf = 0;
    const tick = () => {
      frame++;
      ctx.clearRect(0, 0, width, height);
      // The shower holds full strength for most of its fall, then fades.
      const fade = variant === "shower" ? Math.min(1, Math.max(0, (total - frame) / 30)) : Math.max(0, 1 - frame / total);
      for (const b of bits) {
        if (variant === "shower") {
          b.sway += 0.05;
          b.x += b.vx + Math.sin(b.sway) * 0.8;
          b.y += b.vy;
        } else {
          b.vy += 0.22;
          b.vx *= 0.99;
          b.x += b.vx;
          b.y += b.vy;
        }
        b.r += b.spin;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(b.x, b.y);
        ctx.rotate(b.r);
        ctx.fillStyle = b.c;
        if (b.shape === "paper") {
          ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        } else {
          // A petal and a grain are both an ellipse; the petal is pointed by
          // squashing it with a second, narrower one.
          ctx.beginPath();
          ctx.ellipse(0, 0, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
          ctx.fill();
          if (b.shape === "petal") {
            ctx.globalAlpha = fade * 0.35;
            ctx.fillStyle = colours[0] || b.c;
            ctx.beginPath();
            ctx.ellipse(0, b.h * 0.28, b.w / 5, b.h / 5, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
      if (frame < total) raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, width, height);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [fire, variant]);

  return <canvas ref={ref} className={`confetti-canvas${fixed ? " is-fixed" : ""}`} aria-hidden />;
}
