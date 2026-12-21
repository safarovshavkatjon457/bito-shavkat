import React from 'react';
import {
  Building2,
  ChevronRight,
  Factory,
  FileSpreadsheet,
  LogOut,
  Settings,
  ShieldCheck,
  Truck,
  UserCheck,
  Users,
} from 'lucide-react';
import { AccessRole, ModuleId, Warehouse } from '../../types';

interface MenuHubModuleProps {
  userName: string;
  userContact: string;
  businessName: string;
  accessRole: AccessRole;
  selectedBranchId: string;
  warehouses: Warehouse[];
  counts: {
    customers: number;
    suppliers: number;
    productions: number;
    employees: number;
  };
  onBranchChange: (id: string) => void;
  onRoleChange: (role: AccessRole) => void;
  onNavigate: (mod: ModuleId) => void;
  onSignOut: () => void;
}

export const MenuHubModule: React.FC<MenuHubModuleProps> = ({
  userName,
  userContact,
  businessName,
  accessRole,
  selectedBranchId,
  warehouses,
  counts,
  onBranchChange,
  onRoleChange,
  onNavigate,
  onSignOut,
}) => {
  const isCashier = accessRole === 'kassir';

  const items: Array<{
    id: ModuleId;
    title: string;
    subtitle: string;
    icon: React.FC<{ className?: string }>;
    hidden?: boolean;
  }> = [
    {
      id: 'crm',
      title: 'Mijozlar (CRM)',
      subtitle: `${counts.customers} ta mijoz · Qarz va bonus`,
      icon: Users,
    },
    {
      id: 'logistics',
      title: 'Ta’minot va Logistika',
      subtitle: `${counts.suppliers} ta yetkazib beruvchi`,
      icon: Truck,
    },
    {
      id: 'production',
      title: 'Ishlab chiqarish',
      subtitle: `${counts.productions} ta partiya · Sex`,
      icon: Factory,
    },
    {
      id: 'hr',
      title: 'Xodimlar (HR)',
      subtitle: `${counts.employees} ta xodim · Vazifalar`,
      icon: UserCheck,
      hidden: isCashier,
    },
    {
      id: 'reports',
      title: 'Hisobotlar',
      subtitle: 'Foyda va zarar (P&L) · Eksport',
      icon: FileSpreadsheet,
    },
    {
      id: 'settings',
      title: 'Sozlamalar',
      subtitle: 'Filiallar, PIN, uskuna va API',
      icon: Settings,
    },
  ];

  return (
    <div className="space-y-4">
      {/* User & Business Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-blue-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
              {userName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">{userName}</p>
              <p className="text-xs text-slate-500 truncate">{userContact || businessName}</p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('settings')}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
            aria-label="Sozlamalar"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
            <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
            <select
              value={selectedBranchId}
              onChange={(e) => onBranchChange(e.target.value)}
              className="w-full bg-transparent text-xs font-medium text-slate-800 focus:outline-none cursor-pointer"
            >
              <option value="all">Barcha filiallar</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
            <select
              value={accessRole}
              onChange={(e) => onRoleChange(e.target.value as AccessRole)}
              className="w-full bg-transparent text-xs font-medium text-slate-800 focus:outline-none cursor-pointer"
            >
              <option value="admin">Admin rejimi</option>
              <option value="manager">Menejer rejimi</option>
              <option value="kassir">Kassir rejimi</option>
              <option value="omborchi">Omborchi rejimi</option>
            </select>
          </div>
        </div>
      </div>

      {/* Bito Module Grid / List */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {items
          .filter((i) => !i.hidden)
          .map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className="bg-white border border-slate-200 hover:border-blue-300 rounded-2xl p-4 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer min-h-[68px]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{item.title}</p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">{item.subtitle}</p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            );
          })}
      </div>

      {/* Sign out */}
      <button
        onClick={onSignOut}
        className="w-full min-h-[48px] bg-white border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-rose-600 rounded-2xl px-4 py-3 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
      >
        <LogOut className="w-4 h-4" />
        <span>Tizimdan chiqish</span>
      </button>
    </div>
  );
};
