"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import useSWR from "swr";
import { TopHeader } from "@/components/layout/top-header";
import {
  ChevronLeft, ChevronRight, CheckCircle2, XCircle, Clock, FileCheck,
  Save, Users, CalendarDays, Eraser, Check,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useGroups } from "@/lib/hooks/useGroups";
import { useStudents } from "@/lib/hooks/useStudents";
import { WEEKDAY_SHORT, ATTENDANCE_GRACE_MINUTES } from "@/lib/form-constants";
import { businessMinutesOfDay, businessToday } from "@/lib/time";
import {
  ScheduleTabs, filtrla, dushanbadan, type JadvalTab,
} from "@/components/schedule/schedule-tabs";
import { attendanceFrom, kunUz, frozenOn, muzlatishMatni } from "@/lib/attendance-from";

const UZ_MONTHS = ["Yanvar","Fevral","Mart","Aprel","May","Iyun","Iyul","Avgust","Sentabr","Oktabr","Noyabr","Dekabr"];
const UZ_DAYS   = ["Yakshanba","Dushanba","Seshanba","Chorshanba","Payshanba","Juma","Shanba"];
const WEEKDAY_SHORT_UZ = ["Yak","Dush","Sesh","Chor","Pay","Jum","Shan"];
const UZ_MONTHS_SHORT_LOCAL = ["yan","fev","mar","apr","may","iyun","iyul","avg","sen","okt","noy","dek"];
// getDay() (0=Yak..6=Sha) → guruh scheduleDays value
const DOW_TO_VALUE = ["YAKSHANBA","DUSHANBA","SESHANBA","CHORSHANBA","PAYSHANBA","JUMA","SHANBA"];
/** Bo'sh ro'yxat uchun O'ZGARMAS havola — har chizishda yangi `[]`
 *  yasalsa, unga bog'langan `useMemo` hech qachon keshlanmasdi. */
const BOSH: any[] = [];

type Status = "KELDI" | "KELMADI" | "KECH_KELDI" | "SABABLI";

/** Davomati belgilanmay qolgan dars — `GET /api/attendance/unmarked`. */
type Belgilanmagan = {
  groupId: string; groupName: string; teacherName: string | null;
  date: string; startTime: string; endTime: string;
};

const STATUS_CFG: Record<Status, { label: string; short: string; cls: string; activeCls: string; icon: any }> = {
  KELDI:      { label: "Keldi",      short: "Keldi",   cls: "text-green-600 dark:text-green-400",  activeCls: "bg-green-500 text-white border-green-500",   icon: CheckCircle2 },
  KELMADI:    { label: "Kelmadi",    short: "Kelmadi", cls: "text-red-600 dark:text-red-400",      activeCls: "bg-red-500 text-white border-red-500",       icon: XCircle },
  KECH_KELDI: { label: "Kech keldi", short: "Kech",    cls: "text-amber-600 dark:text-amber-400",  activeCls: "bg-amber-500 text-white border-amber-500",   icon: Clock },
  SABABLI:    { label: "Sababli",    short: "Sababli", cls: "text-blue-600 dark:text-blue-400",    activeCls: "bg-blue-500 text-white border-blue-500",     icon: FileCheck },
};
const ALL_STATUSES: Status[] = ["KELDI", "KELMADI", "KECH_KELDI", "SABABLI"];

/** O'quvchining guruhdagi a'zoligi — davomat ro'yxati shu bo'yicha tuziladi. */
type Membership = {
  id: string;
  groupId: string;
  enrollmentStatus?: string;
  leftAt?: string | null;
  joinedAt?: string | null;
  freezes?: { from: string; to?: string | null }[];
};

/** Guruh nomini solishtirish kaliti: ortiqcha bo'sh joy va harf kattaligi farq qilmaydi. */
function nomKaliti(nom: unknown): string {
  return String(nom ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

function addDays(date: Date, n: number) { const d = new Date(date); d.setDate(d.getDate() + n); return d; }
function toDateStr(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse bg-neutral-200 dark:bg-neutral-700 rounded-xl", className)} />;
}

export default function AttendancePage() {
  // "Bugun" — Toshkent bo'yicha; backend ham aynan shu mintaqada qaror qiladi.
  const today = useMemo(() => businessToday(), []);

  const [currentDate,   setCurrentDate]   = useState(new Date(today));
  const [selectedGroup, setSelectedGroup] = useState<string>("");
  const [localStatus,   setLocalStatus]   = useState<Record<string, Status>>({});
  const [localNote,     setLocalNote]     = useState<Record<string, string>>({});
  const [saving,        setSaving]        = useState(false);
  const [dirty,         setDirty]         = useState(false);
  const [savedFlash,    setSavedFlash]    = useState(false);
  const [saveErr,       setSaveErr]       = useState("");

  const { data: groupsRaw, isLoading: groupsLoading } = useGroups({ status: "ACTIVE" });
  const hammaGuruh: any[] = Array.isArray(groupsRaw) ? groupsRaw : BOSH;

  /**
   * BIR XIL NOMLI GURUHLAR — tugmada o'qituvchi ismi ham chiqadi.
   * Parvinaxon'da uchta "Turk tili Cefr guruhi" bor edi; vaqt bir xil
   * bo'lsa ular umuman ajralmasdi va davomat boshqa guruhga ketishi mumkin.
   * Nom bo'sh joy va harf katta-kichikligidan qat'i nazar solishtiriladi.
   */
  const takrorNom = useMemo(() => {
    const sanoq = new Map<string, number>();
    for (const g of hammaGuruh) sanoq.set(nomKaliti(g.name), (sanoq.get(nomKaliti(g.name)) ?? 0) + 1);
    return new Set([...sanoq].filter(([, c]) => c > 1).map(([k]) => k));
  }, [hammaGuruh]);

  /**
   * GURUH RO'YXATI FILTRI — jadval bo'limidagi bilan AYNAN BIR XIL
   * komponentdan (`ScheduleTabs`). Ko'p guruhli markazda tugmalar
   * ro'yxati ekranga sig'masdi va kerakli guruhni topish qiyin edi
   * (egasining talabi, 2026-09-20).
   *
   * KUN — ALOHIDA HOLAT EMAS: u `currentDate` dan hisoblanadi va
   * kun tugmasi bosilganda SANANING O'ZI suriladi. Ikki alohida
   * holat bo'lsa ular bir-biridan uzoqlashib ketardi — foydalanuvchi
   * "Payshanba" ni tanlab, chorshanba davomatini belgilagan bo'lardi.
   */
  /**
   * STANDART — "HAMMASI", kun emas.
   *
   * Ilgari bu yerda "boshqa" (ya'ni bugungi kun) turardi va yakshanba
   * kuni sahifa BO'SH ochilardi: "Bu filtrda guruh yo'q, 0/15" —
   * ekran buzilgandek ko'rinardi (BePro, 2026-09-20). Dam olish kuni,
   * bayram yoki shunchaki darssiz kun kamdan-kam emas.
   *
   * Filtr — QIDIRUVNI QISQARTIRISH vositasi, ro'yxatni yashirish
   * emas. Shuning uchun u ochiq holatdan boshlanadi.
   */
  const [tab, setTab] = useState<JadvalTab>("hamma");
  const kunIdx = dushanbadan(currentDate.getDay());

  /** Tanlangan kunga SHU HAFTA ichida suriladi (o'sha hafta qoladi). */
  function kunniTanla(i: number) {
    const d = new Date(currentDate);
    d.setDate(d.getDate() + (i - dushanbadan(d.getDay())));
    setCurrentDate(d);
  }

  const groups = useMemo(
    () => filtrla(hammaGuruh, tab, kunIdx, toDateStr(currentDate)),
    [hammaGuruh, tab, kunIdx, currentDate],
  );

  // Tanlangan guruh ro'yxatdan chiqib ketishi mumkin (holati o'zgardi, filial
  // almashtirildi). Ilgari `selectedGroup` eski id bilan qolib ketardi:
  // yuqorida "Faol guruh yo'q" yozilib turgani holda pastda o'sha guruh
  // o'quvchilari ro'yxati chizilaverardi.
  useEffect(() => {
    if (groupsLoading) return;
    if (groups.length === 0) { if (selectedGroup) setSelectedGroup(""); return; }
    if (!selectedGroup || !groups.some(g => g.id === selectedGroup)) {
      setSelectedGroup(groups[0].id);
    }
  }, [groups, groupsLoading, selectedGroup]);

  const dateStr = toDateStr(currentDate);

  // BAYRAM — tanlangan kun butun markaz yoki shu guruh uchun bayrammi.
  const { data: bayramXom } = useSWR<{ name: string; groupId: string | null }[]>(
    `/api/holidays?from=${dateStr}&to=${dateStr}`,
    (u: string) => fetch(u).then((r) => (r.ok ? r.json() : [])));
  const bayramNomi = (Array.isArray(bayramXom) ? bayramXom : [])
    .find((h) => !h.groupId || h.groupId === selectedGroup)?.name ?? null;
  const isToday = currentDate.getTime() === today.getTime();
  const group = groups.find(g => g.id === selectedGroup);

  /**
   * DAVOMATI BELGILANMAGAN DARSLAR (Doniyorjon, 2026-12-01) — oxirgi 7
   * kunda dars bo'lgan, lekin davomat yozilmagan guruh-kunlar. Bosilsa
   * aynan o'sha kun va guruh ochiladi.
   */
  // GURUHLAR BO'YICHA (Doniyorjon, 2026-12-02): guruh ko'p bo'lsa kunma-kun
  // ro'yxat juda uzun bo'lardi. Endi har guruh bitta qator, ichida kunlar;
  // davr (7/14/30 kun) va o'qituvchi bo'yicha tanlanadi.
  const [davr, setDavr] = useState<7 | 14 | 30>(7);
  const [ustozFiltr, setUstozFiltr] = useState("");
  const { data: belgilanmaganXom, mutate: mutateBelgilanmagan } = useSWR<Belgilanmagan[]>(
    `/api/attendance/unmarked?days=${davr}`,
    (u: string) => fetch(u).then((r) => (r.ok ? r.json() : [])));
  const belgilanmagan = Array.isArray(belgilanmaganXom) ? belgilanmaganXom : [];
  const [royxatOchiq, setRoyxatOchiq] = useState(false);
  const ustozlar = useMemo(
    () => [...new Set(belgilanmagan.map((b) => b.teacherName).filter(Boolean) as string[])].sort(),
    [belgilanmagan]);
  const guruhlab = useMemo(() => {
    const m = new Map<string, { groupId: string; groupName: string; teacherName: string | null;
                                startTime: string; kunlar: Belgilanmagan[] }>();
    for (const b of belgilanmagan) {
      if (ustozFiltr && b.teacherName !== ustozFiltr) continue;
      const g = m.get(b.groupId) ?? { groupId: b.groupId, groupName: b.groupName,
        teacherName: b.teacherName, startTime: b.startTime, kunlar: [] };
      g.kunlar.push(b);
      m.set(b.groupId, g);
    }
    // Eng ko'p qoldirgan guruh tepada.
    return [...m.values()].sort((a, b) => b.kunlar.length - a.kunlar.length || a.groupName.localeCompare(b.groupName));
  }, [belgilanmagan, ustozFiltr]);
  function ochish(b: Belgilanmagan) {
    const [y, m, d] = b.date.split("-").map(Number);
    setTab("hamma");
    setCurrentDate(new Date(y, m - 1, d));
    setSelectedGroup(b.groupId);
    setRoyxatOchiq(false);
  }

  const { data: studentsRaw, isLoading: studentsLoading } = useStudents(
    selectedGroup ? { groupId: selectedGroup } : undefined
  );
  const allStudents: any[] = Array.isArray(studentsRaw) ? studentsRaw : [];

  // Ro'yxat SHU GURUHDAGI a'zolik bo'yicha tuziladi, `Student.isActive`
  // bo'yicha emas: u global bayroq — boshqa guruhda o'qiyotgan, bu guruhdan
  // esa chiqib ketgan o'quvchi ham "faol" bo'lib ro'yxatda qolib ketardi.
  const membership = (s: { groups?: Membership[] }): Membership | undefined =>
    s.groups?.find(g => g.groupId === selectedGroup);
  const azolar = allStudents.filter(s => {
    const sg = membership(s);
    return !!sg && sg.enrollmentStatus !== "CHIQIB_KETGAN" && !sg.leftAt;
  });
  // QO'SHILISHDAN OLDINGI KUNDA ro'yxatda YO'Q (server ham rad etadi,
  // 2026-09-24): bugun qo'shilgan o'quvchiga o'tgan darslar yozilib qolardi.
  const qoshilganKun = (s: { joinedAt?: string | null; groups?: Membership[] }) =>
    attendanceFrom(membership(s)?.joinedAt, s.joinedAt);
  const qoshilganlar = azolar.filter(s => {
    const dan = qoshilganKun(s);
    return !dan || dateStr >= dan;
  });
  const keyinQoshilgan = azolar.filter(s => !qoshilganlar.includes(s));
  // MUZLATILGAN KUNDA ro'yxatda YO'Q (Juniors, 2026-12-14): muzlatish
  // muddatida davomatga kirmaydi, muddat tugagan kundan o'zi qaytadi.
  // Server ham bu kunga davomat yozmaydi va "belgilanmagan" deb sanamaydi.
  const muzlatilganlar = qoshilganlar.filter(s => !!frozenOn(membership(s)?.freezes, dateStr));
  const enrolled = qoshilganlar.filter(s => !muzlatilganlar.includes(s));
  const students     = enrolled.filter(s => membership(s)?.enrollmentStatus !== "SINOV");
  const sinovStudents = enrolled.filter(s => membership(s)?.enrollmentStatus === "SINOV");

  // Load existing attendance for date+group
  useEffect(() => {
    if (!selectedGroup) return;
    setDirty(false);
    fetch(`/api/attendance?groupId=${selectedGroup}&date=${dateStr}`)
      .then(r => r.json())
      .then((records: any[]) => {
        if (!Array.isArray(records)) return;
        const statusMap: Record<string, Status> = {};
        const noteMap: Record<string, string> = {};
        records.forEach(r => {
          if (ALL_STATUSES.includes(r.status as Status)) statusMap[r.studentId] = r.status as Status;
          if (r.note) noteMap[r.studentId] = r.note;
        });
        setLocalStatus(statusMap);
        setLocalNote(noteMap);
      })
      .catch(() => {});
  }, [selectedGroup, dateStr]);

  const stats = useMemo(() => {
    const counts = { KELDI: 0, KELMADI: 0, KECH_KELDI: 0, SABABLI: 0, marked: 0 };
    students.forEach(s => {
      const st = localStatus[s.id];
      if (st) { counts[st]++; counts.marked++; }
    });
    return { ...counts, total: students.length, unmarked: students.length - counts.marked };
  }, [students, localStatus]);

  const attendanceRate = stats.marked > 0
    ? Math.round(((stats.KELDI + stats.KECH_KELDI) / stats.marked) * 100)
    : 0;

  const isLessonDay = group?.scheduleDays?.includes(DOW_TO_VALUE[currentDate.getDay()]);
  // Bugungi kun uchun — dars boshlanish vaqtidan oldin davomat erta. O'tgan
  // kunlar uchun cheklov yo'q (kun allaqachon to'liq o'tgan).
  const lessonStarted = !isToday || !group || (() => {
    const [h, m] = group.startTime.split(":").map(Number);
    // Server ham shu mintaqada tekshiradi — ikkalasi bir xil javob bersin.
    return businessMinutesOfDay() >= h * 60 + m - ATTENDANCE_GRACE_MINUTES;
  })();
  // Guruh ochilgan sanadan oldingi (yoki tugagandan keyingi) kunni backend
  // baribir rad etadi — buni interfeysda ham ko'rsatamiz, aks holda belgilash
  // ochiq turadi va faqat "Saqlash" bosilganda xato chiqadi.
  const groupStartStr = group?.startDate ? String(group.startDate).slice(0, 10) : null;
  const groupEndStr   = group?.endDate   ? String(group.endDate).slice(0, 10)   : null;
  const beforeGroupStart = !!groupStartStr && dateStr < groupStartStr;
  const afterGroupEnd    = !!groupEndStr   && dateStr > groupEndStr;
  const canMark = !!isLessonDay && lessonStarted && !beforeGroupStart && !afterGroupEnd;

  function setStatus(studentId: string, status: Status) {
    if (!canMark) return;
    setLocalStatus(prev => ({ ...prev, [studentId]: status }));
    setDirty(true);
  }
  function markAll(status: Status) {
    if (!canMark) return;
    const map: Record<string, Status> = {};
    students.forEach(s => { map[s.id] = status; });
    setLocalStatus(prev => ({ ...prev, ...map }));
    setDirty(true);
  }
  function clearAll() {
    setLocalStatus({}); setLocalNote({}); setDirty(true);
  }

  async function saveAttendance() {
    if (!selectedGroup || students.length === 0 || !canMark) return;
    setSaving(true);
    setSaveErr("");
    try {
      const records = students
        .filter(s => localStatus[s.id]) // faqat belgilanganlar
        .map(s => {
          const sg = s.groups?.find((g: any) => g.groupId === selectedGroup);
          return {
            studentGroupId: sg?.id ?? "",
            studentId:      s.id,
            status:         localStatus[s.id],
            note:           localNote[s.id] || undefined,
          };
        })
        .filter(r => r.studentGroupId);

      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: selectedGroup, date: dateStr, records }),
      });
      // Javob tekshirilmasa, server rad etgan (dars boshlanmagan, ruxsat yo'q,
      // obuna tugagan) holatda ham ekranda "Saqlandi" chiqib, butun jadval
      // jimgina yo'qolardi.
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveErr(data?.error ?? "Saqlanmadi — qayta urinib ko'ring");
        return;
      }
      setDirty(false);
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2000);
      mutateBelgilanmagan();
    } catch {
      setSaveErr("Serverga ulanib bo'lmadi");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <TopHeader
        title="Davomat"
        subtitle={`${currentDate.getDate()} ${UZ_MONTHS[currentDate.getMonth()]} ${currentDate.getFullYear()}, ${UZ_DAYS[currentDate.getDay()]}`}
      />

      <div className="p-5 space-y-5 pb-24">

        {(belgilanmagan.length > 0 || davr !== 7) && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-900/20">
            <button onClick={() => setRoyxatOchiq(o => !o)}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="flex-1 min-w-0 text-[12.5px] text-amber-800 dark:text-amber-300">
                Oxirgi {davr}{" "}kunda{" "}
                <b>{new Set(belgilanmagan.map(b => b.groupId)).size}{" "}ta guruhda</b>{" "}
                {belgilanmagan.length}{" "}ta dars davomati belgilanmagan
              </span>
              <span className="text-[12px] font-semibold text-amber-800 dark:text-amber-300">
                {royxatOchiq ? "Yopish" : "Ko'rish"}
              </span>
            </button>
            {royxatOchiq && (
              <div className="border-t border-amber-200 dark:border-amber-900/40">
                <div className="flex flex-wrap items-center gap-2 px-3.5 py-2">
                  <div className="flex gap-1">
                    {([7, 14, 30] as const).map(n => (
                      <button key={n} type="button" onClick={() => setDavr(n)}
                        className={cn("px-2.5 py-1 rounded-lg text-[11.5px] font-semibold border",
                          davr === n ? "bg-amber-600 text-white border-amber-600"
                                     : "border-amber-200 dark:border-amber-900/40 text-amber-800 dark:text-amber-300")}>
                        {n}{" "}kun
                      </button>
                    ))}
                  </div>
                  {ustozlar.length > 1 && (
                    <select value={ustozFiltr} onChange={e => setUstozFiltr(e.target.value)}
                      aria-label="O'qituvchi"
                      className="h-7 rounded-lg border border-amber-200 dark:border-amber-900/40 bg-white dark:bg-neutral-900 px-2 text-[11.5px]">
                      <option value="">Barcha o&apos;qituvchilar</option>
                      {ustozlar.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-amber-100 dark:divide-amber-900/30">
                  {guruhlab.length === 0 && (
                    <p className="px-3.5 py-3 text-[12px] text-amber-800/80 dark:text-amber-300/80">Bu davrda hammasi belgilangan</p>
                  )}
                  {guruhlab.map(g => (
                    <div key={g.groupId} className="px-3.5 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-[12.5px] font-semibold text-neutral-800 dark:text-neutral-100">
                          {g.groupName}
                          <span className="font-normal text-neutral-400">
                            {" "}· {g.startTime}{g.teacherName ? ` · ${g.teacherName}` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                          {g.kunlar.length}{" "}kun
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {g.kunlar.map(b => {
                          const [y, m, d] = b.date.split("-").map(Number);
                          const sana = new Date(y, m - 1, d);
                          return (
                            <button key={b.date} type="button" onClick={() => ochish(b)}
                              className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-neutral-900 border border-amber-200 dark:border-amber-900/40 text-neutral-700 dark:text-neutral-200 hover:border-amber-400">
                              {d}{" "}{UZ_MONTHS_SHORT_LOCAL[m - 1]}, {WEEKDAY_SHORT_UZ[sana.getDay()]}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Date nav */}
        <div className="flex items-center gap-1.5">
          <button onClick={() => setCurrentDate(d => addDays(d, -1))}
            className="w-9 h-9 flex items-center justify-center rounded-xl border border-white/60 dark:border-white/10 hover:bg-white/60 dark:hover:bg-white/10 text-neutral-600 dark:text-neutral-400 transition-colors">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="px-4 py-1.5 rounded-xl border border-white/60 dark:border-white/10 glass-panel text-center min-w-[150px]">
            <p className="text-[13px] font-bold text-neutral-900 dark:text-neutral-100">
              {currentDate.getDate()} {UZ_MONTHS[currentDate.getMonth()]} {currentDate.getFullYear()}
            </p>
            <p className="text-[11px] text-neutral-400">{UZ_DAYS[currentDate.getDay()]}</p>
          </div>
          <button onClick={() => setCurrentDate(d => addDays(d, 1))}
            disabled={currentDate.getTime() >= today.getTime()}
            className="w-9 h-9 flex items-center justify-center rounded-xl border border-white/60 dark:border-white/10 hover:bg-white/60 dark:hover:bg-white/10 text-neutral-600 dark:text-neutral-400 transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
            <ChevronRight className="w-4 h-4" />
          </button>
          {!isToday && (
            <button onClick={() => setCurrentDate(new Date(today))}
              className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-white/60 dark:border-white/10 text-neutral-600 dark:text-neutral-400 hover:bg-white/60 dark:hover:bg-white/10 transition-colors">
              Bugun
            </button>
          )}
          {group && (
            <span className={cn("ml-2 text-[11px] px-2.5 py-1 rounded-lg font-semibold",
              isLessonDay
                ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                : "bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400")}>
              {isLessonDay ? "Dars kuni" : "Dars kuni emas"}
            </span>
          )}
        </div>

        {/* Group selector */}
        <div>
          <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
            <p className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
              Guruhni tanlang
            </p>
            {!groupsLoading && hammaGuruh.length > 0 && (
              <span className="text-[11px] text-neutral-400">
                {groups.length} / {hammaGuruh.length}
              </span>
            )}
          </div>

          {/* Filtr — jadval bo'limidagi komponentning o'zi.
              `-mx-3` : komponent o'z ichki chekkasini qo'yadi, bu yerda
              esa u kartochka chetiga tekis tushishi kerak. */}
          <div className="-mx-3 mb-1">
            <ScheduleTabs tab={tab} onTab={setTab}
              kunIdx={kunIdx} onKun={kunniTanla} compact hammasiBilan />
          </div>

          {/* Filial tanlagich bu yerda YO'Q — tepa paneldagi tanlagich guruhlar
              ro'yxatini ham toraytiradi; ikkinchisi faqat takror edi. */}

          <div className="flex gap-1.5 flex-wrap">
            {groupsLoading
              ? Array.from({length:3}).map((_,i) => <Skeleton key={i} className="h-9 w-28" />)
              : groups.map(g => (
                  <button key={g.id} onClick={() => setSelectedGroup(g.id)}
                    className={cn("px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all text-left",
                      selectedGroup === g.id
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "glass-panel text-neutral-600 dark:text-neutral-400 border-white/60 dark:border-white/10 hover:border-neutral-400")}>
                    <span className="block">{g.name}</span>
                    <span className={cn("block text-[10px] font-normal", selectedGroup === g.id ? "text-white/70" : "text-neutral-400")}>
                      {`${g.startTime}-${g.endTime}`}
                      {takrorNom.has(nomKaliti(g.name)) && g.teacher?.user?.name
                        && ` · ${String(g.teacher.user.name).replace(/\s+/g, " ").trim()}`}
                    </span>
                  </button>
                ))
            }
            {/* IKKI XIL BO'SHLIK — ikki xil sabab. "Filtrda yo'q" bilan
                "umuman yo'q" ni bir xil yozuv bilan ko'rsatish foydalanuvchini
                guruhlar bo'limiga behuda yuborardi. */}
            {!groupsLoading && groups.length === 0 && hammaGuruh.length > 0 && (
              <p className="text-sm text-neutral-400">
                Bu filtrda guruh yo&apos;q — boshqa kunni yoki toq/juftni tanlang.
              </p>
            )}
            {!groupsLoading && hammaGuruh.length === 0 && (
              <p className="text-sm text-neutral-400">
                Faol guruh yo&apos;q — davomat faqat boshlangan guruhlarda belgilanadi.{" "}
                <Link href="/groups" className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">
                  Guruhlar
                </Link>
              </p>
            )}
          </div>
        </div>

        {/* Selected group info */}
        {group && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 glass-panel border border-white/60 dark:border-white/10 rounded-2xl px-4 py-3 text-[12px]">
            <span className="flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300"><Users className="w-3.5 h-3.5 text-neutral-400" />{group.teacher?.user?.name ?? "—"}</span>
            <span className="flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300"><CalendarDays className="w-3.5 h-3.5 text-neutral-400" />{(group.scheduleDays ?? []).map((d: string) => WEEKDAY_SHORT[d] ?? d).join(", ") || "—"}</span>
            <span className="flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300"><Clock className="w-3.5 h-3.5 text-neutral-400" />{group.startTime}–{group.endTime}</span>
            <span className="ml-auto text-neutral-500">{group.course?.name}</span>
          </div>
        )}

        {/* Guruh hali ochilmagan / allaqachon tugagan — ogohlantirish */}
        {group && (beforeGroupStart || afterGroupEnd) && (
          <div className="flex items-start gap-2.5 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/40 rounded-2xl px-4 py-3">
            <CalendarDays className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="text-[13px] text-amber-700 dark:text-amber-400">
              {beforeGroupStart
                ? <>Guruh <strong>{groupStartStr}</strong> dan boshlangan — undan oldingi kunga davomat qo'yib bo'lmaydi.</>
                : <>Guruh <strong>{groupEndStr}</strong> da tugagan — undan keyingi kunga davomat qo'yib bo'lmaydi.</>}
            </p>
          </div>
        )}

        {/* Dars kuni emas — ogohlantirish */}
        {group && !isLessonDay && !beforeGroupStart && !afterGroupEnd && (
          <div className="flex items-start gap-2.5 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/40 rounded-2xl px-4 py-3">
            <CalendarDays className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="text-[13px] text-amber-700 dark:text-amber-400">
              <strong>{UZ_DAYS[currentDate.getDay()]}</strong> — bu guruh jadvalida dars kuni emas.
              Davomat faqat dars kunlarida belgilanadi
              (<strong>{(group.scheduleDays ?? []).map((d: string) => WEEKDAY_SHORT[d] ?? d).join(", ") || "—"}</strong>).
            </p>
          </div>
        )}

        {/* Dars kuni, lekin hali boshlanmagan — ogohlantirish */}
        {group && isLessonDay && !lessonStarted && !beforeGroupStart && !afterGroupEnd && (
          <div className="flex items-start gap-2.5 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/40 rounded-2xl px-4 py-3">
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="text-[13px] text-amber-700 dark:text-amber-400">
              Dars hali boshlanmadi — davomat soat <strong>{group.startTime}</strong> dan keyin belgilanadi.
            </p>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {(ALL_STATUSES.map(k => [k, STATUS_CFG[k]] as const)).map(([key, cfg]) => {
            const Icon = cfg.icon;
            return (
              <div key={key} className="glass-panel border border-white/60 dark:border-white/10 rounded-2xl p-4">
                <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center mb-2 glass-soft", cfg.cls)}>
                  <Icon className="w-4.5 h-4.5" />
                </div>
                {studentsLoading ? <Skeleton className="h-6 w-8 mb-1" />
                  : <p className="text-[22px] font-black text-neutral-900 dark:text-neutral-100 leading-none">{stats[key]}</p>}
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">{cfg.label}</p>
              </div>
            );
          })}
          <div className="glass-panel border border-white/60 dark:border-white/10 rounded-2xl p-4">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center mb-2 glass-soft text-neutral-400">
              <Users className="w-4.5 h-4.5" />
            </div>
            {studentsLoading ? <Skeleton className="h-6 w-8 mb-1" />
              : <p className="text-[22px] font-black text-neutral-400 leading-none">{stats.unmarked}</p>}
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">Belgilanmagan</p>
          </div>
        </div>

        {/* Rate bar */}
        {stats.marked > 0 && (
          <div className="glass-panel border border-white/60 dark:border-white/10 rounded-2xl p-4">
            <div className="flex items-center justify-between mb-2">
              <p className="text-[13px] font-semibold text-neutral-700 dark:text-neutral-300">Davomat darajasi <span className="text-neutral-400 font-normal">({stats.marked}/{stats.total} belgilandi)</span></p>
              <span className={cn("text-[13px] font-black",
                attendanceRate >= 90 ? "text-green-600 dark:text-green-400"
                : attendanceRate >= 70 ? "text-amber-600 dark:text-amber-400"
                : "text-red-600 dark:text-red-400")}>
                {attendanceRate}%
              </span>
            </div>
            <div className="h-2 glass-soft rounded-full overflow-hidden">
              <div className={cn("h-full rounded-full transition-all",
                attendanceRate >= 90 ? "bg-green-500" : attendanceRate >= 70 ? "bg-amber-500" : "bg-red-500")}
                style={{ width: `${attendanceRate}%` }} />
            </div>
          </div>
        )}

        {bayramNomi && (
          <div data-bayram className="rounded-2xl border border-red-200 bg-red-50/80 dark:border-red-900/40 dark:bg-red-950/30 px-4 py-3 text-[13px] font-semibold text-red-700 dark:text-red-300">
            {`Bayram: ${bayramNomi} — bu kuni dars yo'q`}
          </div>
        )}

        {/* Quick actions */}
        {students.length > 0 && canMark && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mr-1">Tez belgilash:</span>
            <button onClick={() => markAll("KELDI")}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border border-green-200 dark:border-green-900/50 text-green-600 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-950/30 transition-colors">
              <Check className="w-3.5 h-3.5" /> Barchasi keldi
            </button>
            <button onClick={() => markAll("KELMADI")}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors">
              <XCircle className="w-3.5 h-3.5" /> Barchasi kelmadi
            </button>
            <button onClick={clearAll}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border border-white/60 dark:border-white/10 text-neutral-500 dark:text-neutral-400 hover:bg-white/60 dark:hover:bg-white/10 transition-colors">
              <Eraser className="w-3.5 h-3.5" /> Tozalash
            </button>
          </div>
        )}

        {/* Student list */}
        <div className="space-y-2">
          {studentsLoading
            ? Array.from({length:5}).map((_,i) => <Skeleton key={i} className="h-16 rounded-2xl" />)
            : students.map((s: any, idx: number) => {
                const status = localStatus[s.id];
                return (
                  <div key={s.id}
                    className={cn("glass-panel border rounded-2xl p-3 transition-colors",
                      status ? "border-white/60 dark:border-white/10" : "border-dashed border-neutral-300 dark:border-neutral-700")}>
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="text-[11px] text-neutral-400 dark:text-neutral-600 font-mono w-5 text-center shrink-0">{idx + 1}</span>
                      <div className="w-9 h-9 bg-gradient-to-br from-blue-400 to-indigo-500 rounded-xl flex items-center justify-center text-white text-[13px] font-bold shrink-0">
                        {s.name[0]}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100 truncate">{s.name}</p>
                        {s.phone && <p className="text-[11px] text-neutral-400">{s.phone}</p>}
                      </div>
                      {/* Status buttons */}
                      <div className="flex gap-1.5 shrink-0">
                        {ALL_STATUSES.map(st => {
                          const cfg = STATUS_CFG[st];
                          const active = status === st;
                          return (
                            <button key={st} onClick={() => setStatus(s.id, st)}
                              disabled={!canMark}
                              className={cn("px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all",
                                !canMark && "opacity-40 cursor-not-allowed",
                                active
                                  ? cfg.activeCls
                                  : cn("glass-panel border-white/60 dark:border-white/10 hover:border-current", cfg.cls))}>
                              {cfg.short}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {(status === "SABABLI" || status === "KELMADI") && (
                      <input
                        value={localNote[s.id] ?? ""}
                        onChange={e => { setLocalNote(prev => ({ ...prev, [s.id]: e.target.value })); setDirty(true); }}
                        placeholder="Sabab / izoh..."
                        className="mt-2 w-full h-8 px-2.5 text-[12px] rounded-lg border border-white/60 dark:border-white/10 glass-soft text-neutral-700 dark:text-neutral-300 outline-none focus:border-indigo-400 transition-colors"
                      />
                    )}
                  </div>
                );
              })
          }
          {!studentsLoading && students.length === 0 && (
            <div className="py-12 text-center text-sm text-neutral-400 glass-panel border border-white/60 dark:border-white/10 rounded-2xl">
              {!selectedGroup ? "Guruhni tanlang"
                : keyinQoshilgan.length > 0 || muzlatilganlar.length > 0 ? "Bu kunda guruhda o'quvchi bo'lmagan"
                : "Bu guruhda faol o'quvchi yo'q"}
            </div>
          )}
          {!studentsLoading && muzlatilganlar.length > 0 && (
            <p className="text-[11px] text-sky-700 dark:text-sky-300 px-1">
              Muzlatilgan, davomatga kirmaydi:{" "}
              {muzlatilganlar.map(s => {
                const f = frozenOn(membership(s)?.freezes, dateStr);
                return `${s.name}${f ? ` (${muzlatishMatni(f)})` : ""}`;
              }).join(", ")}
            </p>
          )}
          {!studentsLoading && keyinQoshilgan.length > 0 && (
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 px-1">
              Bu kunda hali guruhda emas:{" "}
              {keyinQoshilgan.map(s => {
                const dan = qoshilganKun(s);
                return `${s.name}${dan ? ` (${kunUz(dan)} dan)` : ""}`;
              }).join(", ")}
            </p>
          )}
        </div>

        {/* Sinov students */}
        {!studentsLoading && sinovStudents.length > 0 && (
          <div className="glass-panel border border-amber-200 dark:border-amber-900/40 rounded-2xl overflow-hidden">
            <div className="px-5 py-3 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-900/40 flex items-center justify-between">
              <p className="text-[13px] font-bold text-amber-700 dark:text-amber-400">Sinov darsidagi o'quvchilar</p>
              <span className="text-[11px] bg-amber-200 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded-full font-semibold">
                {sinovStudents.length} ta
              </span>
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {sinovStudents.map((s: any) => (
                <div key={s.id} className="flex items-center justify-between px-5 py-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 bg-gradient-to-br from-amber-400 to-orange-400 rounded-xl flex items-center justify-center text-white text-[12px] font-bold shrink-0">{s.name[0]}</div>
                    <div>
                      <p className="text-[13px] font-medium text-neutral-900 dark:text-neutral-100">{s.name}</p>
                      <p className="text-[11px] text-neutral-400">{s.phone}</p>
                    </div>
                  </div>
                  <span className="text-[11px] px-2.5 py-1 rounded-full font-semibold bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">Sinov darsi</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Sticky save bar.
          TELEFONDA PASTKI MENYU TEPASIDA. Ilgari `bottom-0` edi va menyu
          (`fixed bottom-3 z-[60]`) uning ustini yopib turardi — "Saqlash"
          bosilganda menyu bosilardi, yordamchi o'qituvchilar davomatni
          saqlay olmasdi (Mudarris, 2026-10-02). Kompyuterda — `sticky`, `fixed`
          emas: ekran chetidan boshlansa chap menyu "N ta belgilanmagan" yozuvini
          yopib qo'yardi (Juniors, 2026-12-16). `data-bottom-bar` — AI
          tugmasi shu panel ustiga chiqmasligi uchun (globals.css). */}
      {students.length > 0 && canMark && (
        <div data-bottom-bar className="fixed z-30 bottom-[84px] left-3 right-3 rounded-2xl border shadow-lg lg:sticky lg:bottom-3 lg:left-auto lg:right-auto bg-white/95 dark:bg-neutral-900/95 backdrop-blur border-white/60 dark:border-white/10 px-4 lg:px-5 py-3 flex items-center gap-3">
          <div className="text-[12px] text-neutral-500 dark:text-neutral-400">
            {stats.unmarked > 0
              ? <><strong className="text-neutral-700 dark:text-neutral-200">{stats.unmarked}</strong> ta belgilanmagan</>
              : <span className="text-green-600 dark:text-green-400 font-semibold">Barchasi belgilandi ✓</span>}
          </div>
          {savedFlash && !saveErr && (
            <span className="flex items-center gap-1 text-[12px] font-semibold text-green-600 dark:text-green-400">
              <Check className="w-4 h-4" /> Saqlandi
            </span>
          )}
          {saveErr && (
            <span className="text-[12px] font-semibold text-red-600 dark:text-red-400">
              {saveErr}
            </span>
          )}
          <button onClick={saveAttendance} disabled={saving || !dirty}
            className={cn("ml-auto flex items-center gap-2 px-6 h-10 rounded-xl text-[13px] font-semibold transition-colors",
              dirty && !saving
                ? "bg-indigo-600 hover:bg-indigo-700 text-white"
                : "bg-neutral-200 dark:bg-neutral-800 text-neutral-400 cursor-not-allowed")}>
            <Save className="w-4 h-4" />
            {saving ? "Saqlanmoqda..." : dirty ? "Saqlash" : "Saqlangan"}
          </button>
        </div>
      )}
    </div>
  );
}
