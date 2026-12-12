import { useState } from "react";

type Faq = { readonly question: string; readonly answer: string };

/**
 * Questions as a quiet list; each answer opens under its question. The answer stays in the
 * HTML when closed (prerendered pages and search engines still read it), but is hidden from
 * screen readers and the tab order until opened. Several can be open at once. Ids come from the
 * index, not useId: the prerender and the client tree differ, so useId would not match on hydrate.
 * One list per page.
 */
export function FaqList({ faqs }: { faqs: readonly Faq[] }) {
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());

  const toggle = (index: number) => {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  return (
    <ul className="flex flex-col border-b border-rule">
      {faqs.map((faq, index) => {
        const isOpen = open.has(index);
        const panelId = `faq-answer-${String(index)}`;
        return (
          <li key={faq.question} data-reveal-item className="relative">
            <span
              data-rule
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-px origin-left bg-rule"
            />
            <h3 data-reveal-body>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => {
                  toggle(index);
                }}
                className="faq-toggle group flex w-full items-center justify-between gap-6 py-5 text-left"
              >
                <span className="type-display text-display-md transition-colors duration-200 group-hover:text-accent-text">
                  {faq.question}
                </span>
                <span aria-hidden="true" className="faq-sign" data-open={isOpen}>
                  <span />
                  <span />
                </span>
              </button>
            </h3>
            <div id={panelId} className="faq-panel" data-open={isOpen} inert={!isOpen}>
              <div>
                <p className="max-w-[65ch] pb-6 leading-relaxed text-dim">{faq.answer}</p>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
