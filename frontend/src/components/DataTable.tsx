import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';

export interface DataColumn<T> {
  key: string;
  label: string;
  numeric?: boolean;
  /** Value used for sorting. Omit for columns that cannot be sorted. */
  sortValue?: (row: T) => number | string;
  render: (row: T) => ReactNode;
}

interface Props<T> {
  columns: DataColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  rowClass?: (row: T) => string;
  /** Text searched when the user types in the search box. */
  searchText: (row: T) => string;
  searchLabel: string;
  defaultSortKey: string;
  defaultSortDir?: 'asc' | 'desc';
  pageSize?: number;
  emptyText?: string;
}

/**
 * Table with a search box, sortable headers, a sticky header row and pagination.
 * Rows are filtered by the parent first (e.g. by priority); this component handles the rest.
 */
export default function DataTable<T>({
  columns,
  rows,
  rowKey,
  rowClass,
  searchText,
  searchLabel,
  defaultSortKey,
  defaultSortDir = 'desc',
  pageSize = 10,
  emptyText = 'Nothing matches this search.',
}: Props<T>) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState(defaultSortKey);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSortDir);
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q ? rows.filter((r) => searchText(r).toLowerCase().includes(q)) : rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return base;
    const getValue = col.sortValue;
    const sign = sortDir === 'asc' ? 1 : -1;
    return [...base].sort((a, b) => {
      const va = getValue(a);
      const vb = getValue(b);
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * sign;
      return String(va).localeCompare(String(vb)) * sign;
    });
  }, [rows, query, searchText, columns, sortKey, sortDir]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pageCount - 1);
  const visible = filtered.slice(current * pageSize, current * pageSize + pageSize);

  const toggleSort = (key: string) => {
    if (key === sortKey) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('desc');
    }
    setPage(0);
  };

  return (
    <div className="dtable">
      <div className="dtable__controls">
        <label className="dtable__search">
          <span className="sr-only">{searchLabel}</span>
          <input
            type="search"
            placeholder={searchLabel}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <span className="note" aria-live="polite">
          {filtered.length} of {rows.length} shown
        </span>
      </div>

      {filtered.length === 0 ? (
        <p className="note">{emptyText}</p>
      ) : (
        <div className="table-wrap table-wrap--scroll">
          <table>
            <thead>
              <tr>
                {columns.map((c) => {
                  const sortable = !!c.sortValue;
                  const active = sortable && c.key === sortKey;
                  return (
                    <th
                      key={c.key}
                      className={c.numeric ? 'n' : undefined}
                      aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
                    >
                      {sortable ? (
                        <button type="button" className="sortbtn" onClick={() => toggleSort(c.key)}>
                          {c.label}
                          <span aria-hidden="true">{active ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ' ↕'}</span>
                        </button>
                      ) : (
                        c.label
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={rowKey(row)} className={rowClass?.(row)}>
                  {columns.map((c) => (
                    <td key={c.key} className={c.numeric ? 'n' : undefined}>
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pageCount > 1 && (
        <nav className="dtable__pager" aria-label="Table pages">
          <button type="button" className="btn btn--ghost" onClick={() => setPage(Math.max(0, current - 1))} disabled={current === 0}>
            Previous
          </button>
          <span className="note">Page {current + 1} of {pageCount}</span>
          <button type="button" className="btn btn--ghost" onClick={() => setPage(Math.min(pageCount - 1, current + 1))} disabled={current >= pageCount - 1}>
            Next
          </button>
        </nav>
      )}
    </div>
  );
}
