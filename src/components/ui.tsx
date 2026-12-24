import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router";

/** The wordmark, with its full stop. */
export function Wordmark({ to = "/" }: { to?: string }) {
  return (
    <Link
      reloadDocument={to === "/"}
      to={to}
      aria-label="lineup, home"
      className="type-display inline-flex min-h-11 items-center text-display-md leading-none text-fg"
    >
      {/* Centred in its 44px row; the full stop keeps to the baseline inside. */}
      <span className="inline-flex items-baseline">
        lineup
        <span
          aria-hidden="true"
          className="ml-[0.07em] inline-block size-[0.18em] rounded-pill bg-current"
        />
      </span>
    </Link>
  );
}

/** The page grid every surface shares, so edges line up from masthead to footer. */
export const pageClass = "mx-auto w-full max-w-page px-4 sm:px-6 lg:px-8";

/** The bar across the top of every page: wordmark left, navigation right, on the page grid. */
export function Masthead({ to = "/", children }: { to?: string; children?: ReactNode }) {
  return (
    <header className="bg-ground pt-[env(safe-area-inset-top)]">
      <div className={`${pageClass} flex min-h-14 items-center justify-between gap-2 sm:gap-4`}>
        <Wordmark to={to} />
        {children !== undefined && (
          <nav className="flex items-center gap-0.5 sm:gap-1">{children}</nav>
        )}
      </div>
    </header>
  );
}

/** A link or button in the masthead. */
export const mastLinkClass =
  "inline-flex min-h-11 items-center whitespace-nowrap rounded-control px-2 font-medium text-fg underline-offset-4 decoration-2 hover:underline sm:px-3 last:pr-0";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "accent";
};

/** Primary is ink; accent (amber) is reserved for the one action a screen is about. */
export const accentLook = "bg-accent text-ink hover:bg-ink hover:text-accent";
/** The main action on an amber field, where an amber button would disappear. */
export const inkLook = "bg-ink text-accent hover:bg-paper hover:text-ink";
export const ghostLook = "border-2 border-fg bg-transparent text-fg hover:bg-fg hover:text-ground";

const BUTTON_LOOK = {
  primary: "bg-fg text-ground hover:bg-fg-soft",
  accent: accentLook,
  ghost: ghostLook,
} as const;

export const buttonBase =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-control px-6 font-semibold transition-[background-color,border-color,scale] duration-150 ease-out active:scale-97 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100";

export function Button({ variant = "primary", className = "", ...props }: ButtonProps) {
  return <button className={`${buttonBase} ${BUTTON_LOOK[variant]} ${className}`} {...props} />;
}

export function FieldLabel({
  htmlFor,
  children,
  hint,
}: {
  htmlFor?: string;
  children: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <label htmlFor={htmlFor} className="shrink-0 font-semibold">
        {children}
      </label>
      {hint !== undefined && <span className="text-dim">{hint}</span>}
    </div>
  );
}

export const inputClass =
  "min-h-12 w-full rounded-control border-2 border-fg/25 bg-surface px-4 text-base text-fg transition-[border-color,box-shadow] duration-150 placeholder:text-dim hover:border-fg/60 focus:border-fg focus:shadow-focus focus:outline-none disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:border-fg/25 aria-[invalid=true]:border-danger";

export function ErrorText({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="text-danger">
      {children}
    </p>
  );
}

/** A toggle chip: aria-pressed carries the state for screen readers and tests. */
export function Chip({
  pressed,
  onToggle,
  disabled = false,
  children,
}: {
  pressed: boolean;
  onToggle: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onToggle}
      className={`inline-flex min-h-11 items-center gap-2 rounded-control border-2 px-4 text-base transition-[background-color,border-color,color,scale] duration-150 ease-out active:scale-97 disabled:cursor-not-allowed disabled:opacity-55 disabled:active:scale-100 ${
        pressed ? "border-fg bg-fg text-ground" : "border-fg/25 bg-surface text-fg hover:border-fg"
      }`}
    >
      {children}
    </button>
  );
}

export function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1A12 12 0 0 0 12 24z"
      />
      <path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.7V6.6h-4a12 12 0 0 0 0 10.8z" />
      <path
        fill="#EA4335"
        d="M12 4.8c1.7 0 3.3.6 4.5 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8z"
      />
    </svg>
  );
}

/** A short page wait (session, profile, sources): a sweeping line beside what is loading. */
export function Loading({ label }: { label: string }) {
  return (
    <p className="flex animate-rise items-center gap-3 text-dim" role="status">
      <span aria-hidden="true" className="skeleton h-1.5 w-12 rounded-pill" />
      {label}
    </p>
  );
}
