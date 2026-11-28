import { ChevronLeft, ChevronRight } from 'lucide-react';

function buildPageNumbers(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  if (start > 2) pages.push('ellipsis-left');
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (end < totalPages - 1) pages.push('ellipsis-right');
  pages.push(totalPages);
  return pages;
}

export default function PaginationControls({
  currentPage,
  totalItems,
  pageSize = 5,
  onPageChange,
  itemLabel = 'items'
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize || totalPages <= 1) return null;

  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, safePage * pageSize);
  const pageNumbers = buildPageNumbers(safePage, totalPages);

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '10px',
        padding: '12px 14px',
        backgroundColor: 'var(--ws-strip-bg)',
        borderBlockStart: '1px solid var(--ws-border)',
        fontSize: '0.78rem',
        color: 'var(--text-secondary)'
      }}
    >
      <span>
        Showing {startIdx}&ndash;{endIdx} of {totalItems} {itemLabel}
      </span>

      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          disabled={safePage <= 1}
          aria-label="Previous page"
          className="cl-btn cl-btn-xs cl-btn-secondary"
          style={{ paddingInline: '7px' }}
        >
          <ChevronLeft size={13} aria-hidden="true" />
        </button>

        {pageNumbers.map((entry) =>
          typeof entry === 'string' ? (
            <span
              key={entry}
              style={{ paddingInline: '4px', color: 'var(--text-muted)', userSelect: 'none' }}
            >
              &hellip;
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              onClick={() => onPageChange(entry)}
              aria-current={entry === safePage ? 'page' : undefined}
              className={`cl-btn cl-btn-xs ${entry === safePage ? 'cl-btn-primary' : 'cl-btn-secondary'}`}
              style={{ minInlineSize: '26px', justifyContent: 'center' }}
            >
              {entry}
            </button>
          )
        )}

        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          disabled={safePage >= totalPages}
          aria-label="Next page"
          className="cl-btn cl-btn-xs cl-btn-secondary"
          style={{ paddingInline: '7px' }}
        >
          <ChevronRight size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

