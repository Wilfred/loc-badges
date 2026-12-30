import { makeBadge } from "badge-maker";

export function formatCount(count: number): string {
  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumSignificantDigits: 3,
  })
    .format(count)
    .replace("K", "k");
}

export function countBadge(language: string, lines: number): string {
  return makeBadge({
    label: language,
    message: `${formatCount(lines)} LOC`,
    color: "blue",
  });
}

/** A badge for a repo that has no count to show. */
export function statusBadge(status: string): string {
  return makeBadge({ label: "LOC", message: status, color: "lightgrey" });
}
