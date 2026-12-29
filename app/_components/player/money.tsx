"use client";

import { useEffect, useState } from "react";

type Currency = { currency: string; rate: number };

let request: Promise<Currency | null> | undefined;

/** The visitor's currency and what a Danish krone is worth in it. Asked for once per visit. */
const visitorCurrency = () =>
  (request ??= fetch("/mp3-player/currency")
    .then((response) => (response.ok ? (response.json() as Promise<Currency>) : null))
    .catch(() => null));

const krone = (kr: number) => `${kr}\u00a0kr`;

/** Two leading digits are as exact as "about" gets. */
const roughly = (amount: number) => {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(amount)) - 1);
  return Math.round(amount / step) * step;
};

function useMoney(kr: number, about: boolean) {
  const [text, setText] = useState(() => krone(kr));
  useEffect(() => {
    let left = false;
    void visitorCurrency().then((visitor) => {
      if (left || !visitor || visitor.currency === "DKK") return;
      const amount = about ? roughly(kr * visitor.rate) : kr * visitor.rate;
      const whole = about || amount >= 20;
      setText(
        new Intl.NumberFormat(navigator.language, {
          style: "currency",
          currency: visitor.currency,
          ...(whole && { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
        }).format(amount),
      );
    });
    return () => {
      left = true;
    };
  }, [kr, about]);
  return text;
}

export function Price({ kr }: { kr: number }) {
  return <span className="whitespace-nowrap">{useMoney(kr, false)}</span>;
}

export function Total({ kr }: { kr: number }) {
  return <span className="whitespace-nowrap">{useMoney(kr, true)}</span>;
}
