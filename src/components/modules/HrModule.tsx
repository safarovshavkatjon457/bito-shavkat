import React, { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { CheckSquare, Plus, Shield, Star, UserPlus, X } from 'lucide-react';
import { db } from '../../firebase';
import { createId, Employee, formatUZS, Sale, TaskItem } from '../../types';
import { useToast } from '../ToastContext';

interface HrModuleProps {
  ownerId: string;
  employees: Employee[];
  tasks: TaskItem[];
  sales: Sale[];
}

const ROLE_LABELS: Record<Employee['role'], string> = {
  admin: 'Direktor / Admin',
  kassir: 'Kassir',
  omborchi: 'Omborchi',
  usta: 'Usta (Arrakash)',
  haydovchi: 'Haydovchi',
};

export const HrModule: React.FC<HrModuleProps> = ({ ownerId, employees, tasks, sales }) => {
  const { showSuccess, showError } = useToast();
  const [subTab, setSubTab] = useState<'employees' | 'tasks' | 'permissions'>('employees');
  const [showAddEmp, setShowAddEmp] = useState(false);
  const [showAddTask, setShowAddTask] = useState(false);
  const [busy, setBusy] = useState(false);

  // Employee form
  const [eName, setEName] = useState('');
  const [ePhone, setEPhone] = useState('');
  const [eRole, setERole] = useState<Employee['role']>('kassir');
  const [eSalary, setESalary] = useState('4000000');
  const [eRating, setERating] = useState('5');

  // Task form
  const [tTitle, setTTitle] = useState('');
  const [tEmpId, setTEmpId] = useState(employees[0]?.id || '');
  const [tPriority, setTPriority] = useState<TaskItem['priority']>('medium');
  const [tDue, setTDue] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));

  useEffect(() => {
    if (!tEmpId && employees[0]?.id) {
      setTEmpId(employees[0].id);
    }
  }, [employees, tEmpId]);

  const activeSales = useMemo(() => sales.filter((s) => s.status !== 'returned'), [sales]);

  const getEmployeeSalesTotal = (emp: Employee) => {
    const firstWord = emp.name.split(' ')[0].toLowerCase();
    return activeSales
      .filter((s) => s.cashierName.toLowerCase().includes(firstWord))
      .reduce((acc, s) => acc + s.totalAmount, 0);
  };

  const handleAddEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eName.trim()) return;
    setBusy(true);
    const id = createId('emp');
    try {
      await setDoc(doc(db, 'employees', id), {
        ownerId,
        name: eName.trim(),
        phone: ePhone.trim(),
        role: eRole,
        salary: Math.max(0, Number(eSalary) || 0),
        rating: Math.min(5, Math.max(1, Number(eRating) || 5)),
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showSuccess(`Xodim "${eName.trim()}" qo‘shildi.`);
      setShowAddEmp(false);
      setEName('');
      setEPhone('');
    } catch (err) {
      showError(err, 'Xodim qo‘shishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleRatingUpdate = async (emp: Employee, nextRating: number) => {
    try {
      await updateDoc(doc(db, 'employees', emp.id), {
        rating: nextRating,
        updatedAt: serverTimestamp(),
      });
      showSuccess(`${emp.name} bahosi yangilandi.`);
    } catch (err) {
      showError(err, 'Bahoni saqlashda xatolik');
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((em) => em.id === (tEmpId || employees[0]?.id));
    if (!tTitle.trim()) return;
    if (!emp) {
      showError(new Error('Avval xodim qo‘shing.'));
      return;
    }
    setBusy(true);
    const id = createId('tsk');
    try {
      await setDoc(doc(db, 'tasks', id), {
        ownerId,
        title: tTitle.trim(),
        employeeId: emp.id,
        employeeName: emp.name,
        priority: tPriority,
        dueDate: tDue,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showSuccess(`Vazifa "${emp.name}" ga biriktirildi.`);
      setShowAddTask(false);
      setTTitle('');
    } catch (err) {
      showError(err, 'Vazifa qo‘shishda xatolik');
    } finally {
      setBusy(false);
    }
  };

  const handleTaskStatus = async (task: TaskItem, status: TaskItem['status']) => {
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      showSuccess('Vazifa holati yangilandi.');
    } catch (err) {
      showError(err, 'Vazifa holatini yangilashda xatolik');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-slate-900">
            HR — Xodimlar, Rollar va KPI
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Kirish huquqlari (Admin/Menejer/Kassir/Omborchi) · Savdo bo‘yicha KPI bonus · Vazifalar
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAddTask(true)}
            className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg cursor-pointer"
          >
            <CheckSquare className="w-4 h-4 text-blue-600" />
            <span>Vazifa berish</span>
          </button>
          <button
            onClick={() => setShowAddEmp(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Yangi xodim</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 w-fit overflow-x-auto">
        <button
          onClick={() => setSubTab('employees')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
            subTab === 'employees' ? 'bg-blue-600 text-white' : 'text-slate-600'
          }`}
        >
          Xodimlar va KPI ({employees.length})
        </button>
        <button
          onClick={() => setSubTab('tasks')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
            subTab === 'tasks' ? 'bg-blue-600 text-white' : 'text-slate-600'
          }`}
        >
          Vazifalar ({tasks.length})
        </button>
        <button
          onClick={() => setSubTab('permissions')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
            subTab === 'permissions' ? 'bg-blue-600 text-white' : 'text-slate-600'
          }`}
        >
          Kirish huquqlari (Rollar)
        </button>
      </div>

      {subTab === 'employees' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 font-medium">Xodim</th>
                <th className="py-2.5 font-medium">Lavozim (Rol)</th>
                <th className="py-2.5 font-medium text-right">Oylik maosh</th>
                <th className="py-2.5 font-medium text-right">Sotuv hajmi</th>
                <th className="py-2.5 font-medium text-right">KPI Bonus (1%)</th>
                <th className="py-2.5 font-medium text-right">Baho</th>
                <th className="py-2.5 font-medium text-right">Holat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employees.map((emp) => {
                const sold = getEmployeeSalesTotal(emp);
                const kpiBonus = Math.round(sold * 0.01);
                return (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-2">
                      <div className="font-semibold text-slate-900">{emp.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{emp.phone}</div>
                    </td>
                    <td className="py-3 text-slate-700">{ROLE_LABELS[emp.role]}</td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-900">
                      {emp.salary > 0 ? formatUZS(emp.salary) : 'Taʼsischi'}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-800">
                      {formatUZS(sold)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                      +{formatUZS(kpiBonus)}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            onClick={() => handleRatingUpdate(emp, star)}
                            className="p-0.5 cursor-pointer"
                            title={`Baho: ${star}`}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                star <= Math.round(emp.rating)
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-300'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 text-right">
                      <span
                        className={
                          emp.status === 'active'
                            ? 'text-blue-700 font-medium'
                            : 'text-slate-400'
                        }
                      >
                        {emp.status === 'active' ? 'Faol' : 'Nofaol'}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {employees.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Xodimlar ro‘yxati bo‘sh. Yuqoridagi &ldquo;Yangi xodim&rdquo; tugmasi orqali
                    qo‘shing.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'tasks' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          {tasks.map((t) => (
            <div
              key={t.id}
              className="py-3 border-b border-slate-100 last:border-b-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <p
                  className={`text-sm font-medium ${
                    t.status === 'done' ? 'line-through text-slate-400' : 'text-slate-900'
                  }`}
                >
                  {t.title}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Masʼul: {t.employeeName} · Muddat: <span className="font-mono">{t.dueDate}</span>{' '}
                  ·{' '}
                  <span
                    className={
                      t.priority === 'high' ? 'text-rose-600 font-medium' : 'text-slate-600'
                    }
                  >
                    {t.priority === 'high' ? 'Muhim' : t.priority === 'medium' ? 'O‘rta' : 'Oddiy'}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {(['pending', 'in_progress', 'done'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => handleTaskStatus(t, st)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                      t.status === st
                        ? st === 'done'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {st === 'pending' ? 'Kutilmoqda' : st === 'in_progress' ? 'Jarayonda' : 'Bajarildi'}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {tasks.length === 0 && (
            <p className="py-8 text-center text-xs text-slate-500">Hozircha vazifalar yo‘q.</p>
          )}
        </div>
      )}

      {subTab === 'permissions' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-blue-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Xodimlar kirish huquqlari va cheklovlar matritsasi
              </h2>
              <p className="text-xs text-slate-500">
                Yuqori paneldagi &ldquo;Rol rejimi&rdquo; orqali tizimni Kassir yoki Omborchi
                rejimiga o‘tkazib tekshirishingiz mumkin.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 font-medium">Bo‘lim / Huquq</th>
                  <th className="py-2.5 font-medium text-center">Admin (PIN)</th>
                  <th className="py-2.5 font-medium text-center">Menejer</th>
                  <th className="py-2.5 font-medium text-center">Kassir</th>
                  <th className="py-2.5 font-medium text-center">Omborchi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[
                  ['Kassa POS va Savdo', 'To‘liq', 'To‘liq', 'To‘liq', 'Faqat ko‘rish'],
                  ['Mahsulot tannarxi va Sof foyda', 'Ko‘radi', 'Ko‘radi', 'Yopiq', 'Yopiq'],
                  ['Moliya va Kassalar', 'To‘liq', 'To‘liq', 'Yopiq', 'Yopiq'],
                  ['Ombor va Inventarizatsiya', 'To‘liq', 'To‘liq', 'Qoldiq ko‘rish', 'To‘liq'],
                  ['Hisobotlarni nol (0) qilish', 'Ruxsatli', 'Yopiq', 'Yopiq', 'Yopiq'],
                ].map(([perm, a, m, k, o]) => (
                  <tr key={perm}>
                    <td className="py-3 font-medium text-slate-900">{perm}</td>
                    <td className="py-3 text-center text-blue-700 font-semibold">{a}</td>
                    <td className="py-3 text-center text-slate-700">{m}</td>
                    <td
                      className={`py-3 text-center font-medium ${
                        k === 'Yopiq' ? 'text-rose-600' : 'text-slate-700'
                      }`}
                    >
                      {k}
                    </td>
                    <td
                      className={`py-3 text-center font-medium ${
                        o === 'Yopiq' ? 'text-rose-600' : 'text-slate-700'
                      }`}
                    >
                      {o}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Employee Modal */}
      {showAddEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleAddEmployee}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Yangi xodim qo‘shish</h3>
              <button
                type="button"
                onClick={() => setShowAddEmp(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={eName}
              onChange={(e) => setEName(e.target.value)}
              placeholder="F.I.O."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
            <input
              type="text"
              value={ePhone}
              onChange={(e) => setEPhone(e.target.value)}
              placeholder="Telefon (+998 ...)"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={eRole}
                onChange={(e) => setERole(e.target.value as Employee['role'])}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                <option value="kassir">Kassir</option>
                <option value="omborchi">Omborchi</option>
                <option value="usta">Usta (Arrakash)</option>
                <option value="haydovchi">Haydovchi</option>
                <option value="admin">Admin</option>
              </select>
              <input
                type="number"
                value={eSalary}
                onChange={(e) => setESalary(e.target.value)}
                placeholder="Maosh (so'm)"
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
            <input
              type="number"
              min="1"
              max="5"
              step="0.5"
              value={eRating}
              onChange={(e) => setERating(e.target.value)}
              placeholder="Baho (1-5)"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {busy ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </form>
        </div>
      )}

      {/* Add Task Modal */}
      {showAddTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleAddTask}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Yangi vazifa belgilash</h3>
              <button
                type="button"
                onClick={() => setShowAddTask(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={tTitle}
              onChange={(e) => setTTitle(e.target.value)}
              placeholder="Vazifa tavsifi..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
            <select
              value={tEmpId || employees[0]?.id || ''}
              onChange={(e) => setTEmpId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
            >
              {employees.length === 0 && <option value="">Avval xodim qo‘shing</option>}
              {employees.map((em) => (
                <option key={em.id} value={em.id}>
                  {em.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={tPriority}
                onChange={(e) => setTPriority(e.target.value as TaskItem['priority'])}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                <option value="low">Oddiy</option>
                <option value="medium">O‘rta</option>
                <option value="high">Muhim</option>
              </select>
              <input
                type="date"
                value={tDue}
                onChange={(e) => setTDue(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={busy || employees.length === 0}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Plus className="w-4 h-4" /> Vazifa qo‘shish
              </span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
