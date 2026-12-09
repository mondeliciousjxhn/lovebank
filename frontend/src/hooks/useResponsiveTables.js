import { useEffect } from 'react';

// Lets every list table turn into labelled cards on phones (see index.css), without changing the
// pages: each cell gets its column heading as a data-label. Tables can opt out with data-no-stack.
function label(root) {
  root.querySelectorAll('table').forEach((table) => {
    if (table.hasAttribute('data-no-stack')) return;
    const headings = [...table.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    if (!headings.length) return;
    if (!table.hasAttribute('data-stack')) table.setAttribute('data-stack', '');
    table.querySelectorAll('tbody tr').forEach((row) => {
      let col = 0;
      [...row.children].forEach((cell) => {
        const span = Number(cell.getAttribute('colspan')) || 1;
        const text = span === 1 ? headings[col] : '';
        if (text && cell.getAttribute('data-label') !== text) cell.setAttribute('data-label', text);
        col += span;
      });
    });
  });
}

export default function useResponsiveTables(ref) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    let frame = 0;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => label(root));
    };
    run();
    const observer = new MutationObserver(run);
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [ref]);
}
