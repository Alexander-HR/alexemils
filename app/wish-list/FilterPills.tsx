"use client";

import type { FilterOption } from "./filters";

// A row of pill buttons that narrows the wish list to one filter at a time.
export default function FilterPills({
  options,
  active,
  onChange,
}: {
  options: FilterOption[];
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div role="group" aria-label="Filter Wishes" className="flex flex-wrap gap-2">
      {options.map((option) => {
        const selected = option.id === active;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.id)}
            className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors duration-150 ${
              selected
                ? "border-accent bg-accent font-semibold text-accent-foreground"
                : "border-edge text-subtext hover:border-edge-hover hover:bg-surface-hover christmas:text-foreground christmas:hover:bg-foreground/10"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
