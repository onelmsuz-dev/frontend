"use client";

/**
 * OYLIK TAFSILOTI — o'qituvchi oyligi qayerdan kelgani (Mindset, Nodir 2026-12).
 *
 * Guruh → o'quvchi: shu oy uchun qancha yozilgan (to'lashi kerak), qanchasi
 * to'langan (o'qituvchiga sanalgan) va o'qituvchi ulushi. Raqamlar
 * `GET /api/teacher-salaries/breakdown` dan — oylikni hisoblaydigan AYNAN
 * o'sha hisob, ya'ni jadval yig'indisi "Qayta hisoblash" natijasiga teng.
 */
import useSWR from "swr";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/money";
import { OyNomi } from "@/lib/salary-advance";
import { cn } from "@/lib/utils";
import { fetcher } from "./ui";

interface Qator {
  studentId: string; name: string;
  charged: number; collected: number; left: number; teacherPart: number | null;
  /** Shu oyda kelgan to'lovlar va ular qaysi oy qarzini yopgani. */
  payments?: { date: string; amount: number; months: string[]; advance: number }[];
}
interface Guruh {
  groupId: string; name: string; share: number;
  charged: number; collected: number; left: number; teacherPart: number | null;
  students: Qator[];
}
interface Tafsilot {
  teacher: { id: string; name: string; salaryType: string; salary: number };
  month: string;
  /** Oylik asosi: TUSHUM — to'langan puldan, YOZILGAN — shu oy uchun yozilgan summadan. */
  basis?: "TUSHUM" | "YOZILGAN";
  totals: { totalCollected: number; calculatedSalary: number; chargedTotal: number;
            expectedSalary: number; bonusAmount: number };
  saved: { status: string; totalCollected: number; calculatedSalary: number } | null;
  groups: Guruh[];
  error?: string;
}

const som = (n: number) => formatCurrency(Math.round(n));
const OYLAR = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
/** "2026-11" → "noyabr"; boshqa yil bo'lsa yil bilan. */
const oyQisqa = (m: string, joriy: string) => {
  const [y, mm] = m.split("-");
  const nom = OYLAR[Number(mm) - 1] ?? m;
  return y === joriy.slice(0, 4) ? nom : `${nom} ${y}`;
};
/** "2026-12-15" → "15.12". */
const kunOy = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
const th = "px-2.5 py-2 text-[10.5px] font-semibold uppercase tracking-wide text-neutral-400 text-right";
const td = "px-2.5 py-1.5 text-[12.5px] tabular-nums text-right";

export function SalaryBreakdown({ teacherId, month, branchQs, onClose }: {
  teacherId: string; month: string; branchQs: string; onClose: () => void;
}) {
  const qs = new URLSearchParams(branchQs.replace(/^\?/, ""));
  qs.set("teacherId", teacherId);
  qs.set("month", month);
  const { data, isLoading } = useSWR<Tafsilot>(`/api/teacher-salaries/breakdown?${qs}`, fetcher);
  const foizli = data?.teacher.salaryType === "PERCENT";
  const eskirgan = data?.saved && data.saved.status !== "PAID"
    && Math.round(data.saved.calculatedSalary) !== Math.round(data.totals.calculatedSalary);

  return (
    <Modal open onClose={onClose} size="xl"
      title={data ? `${data.teacher.name}: ${OyNomi(month)} oyligi qanday hisoblandi` : "Oylik tafsiloti"}
      subtitle={foizli ? `Foiz: ${data?.teacher.salary}% — ${data?.basis === "YOZILGAN"
        ? "shu oy uchun yozilgan summadan (to'lanishi kerak bo'lgan)" : "shu oy uchun to'langan puldan"}` : undefined}
      footer={<Button variant="outline" className="h-10 px-4 text-[13px]" onClick={onClose}>Yopish</Button>}>
      {isLoading && <p className="text-[13px] text-neutral-400">Hisoblanmoqda...</p>}
      {data?.error && <p className="text-[13px] text-red-500">{data.error}</p>}
      {data && !data.error && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              ["Shu oy to'lashi kerak", data.groups.reduce((s, g) => s + g.charged, 0)],
              ["To'langan", data.groups.reduce((s, g) => s + g.collected, 0)],
              ["To'lanmagan", data.groups.reduce((s, g) => s + g.left, 0)],
              ["Hisoblangan oylik", data.totals.calculatedSalary],
            ].map(([l, v]) => (
              <div key={l as string} className="rounded-xl border border-white/60 dark:border-white/10 glass-soft px-3 py-2">
                <p className="text-[10.5px] text-neutral-400">{l}</p>
                <p className="text-[14px] font-bold tabular-nums text-neutral-900 dark:text-neutral-100">{som(v as number)}</p>
              </div>
            ))}
          </div>
          {data.totals.bonusAmount > 0 && (
            <p className="text-[12px] text-emerald-600">{`Shundan bonus: ${som(data.totals.bonusAmount)}`}</p>
          )}
          {eskirgan && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-950/30 px-3 py-2 text-[12px] text-amber-800 dark:text-amber-300">
              {`Jadvaldagi oylik ${som(data.saved!.calculatedSalary)} — bu oxirgi hisoblashdagi raqam. Keyin to'lovlar tushgan, «Qayta hisoblash» bosilsa ${som(data.totals.calculatedSalary)} bo'ladi.`}
            </p>
          )}
          {data.groups.length === 0 && <p className="text-[13px] text-neutral-400">Bu oyda guruhi bo&apos;lmagan</p>}
          {data.groups.map((g) => (
            <div key={g.groupId} className="rounded-xl border border-white/60 dark:border-white/10 overflow-hidden">
              <div className="px-3 py-2 glass-soft flex items-center justify-between gap-2 flex-wrap">
                <p className="text-[13px] font-bold text-neutral-900 dark:text-neutral-100">{g.name}</p>
                <p className="text-[11.5px] text-neutral-500">
                  {g.share < 1 ? `Bu oyda guruhning ${Math.round(g.share * 100)}% qismi shu ustozda · ` : ""}
                  {`${g.students.length} o'quvchi`}
                  {g.teacherPart != null ? ` · ustozga ${som(g.teacherPart)}` : ""}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className={cn(th, "text-left")}>O&apos;quvchi</th>
                      <th className={th}>To&apos;lashi kerak</th>
                      <th className={th}>To&apos;ladi</th>
                      <th className={th}>Qoldi</th>
                      {foizli && <th className={th}>Ustozga</th>}
                      <th className={cn(th, "text-left")}>Shu oyda to&apos;lovi — qaysi oy uchun</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {g.students.map((q) => (
                      <tr key={q.studentId}>
                        <td className={cn(td, "text-left text-neutral-800 dark:text-neutral-200")}>{q.name}</td>
                        <td className={td}>{som(q.charged)}</td>
                        <td className={cn(td, q.collected > 0 && "text-emerald-600 dark:text-emerald-400")}>{som(q.collected)}</td>
                        <td className={cn(td, q.left > 0 ? "text-red-500" : "text-neutral-300")}>{q.left > 0 ? som(q.left) : "—"}</td>
                        {foizli && <td className={cn(td, "font-semibold")}>{som(q.teacherPart ?? 0)}</td>}
                        <td className={cn(td, "text-left text-[11.5px] text-neutral-600 dark:text-neutral-300")}>
                          {(q.payments ?? []).length === 0
                            ? (q.collected > 0
                                ? <span className="text-neutral-400">shu oyda yo&apos;q — oldingi to&apos;lovdan yopilgan</span>
                                : <span className="text-neutral-300">to&apos;lov yo&apos;q</span>)
                            : q.payments!.map((t, i) => (
                                <span key={i} className="block whitespace-nowrap">
                                  {`${kunOy(t.date)} · ${som(t.amount)} → `}
                                  {t.months.length ? t.months.map((m) => oyQisqa(m, month)).join(", ") : ""}
                                  {t.advance > 0 ? `${t.months.length ? " + " : ""}oldindan ${som(t.advance)}` : ""}
                                </span>
                              ))}
                        </td>
                      </tr>
                    ))}
                    <tr className="font-bold">
                      <td className={cn(td, "text-left")}>Jami</td>
                      <td className={td}>{som(g.charged)}</td>
                      <td className={td}>{som(g.collected)}</td>
                      <td className={td}>{g.left > 0 ? som(g.left) : "—"}</td>
                      {foizli && <td className={td}>{som(g.teacherPart ?? 0)}</td>}
                      <td className={td} />
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          <p className="text-[11px] text-neutral-400">
            {"«To'lashi kerak» — shu oy davri uchun yozilgan qarz (chegirmadan keyin). «To'ladi» — o'quvchi to'lovidan shu oyga to'g'ri kelgan qismi: pul avval eski qarzlarni yopadi, ortgani keyingi oyga o'tadi. Oxirgi ustun — shu oyda kelgan har bir to'lov qaysi oy qarzini yopgani."}
          </p>
        </>
      )}
    </Modal>
  );
}
