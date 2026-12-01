"use client";

import { useState, useMemo } from "react";
import { TopHeader } from "@/components/layout/top-header";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Phone, Users, BookOpen, Wallet, LayoutGrid, List, Plus, Pencil, Trash2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { TOUR_TARGETS } from "@/lib/onboarding/steps";
import { useTeachers } from "@/lib/hooks/useTeachers";
import { useBranch } from "@/lib/contexts/branch-context";
import { useMe, hasPerm } from "@/lib/hooks/useMe";
import { mutate } from "swr";
import { Modal, ConfirmDeleteModal } from "@/components/ui/modal";
import { PhoneInput } from "@/components/ui/phone-input";
import { FormField } from "@/components/ui/form-field";
import { Segmented, GenderPicker } from "@/components/ui/segmented";
import { SALARY_TYPES, SALARY_CFG, salaryDisplay, type SalaryType } from "@/lib/salary";
import { todayStr } from "@/lib/form-constants";
import { formatCurrency } from "@/lib/money";
import { TabGlide, segCls } from "@/components/ui/tab-glide";
import { TiersEditor, tierRows, tiersFromRows, type TierRow } from "@/components/salary/tiers-editor";

function fmt(v: number) {
  return formatCurrency(v);
}
function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse bg-neutral-200 dark:bg-neutral-700 rounded-xl", className)} />;
}

type ViewMode = "grid" | "list";
const EMPTY = {
  name: "", phone: "", password: "",
  birthDate: "", joinedAt: todayStr(),
  gender: "MALE" as "MALE" | "FEMALE",
  subjects: [] as string[], salary: "",
  salaryType: "FIXED" as SalaryType,
  acceptsPayments: false,
  // Qaysi filiallarda dars beradi, birinchisi ASOSIY (oylik shu filialda
  // hisoblanadi). O'qituvchining LOGIN qamrovi ham shundan.
  branchIds: [] as string[],
  // O'quvchilar soniga bog'langan bonus oraliqlari — asosiy oylikka qo'shiladi.
  bonusTiers: [] as TierRow[],
};

export default function TeachersPage() {
  const router = useRouter();
  const { activeBranchId, kopFilial, branches } = useBranch();
  // Boshqa sahifalarda tugma huquqqa bog'langan (courses/page.tsx naqshi),
  // bu yerda esa tushib qolgan edi: `teachers.view` bor, `teachers.create`
  // yo'q xodim tugmani ko'rib, bosgach 403 olardi.
  const { me } = useMe();
  const canCreate = hasPerm(me?.permissions, "teachers.create");
  const [search,      setSearch]      = useState("");
  const [viewMode,    setViewMode]    = useState<ViewMode>("list"); // standart — ro'yxat: bir ekranga 3 barobar ko'p o'qituvchi sig'adi
  const [showModal,   setShowModal]   = useState(false);
  const [editTarget,  setEditTarget]  = useState<any>(null);
  const [deleteTarget,setDeleteTarget]= useState<any>(null);
  const [form,        setForm]        = useState(EMPTY);
  const [subInput,    setSubInput]    = useState("");
  const [saving,      setSaving]      = useState(false);
  const [error,       setError]       = useState("");
  const [phoneErr,    setPhoneErr]    = useState("");

  const { data: raw, isLoading } = useTeachers();
  const teachers: any[] = Array.isArray(raw) ? raw : [];

  const filtered = useMemo(() =>
    teachers.filter(t =>
      t.user?.name?.toLowerCase().includes(search.toLowerCase()) ||
      t.phone?.includes(search) ||
      t.subjects?.some((s: string) => s.toLowerCase().includes(search.toLowerCase()))
    ), [teachers, search]);

  const stats = useMemo(() => ({
    jami:     teachers.length,
    faol:     teachers.filter(t => t.status === "ACTIVE").length,
    guruhlar: teachers.reduce((s, t) => s + (t._count?.groups ?? 0), 0),
  }), [teachers]);

  function openCreate() {
    setEditTarget(null); setForm(EMPTY); setSubInput(""); setError(""); setPhoneErr(""); setShowModal(true);
  }

  function openEdit(t: any) {
    setEditTarget(t);
    setForm({
      name: t.user?.name ?? "", phone: t.phone ?? "",
      password: "",
      birthDate: t.birthDate ? String(t.birthDate).slice(0, 10) : "",
      joinedAt: t.joinedAt ? String(t.joinedAt).slice(0, 10) : todayStr(),
      gender: t.gender ?? "MALE",
      subjects: t.subjects ?? [], salary: String(t.salary ?? ""),
      salaryType: t.salaryType ?? "FIXED",
      acceptsPayments: t.acceptsPayments ?? false,
      branchIds: t.branchIds ?? (t.branchId ? [t.branchId] : []),
      bonusTiers: tierRows(t.bonusTiers),
    });
    setSubInput(""); setError(""); setPhoneErr(""); setShowModal(true);
  }

  function addSubject() {
    const s = subInput.trim();
    if (s && !form.subjects.includes(s)) setForm(p => ({...p, subjects: [...p.subjects, s]}));
    setSubInput("");
  }

  async function submit() {
    if (!editTarget) {
      const phoneDigits = form.phone.replace(/\D/g, "");
      if (!form.name.trim()) { setError("Ism majburiy"); return; }
      if (phoneDigits.length !== 12) { setPhoneErr("To'liq 9 ta raqam kiriting"); return; }
      if (!form.password.trim()) { setError("Parol majburiy"); return; }
    }
    if (!form.salary || parseFloat(form.salary) < 0) { setError("Maosh summasini kiriting"); return; }
    const bonus = tiersFromRows(form.bonusTiers);
    if (bonus.error) { setError(bonus.error); return; }
    setSaving(true); setError(""); setPhoneErr("");
    try {
      const body: Record<string, unknown> = {
        subjects: form.subjects.length ? form.subjects : ["Umumiy"],
        salary: parseFloat(form.salary) || 0,
        salaryType: form.salaryType,
        gender: form.gender,
        acceptsPayments: form.acceptsPayments,
        bonusTiers: bonus.tiers,
      };
      if (form.name.trim())  body.name  = form.name;
      if (form.phone.trim()) body.phone = form.phone;
      if (form.birthDate)    body.birthDate = form.birthDate;
      if (form.joinedAt)     body.joinedAt = form.joinedAt;
      if (!editTarget) {
        body.password = form.password;
        if (form.branchIds.length) body.branchIds = form.branchIds;
        else if (activeBranchId) body.branchIds = [activeBranchId];
      } else {
        if (form.password.trim()) body.password = form.password;
        // Tahrirda ham yuboriladi — o'qituvchini boshqa filialga
        // ko'chirish yoki yana bir filialga biriktirish mumkin.
        if (kopFilial) body.branchIds = form.branchIds;
      }

      const url    = editTarget ? `/api/teachers/${editTarget.id}` : "/api/teachers";
      const method = editTarget ? "PATCH" : "POST";
      const res    = await fetch(url, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Xatolik"); return; }
      // Oddiy "/api/teachers" kaliti YETARLI EMAS — `useTeachers()` faol
      // filial bo'lsa `?branchId=...` bilan so'raydi, va aynan o'sha
      // kalit keshda turadi (courses/page.tsx da xuddi shu xato topilgan
      // va tuzatilgan, 2026-09-03).
      mutate((key: string) => typeof key === "string" && key.startsWith("/api/teachers"),
             undefined, { revalidate: true });
      setShowModal(false);
    } catch { setError("Serverga ulanib bo'lmadi"); }
    finally { setSaving(false); }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/teachers/${deleteTarget.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "O'chirib bo'lmadi"); setSaving(false); return; }
      // Oddiy "/api/teachers" kaliti YETARLI EMAS — `useTeachers()` faol
      // filial bo'lsa `?branchId=...` bilan so'raydi, va aynan o'sha
      // kalit keshda turadi (courses/page.tsx da xuddi shu xato topilgan
      // va tuzatilgan, 2026-09-03).
      mutate((key: string) => typeof key === "string" && key.startsWith("/api/teachers"),
             undefined, { revalidate: true });
      setDeleteTarget(null);
    } catch { setError("Xatolik"); }
    finally { setSaving(false); }
  }

  return (
    <div>
      <TopHeader
        title="O'qituvchilar"
        subtitle={isLoading ? "Yuklanmoqda..." : `Jami ${stats.jami} ta o'qituvchi`}
        action={canCreate ? { label: "O'qituvchi qo'shish", onClick: openCreate } : undefined}
      />

      <Modal
        open={showModal}
        onClose={() => setShowModal(false)}
        title={editTarget ? "O'qituvchini tahrirlash" : "Yangi o'qituvchi"}
        subtitle={editTarget ? undefined : "O'qituvchi ma'lumotlarini to'ldiring"}
        size="lg"
        footer={
          <>
            <Button onClick={submit} disabled={saving} data-tour={TOUR_TARGETS.teacherSubmit}
 className="flex-1 h-9 bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 text-white text-[13px]">
              {saving ? "Saqlanmoqda..." : editTarget ? "Saqlash" : "Qo'shish"}
            </Button>
            <Button variant="outline" className="h-9 px-4 text-[13px]" onClick={() => setShowModal(false)}>Bekor</Button>
          </>
        }
      >
        <FormField label="Ism familiya" required={!editTarget} dataTour={TOUR_TARGETS.teacherNameInput}>
          <Input
            noAutofill
            name="teacher-name"
            placeholder="Jamshid Tursunov"
            value={form.name}
            onChange={e => setForm(p => ({...p, name: e.target.value}))}
            className="h-10"
          />
        </FormField>

        <FormField label="Telefon raqam" required={!editTarget} error={phoneErr}>
          <PhoneInput
            value={form.phone}
            onChange={v => { setForm(p => ({...p, phone: v})); setPhoneErr(""); }}
            error={!!phoneErr}
          />
        </FormField>

        <div className="grid grid-cols-2 gap-3">
          <FormField label="Tug'ilgan sana">
            <Input
              type="date"
              value={form.birthDate}
              max={todayStr()}
              onChange={e => setForm(p => ({...p, birthDate: e.target.value}))}
              className="h-10"
            />
          </FormField>
          <FormField label="Ishga olingan sana">
            <Input
              type="date"
              value={form.joinedAt}
              onChange={e => setForm(p => ({...p, joinedAt: e.target.value}))}
              className="h-10"
            />
          </FormField>
        </div>

        {/* Maosh hisoblash usuli */}
        <FormField label="Maosh hisoblash usuli" required>
          <Segmented
            grid
            options={SALARY_TYPES.map(s => ({ value: s.value, label: s.tab }))}
            value={form.salaryType}
            onChange={v => setForm(p => ({...p, salaryType: v}))}
          />
        </FormField>
        <div className="-mt-1">
          <FormField label={SALARY_CFG[form.salaryType].fieldLabel} required hint={SALARY_CFG[form.salaryType].hint}>
            <Input
              noAutofill
              type="number"
              inputMode="numeric"
              name="teacher-salary"
              placeholder={SALARY_CFG[form.salaryType].placeholder}
              value={form.salary}
              onChange={e => setForm(p => ({...p, salary: e.target.value}))}
              className="h-10"
            />
          </FormField>
        </div>

        <FormField label="O'quvchilar soniga qarab bonus"
          hint="Asosiy maoshga qo'shiladi. Misol: 21 dan 30 gacha — har bir o'quvchiga 100 000 so'm. Kerak bo'lmasa bo'sh qoldiring">
          <TiersEditor rows={form.bonusTiers} onChange={rows => setForm(p => ({...p, bonusTiers: rows}))} />
        </FormField>

        {/* Xodimlar formasidagi (staff-section.tsx) bilan bir xil tanlov. */}
        {kopFilial && (
          <FormField
            label="Filiallar"
            hint={form.branchIds.length === 0
              ? "Hech biri belgilanmasa — o'qituvchi barcha filiallarni ko'radi"
              : form.branchIds.length > 1
                ? "Birinchi belgilangani asosiy filial — oylik shu filialda hisoblanadi"
                : "Bir nechta filialda dars bersa, ularni ham belgilang"}
          >
            <div className="flex flex-wrap gap-1.5">
              {branches.map(b => {
                const tanlangan = form.branchIds.includes(b.id);
                const asosiy = form.branchIds.length > 1 && form.branchIds[0] === b.id;
                return (
                  <button key={b.id} type="button" aria-pressed={tanlangan}
                    onClick={() => setForm(p => ({
                      ...p,
                      branchIds: tanlangan
                        ? p.branchIds.filter(x => x !== b.id)
                        : [...p.branchIds, b.id],
                    }))}
                    className={cn(
                      "px-3 h-9 rounded-lg text-[12px] font-semibold border transition-colors",
                      tanlangan
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "border-white/60 dark:border-white/10 bg-white dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:border-neutral-400",
                    )}>
                    {b.name}{asosiy && <span className="ml-1 font-normal opacity-80">· asosiy</span>}
                  </button>
                );
              })}
            </div>
          </FormField>
        )}

        <FormField label="Jinsini tanlang">
          <GenderPicker value={form.gender} onChange={v => setForm(p => ({...p, gender: v}))} />
        </FormField>

        {/* To'lov qabul qilish huquqi */}
        <button type="button"
          onClick={() => setForm(p => ({ ...p, acceptsPayments: !p.acceptsPayments }))}
          className="w-full flex items-center justify-between gap-3 rounded-xl border border-white/60 dark:border-white/10 px-3.5 py-3 text-left hover:border-neutral-300 dark:hover:border-neutral-600 transition-colors">
          <div>
            <p className="text-[13px] font-semibold text-neutral-800 dark:text-neutral-200">Guruh o&apos;quvchilaridan to&apos;lov qabul qiladimi?</p>
            {/* Izoh ATAYLAB to'liq: bu tugma faqat "TO'LOV" tugmasini
                emas, butun moliya ko'rinishini ochadi. Ilgari shu
                yozilmagani uchun markaz egasi nima yoqayotganini
                bilmasdi. */}
            <p className="text-[11px] text-neutral-400 mt-0.5 leading-relaxed">
              {form.acceptsPayments
                ? "Yoqilgan — o'qituvchi o'quvchilarning balansi va qarzini ko'radi"
                : "O'chiq — o'qituvchi pulga oid hech narsani ko'rmaydi"}
            </p>
          </div>
          <span className={cn(
            "relative w-10 h-6 rounded-full transition-colors shrink-0",
            form.acceptsPayments ? "bg-green-500" : "bg-neutral-300 dark:bg-neutral-600",
          )}>
            <span className={cn(
              "absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform",
              form.acceptsPayments && "translate-x-4",
            )} />
          </span>
        </button>

        <FormField label="Fanlar" hint="Ixtiyoriy — bo'sh qoldirilsa 'Umumiy' bo'ladi">
          {form.subjects.length > 0 && (
            <div className="flex gap-1.5 flex-wrap mb-2">
              {form.subjects.map(s => (
                <span key={s} className="flex items-center gap-1 text-[11px] bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-2 py-1 rounded-full font-medium">
                  {s}
                  <button onClick={() => setForm(p => ({...p, subjects: p.subjects.filter(x => x !== s)}))}
                    className="hover:text-red-500 transition-colors">
                    <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <Input
              noAutofill
              name="teacher-subject"
              placeholder="Fan nomi (Matematika)"
              value={subInput}
              onChange={e => setSubInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && (e.preventDefault(), addSubject())}
              className="h-10 flex-1"
            />
            <Button variant="outline" className="h-10 px-3 shrink-0" onClick={addSubject}>
              <Plus className="w-4 h-4" />
            </Button>
          </div>
        </FormField>

        <FormField
          label={editTarget ? "Yangi parol" : "Parol"}
          required={!editTarget}
          hint={editTarget ? "Bo'sh qoldirsangiz o'zgarmaydi" : undefined}
        >
          <Input
            noAutofill
            type="password"
            name="teacher-new-password"
            placeholder="Kamida 6 belgi"
            value={form.password}
            onChange={e => setForm(p => ({...p, password: e.target.value}))}
            className="h-10"
          />
        </FormField>

        {error && (
          <div className="flex items-center gap-2 bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-900/40 rounded-xl px-3 py-2.5">
            <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
            <p className="text-[12px] font-medium text-red-600 dark:text-red-400">{error}</p>
          </div>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={!!deleteTarget}
        onClose={() => { setDeleteTarget(null); setError(""); }}
        onConfirm={confirmDelete}
        loading={saving}
        title="O'qituvchini o'chirish"
        description={<>
          <span className="font-semibold text-neutral-700 dark:text-neutral-300">{deleteTarget?.user?.name}</span> o'chirilsinmi? Bu amalni qaytarib bo'lmaydi.
          {error && <span className="block mt-2 text-red-500">{error}</span>}
        </>}
      />

      <div className="p-5 space-y-5">
        {/* Filters — tor ekranda qidiruv to'liq qator, qolganlari ostiga o'raladi */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <Input placeholder="Ism, fan, telefon..." className="pl-9 h-9 text-sm w-full"
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          {/* UMUMIY SONLAR — ilgari uchta katta kartochka edi. Filial — tepa
              paneldagi tanlagich shu ro'yxatni ham toraytiradi. */}
          <p className="text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
            {isLoading ? "…" : (
              <>
                <b className="font-bold text-neutral-800 dark:text-neutral-200">{stats.jami}</b>{" "}o&apos;qituvchi
                <span className="mx-1.5 text-neutral-300 dark:text-neutral-600">·</span>
                <b className="font-bold text-neutral-800 dark:text-neutral-200">{stats.faol}</b>{" "}faol
                <span className="mx-1.5 text-neutral-300 dark:text-neutral-600">·</span>
                <b className="font-bold text-neutral-800 dark:text-neutral-200">{stats.guruhlar}</b>{" "}guruh
              </>
            )}
          </p>
          <TabGlide variant="segment" watch={viewMode} className="flex p-1 gap-0.5 glass-soft rounded-xl ml-auto">
            {([["grid", LayoutGrid], ["list", List]] as [ViewMode, any][]).map(([id, Icon]) => (
              <button key={id} onClick={() => setViewMode(id)} title={id === "grid" ? "Kartalar" : "Ro\'yxat"} aria-label={id === "grid" ? "Kartalar ko\'rinishi" : "Ro\'yxat ko\'rinishi"} aria-pressed={viewMode === id}
                data-tab-active={viewMode === id}
                className={segCls(viewMode === id, "w-8 h-7 flex items-center justify-center")}>
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </TabGlide>
        </div>

        {/* Grid */}
        {viewMode === "grid" && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {isLoading
              ? Array.from({length:3}).map((_,i) => (
                  <div key={i} className="glass-panel border border-white/60 dark:border-white/10 rounded-2xl p-5 space-y-4">
                    <div className="flex items-start gap-3"><Skeleton className="w-12 h-12 rounded-2xl shrink-0" /><div className="space-y-1.5 flex-1"><Skeleton className="h-4 w-28" /><Skeleton className="h-3 w-20" /></div></div>
                    <div className="grid grid-cols-2 gap-2"><Skeleton className="h-14 rounded-xl" /><Skeleton className="h-14 rounded-xl" /></div>
                  </div>
                ))
              : filtered.map((t: any) => (
                  <div key={t.id}
                    onClick={() => router.push(`/teachers/${t.id}`)}
                    className="glass-panel border border-white/60 dark:border-white/10 rounded-2xl p-5 cursor-pointer hover:shadow-md transition-shadow">
                    <div className="flex items-start justify-between mb-4">
                      <Link href={`/teachers/${t.id}`} onClick={e => e.stopPropagation()}
                        className="flex items-center gap-3 group/name">
                        <div className="w-12 h-12 bg-gradient-to-br from-indigo-400 to-purple-500 rounded-2xl flex items-center justify-center text-white font-black text-lg">
                          {t.user?.name?.[0] ?? "?"}
                        </div>
                        <div>
                          <p className="font-bold text-[14px] text-neutral-900 dark:text-neutral-100 group-hover/name:text-indigo-600 dark:group-hover/name:text-indigo-400 transition-colors">{t.user?.name}</p>
                          <div className="flex gap-1 flex-wrap mt-1">
                            {(t.subjects ?? []).map((s: string) => (
                              <span key={s} className="text-[10px] bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full font-medium">{s}</span>
                            ))}
                          </div>
                        </div>
                      </Link>
                      <span className={cn("text-[11px] px-2.5 py-1 rounded-lg font-semibold shrink-0",
                        t.status === "ACTIVE" ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                          : "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400")}>
                        {t.status === "ACTIVE" ? "Faol" : "Nofaol"}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 mb-4">
                      <div className="glass-soft rounded-xl p-2.5 flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-green-500 shrink-0" />
                        <div><p className="text-[10px] text-neutral-500">Guruhlar</p><p className="text-[13px] font-bold text-neutral-900 dark:text-neutral-100">{t._count?.groups ?? 0}</p></div>
                      </div>
                      <div className="glass-soft rounded-xl p-2.5 flex items-center gap-2">
                        <Wallet className="w-4 h-4 text-purple-500 shrink-0" />
                        <div><p className="text-[10px] text-neutral-500">Maosh</p><p className="text-[12px] font-bold text-purple-700 dark:text-purple-400">{salaryDisplay(t.salaryType, t.salary)}</p></div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-white/50 dark:border-white/10 pt-3">
                      <p className="text-[11px] text-neutral-400">{t.phone}</p>
                      {/* Amal tugmalari karta bosilishini ishga tushirmasligi kerak */}
                      <div className="flex gap-0.5" onClick={e => e.stopPropagation()}>
                        <a href={`tel:${t.phone}`} title="Qo'ng'iroq" aria-label={`${t.user?.name ?? ""} — qo'ng'iroq`} className="w-7 h-7 flex items-center justify-center rounded-lg text-neutral-400 hover:text-green-600 hover:bg-green-50 transition-colors"><Phone className="w-3.5 h-3.5" /></a>
                        <button onClick={() => openEdit(t)} title="Tahrirlash" aria-label={`${t.user?.name ?? ""} — tahrirlash`} className="w-7 h-7 flex items-center justify-center rounded-lg text-neutral-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"><Pencil className="w-3.5 h-3.5" /></button>
                        <button onClick={() => { setError(""); setDeleteTarget(t); }} title="O'chirish" aria-label={`${t.user?.name ?? ""} — o'chirish`} className="w-7 h-7 flex items-center justify-center rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                  </div>
                ))
            }
          </div>
        )}

        {/* List */}
        {viewMode === "list" && (
          <div className="glass-panel border border-white/60 dark:border-white/10 rounded-2xl overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="glass-soft hover:bg-white/60 dark:hover:bg-white/10">
                  {["O'qituvchi","Fanlar","Guruhlar","Oylik","Status",""].map(h => (
                    <TableHead key={h} className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">{h}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading
                  ? Array.from({length:4}).map((_,i) => (
                      <TableRow key={i}>{Array.from({length:6}).map((_,j) => <TableCell key={j}><Skeleton className="h-3 w-full" /></TableCell>)}</TableRow>
                    ))
                  : filtered.map((t: any) => (
                      <TableRow key={t.id}
                        onClick={() => router.push(`/teachers/${t.id}`)}
                        className="cursor-pointer hover:bg-white/60 dark:hover:bg-white/10 transition-colors">
                        <TableCell>
                          {/* Ism — Link: qator bosilishi bilan bir xil manzil, lekin
                              klaviatura bilan ham yuriladi va hoverda URL ko'rinadi */}
                          <Link href={`/teachers/${t.id}`} onClick={e => e.stopPropagation()}
                            className="flex items-center gap-2.5 group/name">
                            <div className="w-9 h-9 bg-gradient-to-br from-indigo-400 to-purple-500 rounded-xl flex items-center justify-center text-white font-bold text-[13px] shrink-0">{t.user?.name?.[0] ?? "?"}</div>
                            <div><p className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100 group-hover/name:text-indigo-600 dark:group-hover/name:text-indigo-400 transition-colors">{t.user?.name}</p><p className="text-[11px] text-neutral-400">{t.phone}</p></div>
                          </Link>
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-1 flex-wrap">
                            {(t.subjects ?? []).map((s: string) => (
                              <span key={s} className="text-[10px] bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full font-medium">{s}</span>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell className="text-center"><span className="text-[13px] font-semibold text-neutral-700 dark:text-neutral-300">{t._count?.groups ?? 0}</span></TableCell>
                        <TableCell><span className="text-[13px] font-bold text-purple-700 dark:text-purple-400">{salaryDisplay(t.salaryType, t.salary)}</span></TableCell>
                        <TableCell>
                          <span className={cn("text-[11px] px-2.5 py-1 rounded-lg font-semibold",
                            t.status === "ACTIVE" ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                              : "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400")}>
                            {t.status === "ACTIVE" ? "Faol" : "Nofaol"}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          {/* Amal tugmalari qator bosilishini ishga tushirmasligi kerak */}
                          <div className="flex items-center justify-end gap-0.5" onClick={e => e.stopPropagation()}>
                            <a href={`tel:${t.phone}`} title="Qo'ng'iroq" aria-label={`${t.user?.name ?? ""} — qo'ng'iroq`} className="w-7 h-7 flex items-center justify-center rounded-lg text-neutral-400 hover:text-green-600 hover:bg-green-50 transition-colors"><Phone className="w-3.5 h-3.5" /></a>
                            <button onClick={() => openEdit(t)} title="Tahrirlash" aria-label={`${t.user?.name ?? ""} — tahrirlash`} className="w-7 h-7 flex items-center justify-center rounded-lg text-neutral-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"><Pencil className="w-3.5 h-3.5" /></button>
                            <button onClick={() => { setError(""); setDeleteTarget(t); }} title="O'chirish" aria-label={`${t.user?.name ?? ""} — o'chirish`} className="w-7 h-7 flex items-center justify-center rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                }
              </TableBody>
            </Table>
          </div>
        )}

        {!isLoading && filtered.length === 0 && (
          <div className="flex flex-col items-center py-16 text-neutral-400">
            <Users className="w-10 h-10 mb-2 opacity-30" />
            <p className="text-sm font-semibold">O'qituvchi topilmadi</p>
          </div>
        )}
      </div>
    </div>
  );
}
