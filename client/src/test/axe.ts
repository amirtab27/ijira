import axe from 'axe-core';

/** Runs axe on a container and returns readable violations; empty means pass. */
export async function axeViolations(root: Element = document.body): Promise<string[]> {
  const result = await axe.run({ include: [root], exclude: [['[data-radix-focus-guard]']] } as axe.ElementContext, {
    // jsdom can't lay out or paint. Contrast is checked in a real browser on the preview route.
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return result.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 120)).join(' | ')}`,
  );
}
