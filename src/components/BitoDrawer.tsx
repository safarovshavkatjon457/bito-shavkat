import React, { useState } from 'react';
import {
  ChevronDown,
  Lock,
  LogOut,
  RefreshCw,
  ScanBarcode,
  Search,
  UserCog,
  X,
} from 'lucide-react';
import { BITO_DRAWER_ITEMS } from '../data/bitoMenuConfig';
import { useScript } from '../i18n/scriptContext';
import { AccessRole, BitoSectionId, Warehouse } from '../types';

interface BitoDrawerProps {
  open: boolean;
  onClose: () => void;
  activeSection: BitoSectionId;
  onSelectSection: (id: BitoSectionId) => void;
  userName: string;
  userContact: string;
  businessName: string;
  accessRole: AccessRole;
  selectedBranchId: string;
  warehouses: Warehouse[];
  isSyncing: boolean;
  onBranchChange: (id: string) => void;
  onRoleChange: (role: AccessRole) => void;
  onOpenSearch: () => void;
  onOpenScanner: () => void;
  onOpenPinLock: () => void;
  onSyncNow: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
}

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'Bi';
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.replace(/^./, (c) => c.toUpperCase());
  }
  return clean.slice(0, 2);
}

const ROLE_LABELS: Record<AccessRole, string> = {
  admin: 'Admin',
  manager: 'Menejer',
  kassir: 'Kassir',
  omborchi: 'Omborchi',
};

export const BitoDrawer: React.FC<BitoDrawerProps> = ({
  open,
  onClose,
  activeSection,
  onSelectSection,
  userName,
  userContact,
  businessName,
  accessRole,
  selectedBranchId,
  warehouses,
  isSyncing,
  onBranchChange,
  onRoleChange,
  onOpenSearch,
  onOpenScanner,
  onOpenPinLock,
  onSyncNow,
  onOpenProfile,
  onSignOut,
}) => {
  const { script, toggleScript } = useScript();
  const [accountOpen, setAccountOpen] = useState(false);

  const mainItems = BITO_DRAWER_ITEMS.filter(
    (item) =>
      item.group === 'main' &&
      !(accessRole === 'kassir' && (item.id === 'finance' || item.id === 'hr'))
  );
  const bottomItems = BITO_DRAWER_ITEMS.filter((item) => item.group === 'bottom');
  const initials = getInitials(userName);

  const drawerContent = (
    <div className="flex flex-col h-full bg-white select-none">
      {/* Electric Royal Blue Header — Exact match to Screenshot 2 */}
      <div className="bg-[#0A3EFF] text-white px-4 pt-5 pb-4 shrink-0">
        <div className="flex items-start justify-between gap-2">
          {/* Circular User Initials Avatar */}
          <button
            type="button"
            onClick={() => {
              onOpenProfile();
              onClose();
            }}
            title="Profilni ochish"
            className="w-[74px] h-[74px] rounded-full bg-[#0929C4] hover:bg-[#0824AD] flex items-center justify-center text-white text-2xl font-medium tracking-wide shrink-0 cursor-pointer transition-colors"
          >
            {initials}
          </button>

          {/* Right Quick Utility Icons (Shift, Sync, Lock / Search, Barcode) */}
          <div className="flex flex-col items-end gap-3 pt-1">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onOpenProfile();
                  onClose();
                }}
                aria-label="Smena va profil"
                title="Profil / Smena"
                className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer transition-colors"
              >
                <UserCog className="w-[19px] h-[19px]" />
              </button>

              <button
                type="button"
                onClick={onSyncNow}
                aria-label="Sinxronlash"
                title="Sinxronlash"
                className="relative w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-[19px] h-[19px] ${isSyncing ? 'animate-spin' : ''}`} />
                <span className="absolute right-1.5 bottom-1.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0A3EFF]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onOpenPinLock();
                  onClose();
                }}
                aria-label="Ekranni qulflash"
                title="PIN qulf"
                className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer transition-colors"
              >
                <Lock className="w-[18px] h-[18px]" />
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Menyuni yopish"
                className="lg:hidden w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer ml-0.5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 pr-1">
              <button
                type="button"
                onClick={toggleScript}
                data-no-translit="true"
                aria-label="Alifboni almashtirish"
                title={script === 'latn' ? 'Кириллчага ўтиш' : "Lotinchaga o'tish"}
                className="h-8 px-2 rounded-full bg-white/15 hover:bg-white/25 text-[11px] font-bold flex items-center justify-center cursor-pointer transition-colors"
              >
                {script === 'latn' ? 'Ўз' : 'O‘z'}
              </button>

              <button
                type="button"
                onClick={() => {
                  onOpenSearch();
                  onClose();
                }}
                aria-label="Qidirish"
                title="Tezkor qidirish"
                className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer transition-colors"
              >
                <Search className="w-[19px] h-[19px]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onOpenScanner();
                  onClose();
                }}
                aria-label="Shtrix-kod skaner"
                title="Shtrix-kod skaner"
                className="w-9 h-9 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer transition-colors"
              >
                <ScanBarcode className="w-[19px] h-[19px]" />
              </button>
            </div>
          </div>
        </div>

        {/* User Name + Phone + Chevron Switcher */}
        <button
          type="button"
          onClick={() => setAccountOpen((prev) => !prev)}
          className="mt-3 w-full flex items-center justify-between text-left gap-2 cursor-pointer group"
        >
          <div className="min-w-0">
            <p className="text-[16px] font-semibold leading-snug truncate">{userName}</p>
            <p className="text-[13px] text-white/90 font-normal truncate">
              {userContact || businessName}
            </p>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-white shrink-0 transition-transform ${
              accountOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {/* Collapsible Account / Branch / Role Switcher */}
        {accountOpen && (
          <div className="mt-3 pt-3 border-t border-white/20 space-y-2.5 text-xs">
            <div>
              <label className="block text-white/75 mb-1">Filial / Ombor</label>
              <select
                value={selectedBranchId}
                onChange={(e) => onBranchChange(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-white/15 text-white border border-white/20 focus:outline-none cursor-pointer"
              >
                <option value="all" className="text-slate-900">
                  Barcha filiallar
                </option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id} className="text-slate-900">
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-white/75 mb-1">Rol rejimi</label>
              <select
                value={accessRole}
                onChange={(e) => onRoleChange(e.target.value as AccessRole)}
                className="w-full px-2.5 py-2 rounded-lg bg-white/15 text-white border border-white/20 focus:outline-none cursor-pointer"
              >
                {(['admin', 'manager', 'kassir', 'omborchi'] as AccessRole[]).map((r) => (
                  <option key={r} value={r} className="text-slate-900">
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-white/15 hover:bg-rose-500/80 text-white font-medium cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Hisobdan chiqish</span>
            </button>
          </div>
        )}
      </div>

      {/* Menu List — Exact match to Screenshots 2 & 3 */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3">
        <ul className="space-y-0.5">
          {mainItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectSection(item.id);
                    onClose();
                  }}
                  className={`w-full flex items-center gap-4 px-4 py-3 rounded-full text-[15px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#3B62FF] text-white font-semibold'
                      : 'text-slate-900 hover:bg-slate-100 font-normal'
                  }`}
                >
                  <Icon
                    className={`w-[22px] h-[22px] shrink-0 stroke-[1.7] ${
                      active ? 'text-white' : 'text-slate-700'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="my-3 mx-3 border-t border-slate-200" />

        <ul className="space-y-0.5 pb-4">
          {bottomItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectSection(item.id);
                    onClose();
                  }}
                  className={`w-full flex items-center gap-4 px-4 py-3 rounded-full text-[15px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#3B62FF] text-white font-semibold'
                      : 'text-slate-900 hover:bg-slate-100 font-normal'
                  }`}
                >
                  <Icon
                    className={`w-[22px] h-[22px] shrink-0 stroke-[1.7] ${
                      active ? 'text-white' : 'text-slate-700'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );

  return (
    <>
      {/* Desktop & Landscape Tablet Fixed Sidebar */}
      <aside className="hidden lg:flex lg:w-[290px] lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-slate-200 z-30 no-print">
        {drawerContent}
      </aside>

      {/* Mobile & Tablet Slide-over Drawer */}
      {open && (
        <div className="lg:hidden fixed inset-0 z-50 flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/45 transition-opacity"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="relative w-[84%] max-w-[330px] h-full shadow-2xl z-10 flex flex-col">
            {drawerContent}
          </aside>
        </div>
      )}
    </>
  );
};
