"use client";

import { FINISHES, finish, useFinish } from "./finishes";
import styles from "./player.module.css";

/** The colours section's flat ground, which follows the chosen colour. */
export function FinishGround({ children, ...rest }: React.ComponentProps<"section">) {
  const { ground } = useFinish();
  return (
    <section {...rest} style={{ backgroundColor: ground }}>
      {children}
    </section>
  );
}

export function FinishPicker() {
  const current = useFinish();
  return (
    <fieldset className={styles.finishes}>
      <legend className="sr-only">Case colour</legend>
      <div className={styles.swatches}>
        {FINISHES.map((option) => (
          <label key={option.id} className={styles.swatch} style={{ "--swatch": option.body } as React.CSSProperties}>
            <input
              type="radio"
              name="finish"
              value={option.id}
              checked={option.id === current.id}
              onChange={() => finish.choose(option)}
            />
            <span className="sr-only">{option.name}</span>
          </label>
        ))}
      </div>
      <p className={styles.finishName} aria-live="polite">
        {current.name}
      </p>
    </fieldset>
  );
}
