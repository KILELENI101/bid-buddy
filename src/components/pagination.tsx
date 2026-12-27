import { ChevronLeft, ChevronRight } from "lucide-react";

/** Page buttons for a long list. Wraps on narrow screens instead of overflowing. */
export function Pagination({
  page,
  pageCount,
  onPage,
  label,
}: {
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  label: string;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav className="mt-8 flex flex-wrap items-center justify-center gap-2" aria-label={label}>
      <button
        onClick={() => onPage(Math.max(page - 1, 1))}
        disabled={page === 1}
        className="flex items-center gap-1 rounded-full border border-border bg-card px-4 py-2 text-sm font-semibold disabled:opacity-40"
      >
        <ChevronLeft className="h-3.5 w-3.5" /> Prev
      </button>
      {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          onClick={() => onPage(n)}
          aria-label={`Page ${n}`}
          aria-current={n === page ? "page" : undefined}
          className={`h-9 w-9 rounded-full text-sm font-bold transition-colors ${
            n === page
              ? "bg-primary text-primary-foreground"
              : "bg-secondary text-secondary-foreground hover:bg-accent"
          }`}
        >
          {n}
        </button>
      ))}
      <button
        onClick={() => onPage(Math.min(page + 1, pageCount))}
        disabled={page === pageCount}
        className="flex items-center gap-1 rounded-full border border-border bg-card px-4 py-2 text-sm font-semibold disabled:opacity-40"
      >
        Next <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </nav>
  );
}

/** Deals rendered per page on the board and the feed. */
export const PAGE_SIZE = 25;
