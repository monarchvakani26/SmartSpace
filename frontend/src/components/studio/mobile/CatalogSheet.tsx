import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { FurnitureCatalogItem, FurnitureCategory } from '../../../types';

const isAllCategory = (c: FurnitureCategory) => c.id === 'cat-all' || c.name === 'All Items';

/** Mobile-friendly furniture drawer. Reads the same catalog the desktop palette uses. */
export function CatalogSheet({
  open,
  categories,
  items,
  loading,
  onPick,
  onClose,
}: {
  open: boolean;
  categories: FurnitureCategory[];
  items: FurnitureCatalogItem[];
  loading: boolean;
  onPick: (item: FurnitureCatalogItem) => void;
  onClose: () => void;
}) {
  const [categoryId, setCategoryId] = useState<string>('all');
  const [query, setQuery] = useState('');

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => (categoryId === 'all' || i.categoryId === categoryId) && (!q || i.name.toLowerCase().includes(q)));
  }, [items, categoryId, query]);

  if (!open) return null;

  return (
    <div className="absolute inset-0 z-30 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="Add furniture">
      <button type="button" aria-label="Close furniture drawer" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white text-slate-900 rounded-t-2xl shadow-2xl max-h-[72dvh] flex flex-col pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-center justify-between px-4 pt-3 pb-2">
          <div className="mx-auto absolute left-1/2 -translate-x-1/2 top-1.5 h-1 w-10 rounded-full bg-slate-300" />
          <h2 className="text-sm font-bold text-slate-900">Add furniture</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 -mr-2 rounded-lg text-slate-500 active:bg-slate-100">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 pb-2">
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search furniture"
              className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 outline-none"
            />
          </label>
        </div>

        <div className="flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
          {[{ id: 'all', name: 'All' }, ...categories.filter((c) => !isAllCategory(c))].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoryId(c.id)}
              className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold ${
                categoryId === c.id ? 'bg-primary text-white' : 'bg-slate-100 text-slate-600 active:bg-slate-200'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="overflow-y-auto px-4 pb-4">
          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">Loading catalog…</p>
          ) : shown.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No furniture matches “{query || 'this category'}”.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {shown.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onPick(item)}
                  className="rounded-xl border border-slate-200 bg-white p-3 text-left active:border-primary active:bg-indigo-50"
                >
                  <p className="text-xs font-bold text-slate-900 leading-snug">{item.name}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {item.defaultWidthFt} × {item.defaultHeightFt} ft
                  </p>
                  <p className="text-[11px] font-semibold text-slate-700">₹{item.basePrice.toLocaleString('en-IN')}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
