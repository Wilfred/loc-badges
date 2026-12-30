function formatCount(count) {
  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumSignificantDigits: 3,
  })
    .format(count)
    .replace("K", "k");
}

function escapeXml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Approximate width in pixels of `text` in 11px Verdana. */
function textWidth(text) {
  let width = 0;
  for (const char of text) {
    if (/[ .,:;'!|ijlIt]/.test(char)) width += 4;
    else if (/[mwMW]/.test(char)) width += 10;
    else if (/[A-Z+#]/.test(char)) width += 8;
    else width += 7;
  }
  return width;
}

function renderBadge(label, message, color = "#0969da") {
  const labelText = textWidth(label);
  const messageText = textWidth(message);
  const labelWidth = labelText + 12;
  const messageWidth = messageText + 12;
  const width = labelWidth + messageWidth;
  const title = escapeXml(`${label}: ${message}`);

  // textLength keeps the text inside the badge when Verdana isn't installed.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${title}">
<title>${title}</title>
<clipPath id="r"><rect width="${width}" height="20" rx="3"/></clipPath>
<g clip-path="url(#r)">
<rect width="${labelWidth}" height="20" fill="#444"/>
<rect x="${labelWidth}" width="${messageWidth}" height="20" fill="${color}"/>
</g>
<g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">
<text x="6" y="14" textLength="${labelText}">${escapeXml(label)}</text>
<text x="${labelWidth + 6}" y="14" textLength="${messageText}">${escapeXml(message)}</text>
</g>
</svg>
`;
}

module.exports = { formatCount, renderBadge };
