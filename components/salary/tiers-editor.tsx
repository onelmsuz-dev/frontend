"use client";

import { Plus, Trash2 } from "lucide-react";
import { formatCurrency } from "@/lib/money";
import { cn } from "@/lib/utils";

/**
 * O'QUVCHILAR SONIGA BOG'LANGAN BONUS — oraliqlar muharriri.
 * O'qituvchi (bonus) va xodim (KPI) formalarida bir xil.
 *
 * Qiymat backend'dagi `SalaryTier[]` bilan bir xil (`common/salary-tiers.ts`):
 * har oraliq — "shu oraliqqa tushgan HAR BIR o'quvchi uchun summa",
 * asosiy oylikka qo'shiladi. `to: null` — yuqori chegarasiz.
 */
export interface SalaryTier { from: number; to: number | null; amount: number }

/** Forma ichidagi qator — maydonlar bo'sh bo'lishi mumkin (yozilayotgan payt). */
export interface TierRow { from: string; to: string; amount: string }

export const tierRows = (t: SalaryTier[] | null | undefined): TierRow[] =>
  (Array.isArray(t) ? t : []).map((x) => ({
    from: String(x.from), to: x.to == null ? "" : String(x.to), amount: String(x.amount),
  }));

/** Qatorlarni yuborishga tayyorlaydi. Xato bo'lsa — matn qaytaradi. */
export function tiersFromRows(rows: TierRow[]): { tiers: SalaryTier[] | null; error?: string } {
  const toliq = rows.filter((r) => r.from.trim() || r.to.trim() || r.amount.trim());
  if (toliq.length === 0) return { tiers: null };
  const tiers: SalaryTier[] = [];
  for (const r of toliq) {
    const from = Number(r.from), to = r.to.trim() ? Number(r.to) : null, amount = Number(r.amount);
    if (!Number.isInteger(from) || from < 1) return { tiers: null, error: "Oraliq boshini to'g'ri kiriting (1 dan)" };
    if (to != null && (!Number.isInteger(to) || to < from)) return { tiers: null, error: `Oraliq noto'g'ri: ${from}–${r.to}` };
    if (!Number.isFinite(amount) || amount < 0 || !r.amount.trim()) return { tiers: null, error: "Har bir oraliqqa summa kiriting" };
    tiers.push({ from, to, amount });
  }
  tiers.sort((a, b) => a.from - b.from);
  for (let i = 0; i + 1 < tiers.length; i++) {
    if (tiers[i].to == null || tiers[i].to! >= tiers[i + 1].from) {
      return { tiers: null, error: "Oraliqlar bir-birining ustiga tushmasin" };
    }
  }
  return { tiers };
}

/** Ko'rinish uchun: "21–30: +100 000 so'm / o'quvchi". */
export function tierLabel(t: SalaryTier): string {
  return `${t.from}${t.to == null ? "+" : `–${t.to}`}: +${formatCurrency(t.amount)}`;
}

const FIELD = "h-9 w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2.5 text-[13px] text-neutral-900 dark:text-neutral-100 outline-none focus:border-indigo-400";

export function TiersEditor({ rows, onChange, className }: {
  rows: TierRow[]; onChange: (rows: TierRow[]) => void; className?: string;
}) {
  const set = (i: number, k: keyof TierRow, v: string) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const keyingiBosh = () => {
    const last = rows[rows.length - 1];
    return last?.to.trim() ? String(Number(last.to) + 1) : "";
  };

  return (
    <div className={cn("space-y-2", className)}>
      {rows.length > 0 && (
        <div className="grid grid-cols-[1fr_1fr_1.4fr_auto] gap-2 text-[11px] text-neutral-500">
          <span>O&apos;quvchidan</span><span>gacha (bo&apos;sh — cheksiz)</span><span>Har biriga, so&apos;m</span><span />
        </div>
      )}
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_1.4fr_auto] gap-2 items-center">
          <input className={FIELD} inputMode="numeric" placeholder="21" value={r.from}
            onChange={(e) => set(i, "from", e.target.value.replace(/\D/g, ""))} />
          <input className={FIELD} inputMode="numeric" placeholder="30" value={r.to}
            onChange={(e) => set(i, "to", e.target.value.replace(/\D/g, ""))} />
          <input className={FIELD} inputMode="numeric" placeholder="100000" value={r.amount}
            onChange={(e) => set(i, "amount", e.target.value.replace(/\D/g, ""))} />
          <button type="button" aria-label="Oraliqni o'chirish" onClick={() => onChange(rows.filter((_, j) => j !== i))}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, { from: keyingiBosh(), to: "", amount: "" }])}
        className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
        <Plus className="w-3.5 h-3.5" />{" "}Oraliq qo&apos;shish
      </button>
    </div>
  );
}
