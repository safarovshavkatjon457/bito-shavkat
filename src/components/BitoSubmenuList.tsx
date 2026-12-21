import React from 'react';
import { Plus, Star } from 'lucide-react';
import { BitoSubmenuItemDef } from '../data/bitoMenuConfig';

interface BitoSubmenuListProps {
  sectionTitle: string;
  items: BitoSubmenuItemDef[];
  favorites: string[];
  onToggleFavorite: (itemId: string) => void;
  onSelect: (item: BitoSubmenuItemDef) => void;
  onQuickAdd?: (item: BitoSubmenuItemDef) => void;
  emptyText?: string;
}

export const BitoSubmenuList: React.FC<BitoSubmenuListProps> = ({
  sectionTitle,
  items,
  favorites,
  onToggleFavorite,
  onSelect,
  onQuickAdd,
  emptyText,
}) => {
  if (items.length === 0) {
    return (
      <div className="bg-white border-b border-slate-200">
        <div className="px-4 sm:px-6 pt-5 pb-2">
          <span className="text-sm font-medium text-[#1F3A93]">{sectionTitle}</span>
        </div>
        <div className="px-6 py-12 text-center text-sm text-slate-400">
          {emptyText || "Bu bo'limda elementlar yo'q"}
        </div>
      </div>
    );
  }

  // Group items preserving order (supports Ombor Screenshot 3 grouped cards!)
  const hasGroups = items.some((i) => Boolean(i.group));
  const groups: Array<{ title: string; list: BitoSubmenuItemDef[] }> = [];

  if (hasGroups) {
    for (const item of items) {
      const gTitle = item.group || sectionTitle;
      const existing = groups.find((g) => g.title === gTitle);
      if (existing) existing.list.push(item);
      else groups.push({ title: gTitle, list: [item] });
    }
  } else {
    groups.push({ title: sectionTitle, list: items });
  }

  return (
    <div className="space-y-2.5 pb-6">
      {groups.map((grp) => (
        <div key={grp.title} className="bg-white border-y border-slate-200/80 first:border-t-0">
          <div className="px-4 sm:px-6 pt-4 pb-1.5">
            <span className="text-sm font-medium text-[#1F3A93]">{grp.title}</span>
          </div>

          <ul className="pb-2">
            {grp.list.map((item) => {
              const Icon = item.icon;
              const isFav = favorites.includes(item.id);
              return (
                <li
                  key={item.id}
                  className="flex items-center px-3 sm:px-5 min-h-[58px] hover:bg-slate-50/80 active:bg-slate-100/80 transition-colors"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(item.id);
                    }}
                    aria-label={isFav ? 'Saralanganlardan olib tashlash' : "Saralanganlarga qo'shish"}
                    className="w-10 h-10 flex items-center justify-center shrink-0 cursor-pointer rounded-full hover:bg-slate-100"
                  >
                    <Star
                      className={`w-5 h-5 transition-colors ${
                        isFav
                          ? 'text-amber-400 fill-amber-400'
                          : 'text-[#E1E4E8] fill-[#E1E4E8]'
                      }`}
                    />
                  </button>

                  <span className="w-px h-7 bg-slate-200 mx-2 shrink-0" aria-hidden="true" />

                  <button
                    type="button"
                    onClick={() => onSelect(item)}
                    className="flex-1 flex items-center gap-4 py-3 text-left min-w-0 cursor-pointer"
                  >
                    <Icon className="w-6 h-6 text-[#1442E6] shrink-0 stroke-[1.9]" />
                    <span className="text-[15.5px] font-normal text-slate-900 truncate">
                      {item.label}
                    </span>
                  </button>

                  {item.hasAdd && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onQuickAdd) onQuickAdd(item);
                        else onSelect(item);
                      }}
                      aria-label={`${item.label} qo'shish`}
                      className="w-10 h-10 rounded-lg bg-[#E9EDFF] hover:bg-[#DCE3FF] text-[#1442E6] flex items-center justify-center shrink-0 ml-2 cursor-pointer transition-colors"
                    >
                      <Plus className="w-5 h-5 stroke-[2]" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
};
