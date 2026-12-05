import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router";

export function Wordmark({ to = "/" }: { to?: string }) {
  return (
    <Link to={to} className="font-display text-2xl font-extrabold tracking-tight text-ink">
      lineup<span className="text-accent">.</span>
    </Link>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" };

export function Button({ variant = "primary", className = "", ...props }: ButtonProps) {
  const look =
    variant === "primary"
      ? "bg-ink text-paper hover:bg-ink/90"
      : "border border-line bg-card text-ink hover:border-ink/40";
  return (
    <button
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-pill px-6 font-medium transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${look} ${className}`}
      {...props}
    />
  );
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
      <label htmlFor={htmlFor} className="font-medium">
        {children}
      </label>
      {hint !== undefined && <span className="text-muted">{hint}</span>}
    </div>
  );
}

export const inputClass =
  "min-h-12 w-full rounded-xl border border-line bg-card px-4 text-base text-ink placeholder:text-muted/70 focus:border-ink";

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
  children,
}: {
  pressed: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onToggle}
      className={`min-h-11 rounded-pill border px-4 text-base transition-colors duration-150 ${
        pressed
          ? "border-ink bg-ink text-paper"
          : "border-line bg-card text-ink hover:border-ink/40"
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
