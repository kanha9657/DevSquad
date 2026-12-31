import { Skeleton } from './Skeleton'

/**
 * columns: [{ key, header, render?(row), align?, width?, className? }]
 */
export default function DataTable({ columns, rows, loading, rowKey = '_id', onRowClick, empty, skeletonRows = 6 }) {
  const showSkeleton = loading && !rows?.length
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            {columns.map((c) => <th key={c.key} style={{ width: c.width, textAlign: c.align }}>{c.header}</th>)}
          </tr>
        </thead>
        <tbody style={{ opacity: loading && rows?.length ? 0.55 : 1, transition: 'opacity .15s' }}>
          {showSkeleton && Array.from({ length: skeletonRows }, (_, i) => (
            <tr key={`s${i}`}>{columns.map((c) => <td key={c.key}><Skeleton h={14} w={`${50 + ((i + c.key.length) % 4) * 12}%`} /></td>)}</tr>
          ))}
          {!showSkeleton && rows?.map((row) => (
            <tr
              key={row[rowKey]}
              className={onRowClick ? 'clickable' : undefined}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter') onRowClick(row) } : undefined}
              tabIndex={onRowClick ? 0 : undefined}
            >
              {columns.map((c) => (
                <td key={c.key} style={{ textAlign: c.align }} className={c.className}>
                  {c.render ? c.render(row) : row[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!loading && !rows?.length && empty}
    </div>
  )
}
