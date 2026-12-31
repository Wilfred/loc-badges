import { makeBadge } from "badge-maker";

/** Format a line count with its unit, e.g. "19 KLOC". */
export function formatCount(count: number): string {
  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 0,
  })
    .format(count)
    .replace(/[A-Z]?$/, " $&LOC");
}

export function countBadge(language: string, lines: number): string {
  return makeBadge({
    label: formatCount(lines),
    message: language,
    color: "blue",
  });
}

/** A badge for a repo that has no count to show. */
export function statusBadge(status: string): string {
  return makeBadge({ label: "LOC", message: status, color: "lightgrey" });
}
