import type { ComponentChildren } from "preact";
import { render } from "preact-render-to-string";

const STYLE = `:root { color-scheme: light dark; }
body { max-width: 40rem; margin: 3rem auto; padding: 0 1rem; font: 1rem/1.5 system-ui, sans-serif; }
pre { padding: 0.75rem; overflow-x: auto; border: 1px solid #8888; border-radius: 4px; }
`;

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function Time({ timestamp }: { timestamp: number }) {
  const date = new Date(timestamp);
  return (
    <time
      dateTime={date.toISOString()}
    >{`${DATE_FORMAT.format(date)} UTC`}</time>
  );
}

interface PageProps {
  title: string;
  style: string;
  children: ComponentChildren;
}

function Page({ title, style, children }: PageProps) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <style dangerouslySetInnerHTML={{ __html: STYLE + style }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

/** Render a whole HTML document. */
export function renderPage(props: PageProps): string {
  return `<!doctype html>${render(<Page {...props} />)}`;
}
