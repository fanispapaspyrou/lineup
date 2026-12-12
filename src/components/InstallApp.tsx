import { useRef, useSyncExternalStore } from "react";
import { installMode, iosShareLocation, promptInstall, subscribeInstall } from "../lib/install.ts";

/** iOS Safari's Share glyph, so the steps point at the icon people actually see. */
function ShareIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="inline size-5 align-[-0.2em]"
    >
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M7 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  );
}

/**
 * "Install app": the browser's own prompt on Chrome/Edge/Android, the Add to Home Screen steps on
 * iOS, and nothing where the app is installed or can't be. `className` styles the trigger.
 */
export function InstallApp({ className }: { className: string }) {
  const mode = useSyncExternalStore(subscribeInstall, installMode, () => null);
  const dialog = useRef<HTMLDialogElement>(null);
  if (mode === null) return null;

  return (
    <>
      <button
        type="button"
        aria-label="Install app"
        className={className}
        onClick={() => {
          if (mode === "native")
            promptInstall().catch(() => {
              // Chrome refused the prompt; the button is already gone (no event left to use).
            });
          else dialog.current?.showModal();
        }}
      >
        {/* One flex item: in an inline-flex button with no gap, a bare text node and the span
            become separate items and the span's leading space collapses ("Installapp"). */}
        <span>
          Install<span className="max-sm:hidden"> app</span>
        </span>
      </button>
      {mode === "ios" && (
        <dialog
          ref={dialog}
          aria-labelledby="install-title"
          className="m-auto w-[min(100%-2rem,24rem)] rounded-card border border-fg/15 bg-surface p-0 text-fg shadow-toast backdrop:bg-ground/70"
          onClick={(event) => {
            // Only the backdrop closes it: the dialog has no padding, so a tap on the content
            // lands on the inner panel, never on the dialog element itself.
            if (event.target === event.currentTarget) event.currentTarget.close();
          }}
        >
          <div className="p-6">
            <h2 id="install-title" className="type-display text-display-md">
              Add Lineup to your Home Screen
            </h2>
            <ol className="mt-5 flex flex-col gap-4">
              <li className="flex gap-3">
                <span className="w-5 shrink-0 type-display text-display-md leading-numeral text-accent">
                  1
                </span>
                <span>
                  Tap <ShareIcon /> <span className="font-semibold">Share</span>{" "}
                  {iosShareLocation() === "toolbar"
                    ? "in Safari's toolbar."
                    : "in the address bar."}
                </span>
              </li>
              <li className="flex gap-3">
                <span className="w-5 shrink-0 type-display text-display-md leading-numeral text-accent">
                  2
                </span>
                <span>
                  Choose <span className="font-semibold">Add to Home Screen</span>, then{" "}
                  <span className="font-semibold">Add</span>.
                </span>
              </li>
            </ol>
            <form method="dialog" className="mt-6">
              <button
                type="submit"
                className="inline-flex min-h-12 w-full items-center justify-center rounded-control bg-fg px-6 font-semibold text-ground transition-colors duration-150 hover:bg-fg-soft"
              >
                Got it
              </button>
            </form>
          </div>
        </dialog>
      )}
    </>
  );
}
