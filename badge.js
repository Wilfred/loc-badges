const { makeBadge } = require("badge-maker");

function formatCount(count) {
  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumSignificantDigits: 3,
  })
    .format(count)
    .replace("K", "k");
}

function countBadge(language, lines) {
  return makeBadge({
    label: language,
    message: `${formatCount(lines)} LOC`,
    color: "blue",
  });
}

/** A badge for a repo that has no count to show. */
function statusBadge(status) {
  return makeBadge({ label: "LOC", message: status, color: "lightgrey" });
}

module.exports = { countBadge, formatCount, statusBadge };
