export function DataTable({ columns, rows, getRowKey, emptyState = null }) {
  if (!rows || rows.length === 0) {
    return emptyState;
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-navy-800 bg-navy-900/70">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-navy-800 text-left text-sm">
          <thead className="bg-navy-900 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <tr>
              {columns.map((col) => (
                <th key={col.key} scope="col" className={`px-4 py-3.5 ${col.headerClassName || ''}`}>
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-navy-800/80 text-slate-200">
            {rows.map((row) => (
              <tr
                key={getRowKey(row)}
                className="transition-colors hover:bg-navy-800/40"
              >
                {columns.map((col) => (
                  <td key={col.key} className={`whitespace-nowrap px-4 py-3.5 ${col.cellClassName || ''}`}>
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
