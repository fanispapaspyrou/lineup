import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { setFieldPaused, useFieldPaused } from "../lib/field-motion.ts";
import { createSift, type Sift } from "../lib/sift.ts";
import { PauseIcon, PlayIcon } from "./icons.tsx";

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
  const paused = useFieldPaused();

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
    sift.current?.setPaused(paused);
  }, [paused]);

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

/**
 * Stops and starts the particles, for a panel where they never stop by themselves. It sits in the
 * panel's corner; with reduced motion nothing moves, so there is nothing to pause. A panel as tall as
 * the window takes it at the `top`, clear of the analytics banner.
 */
export function SiftToggle({ top = false }: { top?: boolean }) {
  const paused = useFieldPaused();
  const label = paused ? "Play animation" : "Pause animation";
  const Icon = paused ? PlayIcon : PauseIcon;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        setFieldPaused(!paused);
      }}
      className={`absolute right-2 flex size-11 items-center justify-center rounded-control text-dim transition-colors duration-150 hover:text-fg motion-reduce:hidden sm:right-3 ${top ? "top-2 sm:top-3" : "bottom-2 sm:bottom-3"}`}
    >
      <Icon className="size-4" />
    </button>
  );
}
