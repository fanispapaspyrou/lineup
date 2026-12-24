import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { createSift, type Sift } from "../lib/sift.ts";

export interface SiftHandle {
  /** Scans once and fills every lit score dot inside `root`. */
  fill: (root: HTMLElement | null) => void;
}

/** The particle field behind a dark panel. It fills its parent, which must be positioned. */
export function SiftField({
  ref,
  every,
}: {
  ref?: Ref<SiftHandle>;
  /** Scans on its own, this often (ms). */ every?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sift = useRef<Sift | null>(null);

  useEffect(() => {
    if (canvas.current === null) return;
    const field = createSift(canvas.current);
    sift.current = field;
    return () => {
      field.destroy();
      sift.current = null;
    };
  }, []);

  useEffect(() => {
    if (every === undefined) return;
    const timer = window.setInterval(() => {
      sift.current?.scan();
    }, every);
    return () => {
      window.clearInterval(timer);
    };
  }, [every]);

  useImperativeHandle(ref, () => ({
    fill: (root) => {
      if (root === null) return;
      sift.current?.scan([...root.querySelectorAll<HTMLElement>("[data-score-dot]")]);
    },
  }));

  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
    />
  );
}
