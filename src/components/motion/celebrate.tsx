"use client";

import { useEffect } from "react";

const COLOURS = ["#4a7cf0", "#2f5fd6", "#bcd3ff", "#f5b942", "#4cc27f", "#f06a5f"];

/**
 * A short burst of confetti from the top of the screen, for big moments
 * (application sent, someone hired, post live). Nothing on devices that ask
 * for less motion. Purely decorative: hidden from screen readers.
 */
export function burstConfetti(pieces = 70) {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:60";
  document.body.appendChild(layer);
  const w = window.innerWidth;
  const h = window.innerHeight;
  for (let i = 0; i < pieces; i++) {
    const el = document.createElement("span");
    const size = 6 + Math.random() * 6;
    const round = Math.random() < 0.4;
    el.style.cssText = `position:absolute;top:-16px;left:${w / 2}px;width:${size}px;height:${round ? size : size * 0.45}px;background:${COLOURS[i % COLOURS.length]};border-radius:${round ? "999px" : "2px"}`;
    layer.appendChild(el);
    const dx = (Math.random() - 0.5) * w * 0.9;
    const peak = h * (0.15 + Math.random() * 0.2);
    const spin = (Math.random() - 0.5) * 900;
    el.animate(
      [
        { transform: "translate(0, 0) rotate(0deg)", opacity: 1 },
        { transform: `translate(${dx * 0.6}px, ${peak}px) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${dx}px, ${h + 40}px) rotate(${spin}deg)`, opacity: 0.9 },
      ],
      { duration: 1400 + Math.random() * 900, easing: "cubic-bezier(0.22, 1, 0.36, 1)", delay: Math.random() * 120, fill: "forwards" },
    );
  }
  window.setTimeout(() => layer.remove(), 2600);
}

/** Fires confetti once when it appears (e.g. on "Application sent"). */
export function Celebrate() {
  useEffect(() => {
    burstConfetti();
  }, []);
  return null;
}
