"use client";

import { useEffect } from "react";

/**
 * Marks each `data-rise` block once it has been seen, and the CSS does the rest.
 * Blocks are only hidden after this has run, so nothing is lost without JavaScript.
 */
export function Reveal() {
  useEffect(() => {
    const blocks = [...document.querySelectorAll<HTMLElement>("[data-rise]")];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.rise = "in";
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.2 },
    );
    for (const block of blocks) {
      if (block.getBoundingClientRect().top < window.innerHeight * 0.9) block.dataset.rise = "in";
      else {
        block.dataset.rise = "wait";
        observer.observe(block);
      }
    }
    return () => observer.disconnect();
  }, []);
  return null;
}
