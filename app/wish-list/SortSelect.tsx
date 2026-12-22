"use client";

import { SORT_OPTIONS, type SortId } from "./sorting";

// Chooses the order of the wish list.
export default function SortSelect({
  active,
  onChange,
}: {
  active: SortId;
  onChange: (id: SortId) => void;
}) {
  return (
    <label className="ml-auto flex items-center gap-2 text-sm">
      Sort by
      <select
        value={active}
        onChange={(e) => onChange(e.target.value as SortId)}
        className="rounded border border-edge bg-surface px-3 py-1.5 text-foreground outline-none focus:border-edge-hover focus:ring-2 focus:ring-ring christmas:rounded-full"
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
