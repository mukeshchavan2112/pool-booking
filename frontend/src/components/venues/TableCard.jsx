import { Disc, Trash2 } from 'lucide-react';
import { formatGameType } from '../../utils/formatters';
import { Button } from '../common/Button';
import { StatusBadge } from '../common/StatusBadge';

export function TableCard({
  table,
  selected = false,
  onSelect = null,
  onDeactivate = null,
  deactivating = false,
}) {
  const isClickable = typeof onSelect === 'function';

  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl border p-4 transition-all ${
        selected
          ? 'border-felt-500 bg-felt-500/10 ring-1 ring-felt-500/50'
          : 'border-navy-800 bg-navy-900/70 hover:border-navy-700'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
            selected ? 'bg-felt-500/20 text-felt-300' : 'bg-navy-800 text-slate-300'
          }`}
        >
          <Disc className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h4 className="truncate text-sm font-semibold text-white">{table.label}</h4>
            {typeof table.is_active === 'boolean' && !table.is_active && (
              <StatusBadge status="inactive" />
            )}
          </div>
          <p className="text-xs text-slate-400">{formatGameType(table.game_type)}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {isClickable && (
          <Button
            size="sm"
            variant={selected ? 'primary' : 'secondary'}
            onClick={() => onSelect(table)}
            aria-pressed={selected}
          >
            {selected ? 'Selected' : 'Check Slots'}
          </Button>
        )}

        {onDeactivate && table.is_active && (
          <Button
            size="sm"
            variant="danger"
            loading={deactivating}
            onClick={() => onDeactivate(table)}
            aria-label={`Deactivate ${table.label}`}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Deactivate
          </Button>
        )}
      </div>
    </div>
  );
}
