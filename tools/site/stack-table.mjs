// Prose tables (class="table--stack") stack into one card per row on narrow screens instead of crushing each
// column to a few letters (defect D-055, check C-48). Shared by the project page and the standalone ecosystem page.
export const STACK_CSS = `
@media (min-width: 601px) { .table--stack td { min-width: 9rem; } }
@media (max-width: 600px) {
  .table--stack thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .table--stack, .table--stack tbody, .table--stack tr, .table--stack th[scope="row"], .table--stack td { display: block; width: auto; }
  .table--stack tr { border-top: 1px solid var(--line); padding: 10px 0; }
  .table--stack tbody tr:first-child { border-top: 0; }
  .table--stack th[scope="row"], .table--stack td { border-top: 0; border-bottom: 0; padding: 4px 14px; overflow-wrap: anywhere; }
  .table--stack td[data-label]::before { content: attr(data-label); display: block; font-size: 13px; font-weight: 600; color: var(--ink-2); }
}
`;
