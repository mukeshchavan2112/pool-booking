import { NavLink } from 'react-router-dom';

export function Sidebar({ title, items }) {
  return (
    <aside className="w-full shrink-0 lg:w-64" aria-label={`${title} navigation`}>
      <div className="rounded-2xl border border-navy-800 bg-navy-900/70 p-3">
        <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          {title}
        </p>
        <nav className="mt-1 flex flex-row gap-1 overflow-x-auto lg:flex-col">
          {items.map((item) => {
            const Icon = item.icon;
            if (item.disabled || !item.to) {
              return (
                <span
                  key={item.label}
                  aria-disabled="true"
                  title={item.hint || 'Select a venue first'}
                  className="flex shrink-0 cursor-not-allowed items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-500 opacity-60"
                >
                  {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  <span>{item.label}</span>
                </span>
              );
            }
            return (
              <NavLink
                key={item.label}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-felt-500/15 text-felt-300'
                      : 'text-slate-300 hover:bg-navy-800 hover:text-white'
                  }`
                }
              >
                {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
    </aside>
  );
}
