"use client";

import React, { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./invitation";

// A short burst of paper confetti over whatever it is placed in, drawn on one
// canvas and gone in under two seconds. Colours are read from the theme tokens
// at the moment it fires, so it matches light or dark. Nothing at all for
// anyone who asked for less motion.

type Bit = { x: number; y: number; vx: number; vy: number; r: number; spin: number; w: number; h: number; c: string };

export default function Confetti({ fire }: { fire: number }) {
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
    const colours = ["--color-primary", "--color-accent", "--color-gold-leaf", "--color-primary-light"]
      .map((v) => css.getPropertyValue(v).trim())
      .filter(Boolean);

    const bits: Bit[] = Array.from({ length: 90 }, (_, i) => {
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
        c: colours[i % colours.length] || "#d99b0c",
      };
    });

    let frame = 0;
    let raf = 0;
    const tick = () => {
      frame++;
      ctx.clearRect(0, 0, width, height);
      const fade = Math.max(0, 1 - frame / 100);
      for (const b of bits) {
        b.vy += 0.22;
        b.vx *= 0.99;
        b.x += b.vx;
        b.y += b.vy;
        b.r += b.spin;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(b.x, b.y);
        ctx.rotate(b.r);
        ctx.fillStyle = b.c;
        ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        ctx.restore();
      }
      if (frame < 100) raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, width, height);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [fire]);

  return <canvas ref={ref} className="confetti-canvas" aria-hidden />;
}
