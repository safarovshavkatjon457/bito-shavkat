import React from 'react';
import {
  ArrowLeftRight,
  BadgeDollarSign,
  BarChart3,
  Boxes,
  Building2,
  CircleHelp,
  ClipboardList,
  CreditCard,
  Database,
  DollarSign,
  Factory,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Globe,
  HandCoins,
  Home,
  LayoutGrid,
  LayoutPanelTop,
  Layers,
  Lock,
  Package,
  Percent,
  Plug,
  Receipt,
  RefreshCw,
  Ruler,
  ScanBarcode,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Star,
  Tag,
  TrendingUp,
  Truck,
  User,
  UserCheck,
  UserRound,
  Users,
  Wallet,
  Warehouse,
} from 'lucide-react';
import { BitoSectionId } from '../types';

export interface BitoDrawerItemDef {
  id: BitoSectionId;
  label: string;
  icon: React.FC<{ className?: string }>;
  group: 'main' | 'bottom';
}

export interface BitoSubmenuItemDef {
  id: string;
  sectionId: BitoSectionId;
  label: string;
  icon: React.FC<{ className?: string }>;
  hasAdd?: boolean;
  group?: string;
  keywords?: string;
}

export const BITO_DRAWER_ITEMS: BitoDrawerItemDef[] = [
  { id: 'analitika', label: 'Analitika', icon: TrendingUp, group: 'main' },
  { id: 'pos', label: 'POS', icon: LayoutGrid, group: 'main' },
  { id: 'sotuvlar', label: 'Sotuvlar', icon: ShoppingBag, group: 'main' },
  { id: 'distributsiya', label: 'Distributsiya', icon: Users, group: 'main' },
  { id: 'crm', label: 'Mijozlar', icon: UserRound, group: 'main' },
  { id: 'logistics', label: "Ta'minot", icon: Truck, group: 'main' },
  { id: 'warehouse', label: 'Ombor', icon: Warehouse, group: 'main' },
  { id: 'finance', label: 'Moliya', icon: HandCoins, group: 'main' },
  { id: 'hr', label: 'HR', icon: UserCheck, group: 'main' },
  { id: 'malumotlar', label: "Ma'lumotlar", icon: Database, group: 'main' },
  { id: 'settings', label: 'Sozlamalar', icon: Settings, group: 'main' },
  { id: 'asosiy_ekran', label: 'Asosiy ekran', icon: Home, group: 'main' },
  { id: 'admin_panel', label: 'Admin panel', icon: BarChart3, group: 'bottom' },
  { id: 'ilovalar', label: 'Ilovalar', icon: LayoutPanelTop, group: 'bottom' },
  { id: 'yordam', label: 'Yordam', icon: CircleHelp, group: 'bottom' },
];

export const BITO_SUBMENU_ITEMS: Record<BitoSectionId, BitoSubmenuItemDef[]> = {
  // Exact match to Screenshot 1: Analitika
  analitika: [
    { id: 'an_dashbord', sectionId: 'analitika', label: 'Dashbord', icon: LayoutPanelTop, keywords: 'dashboard asosiy savdo kassa foyda' },
    { id: 'an_savdo_xulosasi', sectionId: 'analitika', label: 'Savdo xulosasi', icon: TrendingUp, keywords: 'savdo hisobot chek tushum' },
    { id: 'an_kirim_chiqim', sectionId: 'analitika', label: 'Kirimlar - Chiqimlar', icon: ArrowLeftRight, keywords: 'kirim chiqim pul xarajat' },
    { id: 'an_debit_kredit', sectionId: 'analitika', label: 'Debit - Kredit', icon: BadgeDollarSign, keywords: 'qarz nasiya debit kredit' },
    { id: 'an_mahsulotlar', sectionId: 'analitika', label: 'Mahsulotlar', icon: Package, keywords: 'tovar mahsulot top sotilgan' },
    { id: 'an_kategoriya_tannarx', sectionId: 'analitika', label: "Kategoriya bo'yicha tannarx", icon: Layers, keywords: 'kategoriya tannarx ombor qiymati' },
    { id: 'an_boshqalar', sectionId: 'analitika', label: 'Boshqalar', icon: FileText, keywords: 'pnl foyda zarar hisobot eksport' },
  ],
  pos: [],
  sotuvlar: [
    { id: 'st_list', sectionId: 'sotuvlar', label: 'Sotuvlar', icon: ShoppingBag, hasAdd: true, keywords: 'sotish savdo kassa chek' },
    { id: 'st_qaytarish', sectionId: 'sotuvlar', label: 'Qaytarilgan savdolar', icon: RefreshCw, keywords: 'vozvrat qaytish' },
    { id: 'st_chek', sectionId: 'sotuvlar', label: 'Cheklar tarixi', icon: Receipt, keywords: 'kvitansiya chek print' },
    { id: 'st_nasiya', sectionId: 'sotuvlar', label: "Nasiya va to'lovlar", icon: CreditCard, hasAdd: true, keywords: 'qarz muddatli tolov' },
    { id: 'st_promo', sectionId: 'sotuvlar', label: 'Promo-kodlar', icon: Tag, hasAdd: true, keywords: 'chegirma aksiya' },
  ],
  distributsiya: [
    { id: 'ds_online', sectionId: 'distributsiya', label: 'Online buyurtmalar', icon: Globe, hasAdd: true, keywords: 'telegram sayt uzum' },
    { id: 'ds_yetkazish', sectionId: 'distributsiya', label: 'Yetkazib berish', icon: Truck, hasAdd: true, keywords: 'kuryer dostavka' },
    { id: 'ds_otkazma', sectionId: 'distributsiya', label: "Ombordan o'tkazma", icon: ArrowLeftRight, keywords: 'transfer filial' },
  ],
  crm: [
    { id: 'cr_mijozlar', sectionId: 'crm', label: 'Mijozlar', icon: User, hasAdd: true, keywords: 'xaridor klient' },
    { id: 'cr_qarzdorlar', sectionId: 'crm', label: 'Qarzdorlar', icon: BadgeDollarSign, keywords: 'debit qarz nasiya' },
    { id: 'cr_muddatli', sectionId: 'crm', label: "Muddatli to'lov", icon: ClipboardList, hasAdd: true, keywords: 'rassrochka' },
    { id: 'cr_sodiqlik', sectionId: 'crm', label: 'Bonus va promo-kodlar', icon: Star, hasAdd: true, keywords: 'keshbek loyalty' },
  ],
  logistics: [
    { id: 'lg_xarid', sectionId: 'logistics', label: 'Xarid buyurtmalari', icon: ClipboardList, hasAdd: true, keywords: 'prihod zakaz' },
    { id: 'lg_taminotchi', sectionId: 'logistics', label: "Ta'minotchilar", icon: Truck, hasAdd: true, keywords: 'postavshik firma' },
    { id: 'lg_ishlab_chiqarish', sectionId: 'logistics', label: 'Ishlab chiqarish (Sex)', icon: Factory, hasAdd: true, keywords: 'partiya arrakashlik' },
    { id: 'lg_otkazma', sectionId: 'logistics', label: "Yuk tashish va o'tkazma", icon: ArrowLeftRight, keywords: 'logistika' },
  ],
  // Exact match to new Screenshot 3: Ombor (3 grouped cards!)
  warehouse: [
    { id: 'wh_kirim_chiqim', sectionId: 'warehouse', group: 'Harakatlar', label: 'Kirimlar', icon: Warehouse, hasAdd: true, keywords: 'kirim prixod ostatka' },
    { id: 'wh_inventar', sectionId: 'warehouse', group: 'Harakatlar', label: 'Inventarizatsiya', icon: Boxes, hasAdd: true, keywords: 'reviziya sanash' },
    { id: 'wh_chiqarish', sectionId: 'warehouse', group: 'Harakatlar', label: 'Hisobdan chiqarish', icon: ClipboardList, hasAdd: true, keywords: 'spisanie chiqim brak' },
    { id: 'wh_ichki_sorov', sectionId: 'warehouse', group: "Ko'chirishlar", label: "Ichki ko'chirish so'rovlari", icon: ArrowLeftRight, hasAdd: true, keywords: 'sorov transfer' },
    { id: 'wh_otkazma', sectionId: 'warehouse', group: "Ko'chirishlar", label: "Ichki ko'chirish", icon: ArrowLeftRight, hasAdd: true, keywords: 'transfer filial' },
    { id: 'wh_tashkilot_sorov', sectionId: 'warehouse', group: "Ko'chirishlar", label: "Tashkilotlararo ko'chirish so'rovlari", icon: RefreshCw, hasAdd: true, keywords: 'tashkilot sorov' },
    { id: 'wh_tashkilot_kochirish', sectionId: 'warehouse', group: "Ko'chirishlar", label: "Tashkilotlararo ko'chirish", icon: ArrowLeftRight, hasAdd: true, keywords: 'tashkilot kochirish' },
    { id: 'wh_qoldiq', sectionId: 'warehouse', group: "Ma'lumotlar", label: 'Mahsulotlar', icon: Package, hasAdd: true, keywords: 'tovar qoldiq katalog' },
    { id: 'wh_xomashyo', sectionId: 'warehouse', group: "Ma'lumotlar", label: 'Xomashyo', icon: Layers, hasAdd: true, keywords: 'xomashyo material' },
    { id: 'wh_yarim_tayyor', sectionId: 'warehouse', group: "Ma'lumotlar", label: 'Yarim tayyor mahsulotlar', icon: Layers, hasAdd: true, keywords: 'yarim tayyor sex' },
  ],
  // Exact match to Screenshot 4: Moliya
  finance: [
    { id: 'fin_kassa', sectionId: 'finance', label: 'Kassa', icon: Wallet, keywords: 'pul balans naqd karta' },
    { id: 'fin_hisob_faktura', sectionId: 'finance', label: 'Hisob-faktura', icon: FileText, hasAdd: true, keywords: 'faktura schyot invoys' },
    { id: 'fin_soliqlar', sectionId: 'finance', label: 'Soliqlar', icon: Percent, hasAdd: true, keywords: 'qqs nds soliq ofd' },
    { id: 'fin_valyutalar', sectionId: 'finance', label: 'Valyutalar', icon: DollarSign, keywords: 'dollar usd sum kurs' },
    { id: 'fin_tranzaksiya_turlari', sectionId: 'finance', label: 'Tranzaksiya turlari', icon: CreditCard, hasAdd: true, keywords: 'kategoriya moddalar' },
    { id: 'fin_qoshimcha_xarajatlar', sectionId: 'finance', label: "Qo'shimcha xarajatlar", icon: FileSpreadsheet, hasAdd: true, keywords: 'ijara transport rasxod' },
    { id: 'fin_shartnomalar', sectionId: 'finance', label: 'Shartnomalar', icon: FileCheck2, hasAdd: true, keywords: 'dogovor kontrakt' },
    { id: 'fin_3shaxs_balansi', sectionId: 'finance', label: '3-shaxs balansi', icon: UserRound, keywords: 'kontragent qarz mijoz taminotchi' },
  ],
  hr: [
    { id: 'hr_xodimlar', sectionId: 'hr', label: 'Xodimlar', icon: User, hasAdd: true, keywords: 'ishchi kassir oylik' },
    { id: 'hr_vazifalar', sectionId: 'hr', label: 'Vazifalar', icon: ClipboardList, hasAdd: true, keywords: 'topshiriq task' },
    { id: 'hr_ruxsatlar', sectionId: 'hr', label: 'Ruxsatlar va rollar', icon: ShieldCheck, keywords: 'admin huquq' },
  ],
  malumotlar: [
    { id: 'md_mahsulotlar', sectionId: 'malumotlar', label: 'Mahsulotlar bazasi', icon: Package, hasAdd: true, keywords: 'katalog tovar' },
    { id: 'md_filiallar', sectionId: 'malumotlar', label: 'Omborlar va filiallar', icon: Building2, hasAdd: true, keywords: 'baza dukon' },
    { id: 'md_kassalar', sectionId: 'malumotlar', label: 'Kassalar', icon: Wallet, hasAdd: true, keywords: 'hisob raqam' },
    { id: 'md_birliklar', sectionId: 'malumotlar', label: "O'lchov birliklari", icon: Ruler, keywords: 'm3 dona metr m2' },
    { id: 'md_zaxira', sectionId: 'malumotlar', label: 'Zaxira nusxa (Eksport)', icon: Database, keywords: 'backup json csv' },
  ],
  settings: [
    { id: 'set_profile', sectionId: 'settings', label: 'Korxona va Profil', icon: Building2, keywords: 'nom telefon kurs chek' },
    { id: 'set_branches', sectionId: 'settings', label: 'Filiallar va Omborlar', icon: Warehouse, hasAdd: true, keywords: 'baza filial' },
    { id: 'set_security', sectionId: 'settings', label: 'Rollar va PIN', icon: Lock, keywords: 'xavfsizlik parol' },
    { id: 'set_integrations', sectionId: 'settings', label: "To'lov va uskunalar", icon: Plug, keywords: 'click payme uzum printer' },
    { id: 'set_api', sectionId: 'settings', label: 'API va Webhook', icon: Globe, hasAdd: true, keywords: 'integratsiya' },
    { id: 'set_data', sectionId: 'settings', label: 'Zaxira va tozalash', icon: Database, keywords: '0 reset backup' },
  ],
  asosiy_ekran: [],
  admin_panel: [
    { id: 'adm_roles', sectionId: 'admin_panel', label: 'Kirish huquqlari', icon: ShieldCheck, keywords: 'rol ruxsat' },
    { id: 'adm_pin', sectionId: 'admin_panel', label: 'Xavfsizlik va PIN', icon: Lock, keywords: 'kod blok' },
    { id: 'adm_status', sectionId: 'admin_panel', label: 'Tizim holati', icon: BarChart3, keywords: 'baza statistikasi' },
  ],
  ilovalar: [
    { id: 'app_pwa', sectionId: 'ilovalar', label: "Ilovani o'rnatish", icon: Smartphone, keywords: 'telefon kompyuter pwa' },
    { id: 'app_scanner', sectionId: 'ilovalar', label: 'Shtrix-kod skaner', icon: ScanBarcode, keywords: 'kamera qr barcode' },
    { id: 'app_integrations', sectionId: 'ilovalar', label: "To'lov tizimlari", icon: Plug, keywords: 'click payme uzum ofd' },
  ],
  yordam: [
    { id: 'hlp_guide', sectionId: 'yordam', label: "Qo'llanma", icon: FileText, keywords: 'yordam qanday ishlaydi' },
    { id: 'hlp_faq', sectionId: 'yordam', label: "Savol-javoblar", icon: CircleHelp, keywords: 'faq muammo' },
    { id: 'hlp_contact', sectionId: 'yordam', label: "Qo'llab-quvvatlash", icon: UserCheck, keywords: 'aloqa telegram telefon' },
  ],
};

export const ALL_BITO_SUBMENU_ITEMS: BitoSubmenuItemDef[] = Object.values(BITO_SUBMENU_ITEMS).flat();

export function getBitoSectionTitle(id: BitoSectionId): string {
  return BITO_DRAWER_ITEMS.find((i) => i.id === id)?.label || 'Analitika';
}

export function getBitoSubmenuItem(itemId: string): BitoSubmenuItemDef | undefined {
  return ALL_BITO_SUBMENU_ITEMS.find((i) => i.id === itemId);
}
