import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router";

/** The mark: a field of dots with one lit, the one that fits. */
function Mark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className="size-8 shrink-0">
      <rect width="32" height="32" rx="9" fill="var(--color-night)" />
      <g fill="#fff" fillOpacity="0.55">
        {[8, 16, 24].flatMap((y) =>
          [8, 16, 24].map((x) =>
            x === 24 && y === 8 ? null : (
              <circle key={`${String(x)}-${String(y)}`} cx={x} cy={y} r="2.3" />
            ),
          ),
        )}
      </g>
      <circle cx="24" cy="8" r="4.2" fill="var(--color-accent)" />
    </svg>
  );
}

export function Wordmark({ to = "/", compact = false }: { to?: string; compact?: boolean }) {
  return (
    <Link
      reloadDocument={to === "/"}
      to={to}
      aria-label="lineup, home"
      className="inline-flex min-h-11 items-center gap-2.5 text-xl font-bold tracking-tight text-fg"
    >
      <Mark />
      <span className={compact ? "max-sm:hidden" : "max-[21rem]:hidden"}>Lineup</span>
    </Link>
  );
}

/** The page grid every surface shares, so edges line up from masthead to footer. */
export const pageClass = "mx-auto w-full max-w-page px-4 sm:px-6 lg:px-8";

/** The bar at the top of every page: wordmark left, navigation right. */
export function Masthead({
  to = "/",
  compact = false,
  children,
}: {
  to?: string;
  /** The app's bar holds four links: phones show the mark alone. */
  compact?: boolean;
  children?: ReactNode;
}) {
  return (
    <header className="pt-[env(safe-area-inset-top)]">
      <div className={`${pageClass} flex min-h-17 items-center justify-between gap-2 sm:gap-6`}>
        <Wordmark to={to} compact={compact} />
        {children !== undefined && (
          <nav className="flex items-center gap-0.5 sm:gap-1">{children}</nav>
        )}
      </div>
    </header>
  );
}

/** A link or button in the masthead. */
export const mastLinkClass =
  "inline-flex min-h-11 items-center whitespace-nowrap rounded-control px-2 max-[23.5rem]:px-1.5 font-medium text-fg-soft transition-colors duration-150 hover:bg-fg/5 hover:text-fg last:-mr-2 sm:px-3.5 sm:last:-mr-3.5";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost";
};

export const inkLook = "bg-ink text-paper hover:bg-ink/85";
/** The primary button on a dark panel. */
export const paperLook = "bg-paper text-ink hover:bg-paper/85";
export const ghostLook = "bg-surface text-fg ring-1 ring-inset ring-fg/14 hover:ring-fg/40";

const BUTTON_LOOK = { primary: inkLook, ghost: ghostLook } as const;

export const buttonBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-5 font-semibold transition-[background-color,box-shadow,scale] duration-150 ease-out active:scale-97 disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100";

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
  "min-h-12 w-full rounded-control border border-fg/50 bg-surface px-4 text-base text-fg transition-[border-color,box-shadow] duration-150 placeholder:text-dim hover:border-fg focus:border-fg focus:shadow-focus focus:outline-none disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:border-fg/50 aria-[invalid=true]:border-danger";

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
      className={`inline-flex min-h-11 items-center gap-2 rounded-control border px-4 text-base transition-[background-color,border-color,color,scale] duration-150 ease-out active:scale-97 disabled:cursor-not-allowed disabled:opacity-55 disabled:active:scale-100 ${
        pressed
          ? "border-fg bg-fg text-ground"
          : "border-fg/20 bg-surface text-fg hover:border-fg/60"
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
