"use client";

import { use, useEffect, useState, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useStudent } from "@/lib/hooks/useStudents";
import { useGroups } from "@/lib/hooks/useGroups";
import { TopHeader } from "@/components/layout/top-header";
import { GroupDebtBreakdown } from "@/components/students/group-debt-breakdown";
import { BalanceBreakdown } from "@/components/students/balance-breakdown";
import { OneTimeDiscount } from "@/components/students/one-time-discount";
import { PermanentDiscount } from "@/components/students/permanent-discount";
import { PaymentEdit } from "@/components/students/payment-edit";
import { PayActions, type MoneyGroup } from "@/components/students/money-actions";
import { ReceiptModal } from "@/components/payments/receipt-modal";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { guruhNarxi, narxMatni } from "@/lib/group-price";
import {
  SELECTABLE_METHODS, methodGridCls,
} from "@/lib/payment-methods";
import { todayStr } from "@/lib/form-constants";
import { businessTodayStr, tolovSanaMin } from "@/lib/time";
import { DatePicker } from "@/components/ui/date-picker";
import { MembershipDateModal } from "@/components/students/membership-date-modal";
import { FreezeModal } from "@/components/students/freeze-modal";
import { activeFreeze, freezeUntilLabel, type FreezeLike } from "@/lib/freeze";
import { Snowflake, LayoutDashboard, UserRound, Wallet, CalendarCheck2, UserRoundX } from "lucide-react";
import { TOUR_TARGETS } from "@/lib/onboarding/steps";
import {
  useGamificationSettings, useStudentPointHistory,
  REASON_LABELS, REASON_COLORS,
} from "@/lib/hooks/useGamification";
import { levelFromXp } from "@/lib/levels";
import { useMe, hasPerm } from "@/lib/hooks/useMe";
import { useOrganization } from "@/lib/hooks/useOrganization";
import useSWR, { mutate } from "swr";
import { fetcher as _fetcher } from "@/lib/fetcher";
import {
  Calendar, ArrowLeft, AlertCircle,
  Plus, LogOut, Shuffle, UserCheck, Trophy, CalendarDays, Printer, Users,
  Check, Info, Camera, MessageSquare, UserPlus2, History,
} from "lucide-react";
import { formatUzDate } from "@/lib/date-uz";
import { StudentHero, StudentOverview } from "@/components/students/student-overview";
import { StudentFormModal } from "@/components/students/student-form-modal";
import { StudentNotes } from "@/components/students/student-notes";
import { StudentFinance } from "@/components/students/student-finance";
import { TabGlide, TabPanel, TAB_IN, tabCls } from "@/components/ui/tab-glide";
import { AttendanceStats } from "@/components/students/attendance-stats";
import { StudentMaterials } from "@/components/students/student-materials";
import { StudentReminders } from "@/components/students/student-reminders";
import { EntityHistorySection } from "@/components/activity/entity-history-section";
import { StudentSmsSection } from "@/components/students/student-sms-section";
import { StudentDocumentsSection } from "@/components/students/student-documents-section";
import { BalanceTrendChart } from "@/components/students/balance-trend-chart";
import { useFeature } from "@/lib/hooks/useFeatures";
import { compressImage } from "@/lib/image-compress";
import { formatCurrency, formatNumber } from "@/lib/money";
import {
  PaymentMonths, EMPTY_MONTHS, oylarPayload, type GroupMonths, type MonthsValue,
} from "@/components/finance/payment-months";

function fmt(v: number) {
  return formatCurrency(v);
}
function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse bg-neutral-200 dark:bg-neutral-700 rounded-xl", className)} />;
}

const ATTEND_CFG: Record<string, { label: string; cls: string; dot: string }> = {
  KELDI:      { label: "Keldi",      cls: "bg-green-100 text-green-700",   dot: "bg-green-500" },
  KELMADI:    { label: "Kelmadi",    cls: "bg-red-100 text-red-700",       dot: "bg-red-500" },
  KECH_KELDI: { label: "Kech keldi", cls: "bg-yellow-100 text-yellow-700", dot: "bg-yellow-500" },
  SABABLI:    { label: "Sababli",    cls: "bg-blue-100 text-blue-700",     dot: "bg-blue-500" },
  SINOV_DARSI:{ label: "Sinov",      cls: "bg-amber-100 text-amber-700",   dot: "bg-amber-500" },
};
const ENROLL_CFG: Record<string, { label: string; cls: string }> = {
  YANGI:         { label: "Yangi",       cls: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" },
  SINOV:         { label: "Sinov darsi", cls: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400" },
  FAOL:          { label: "Faol",        cls: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" },
  CHIQIB_KETGAN: { label: "Ketgan",      cls: "bg-neutral-100 text-neutral-500" },
};

/** O'quvchining guruhdagi a'zoligi. */
type Membership = {
  id?: string;
  groupId: string;
  enrollmentStatus?: string;
  group?: { name?: string };
  /** Muzlatishlar — "hozir muzlatilganmi" `lib/freeze` bilan. */
  freezes?: FreezeLike[];
  /** Rejalashtirilgan chiqish (2026-12-01) — shu kundan guruhda yo'q. */
  plannedLeaveAt?: string | null;
};

/** Oldingi (chiqib ketgan) a'zolik — ro'yxat uchun yetarli maydonlar. */
type KetganAzolik = {
  id: string;
  enrollmentStatus?: string;
  joinedAt?: string;
  leftAt?: string | null;
  group?: { id?: string; name?: string; teacher?: { user?: { name?: string } } };
};

/**
 * "Ketgan" modalini chizish uchun server javobi.
 *
 * `suggested` — taklif summasi. `null` bo'lishi MUMKIN va bu xato emas:
 * davomat belgilanmagan bo'lsa tizim "0 dars" deb taxmin qilmaydi,
 * "bilmayman" deydi va summani admin kiritadi.
 */
/** Rejim nomlari — backenddagi MODE_INFO bilan bir xil matn. */
const MODE_LABEL: Record<string, string> = {
  OYLIK_KALENDAR: "Oylik (kalendar)",
  GURUH_SANASI:   "Guruh sanasidan",
  INDIVIDUAL:     "Individual sana",
  KUNLIK:         "Kunlik (har dars)",
  MODUL:          "Modul (N dars)",
  KURS_UCHUN:     "Butun kurs uchun",
};

type ArchivePreview = {
  debt: number;
  credit: number;
  defaultAction: "QOLSIN" | "QISMAN" | "KECHIRILSIN";
  settlement: {
    suggestedTotal: number | null;
    items: {
      groupName: string;
      charged: number;
      attended: number | null;
      totalLessons: number;
      suggested: number | null;
      reason: string | null;
    }[];
  };
};

export default function StudentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: student, isLoading, error, mutate: revalidate } = useStudent(id);
  const { data: groupsRaw } = useGroups({ status: "ACTIVE,UPCOMING" });
  const allGroups: any[] = Array.isArray(groupsRaw) ? groupsRaw : [];

  // O'quvchi ma'lumotlarini tahrirlash — ro'yxatdagi o'sha oyna (`StudentFormModal`).
  const [showEdit, setShowEdit] = useState(false);

  // Payment modal
  const [showPayModal, setShowPayModal] = useState(false);
  // TO'LOV SANASI. Bo'sh = bugun; faqat o'tgan kun tanlansa serverga ketadi.
  const [tolovSana, setTolovSana] = useState("");
  const tanlanganSana = tolovSana || businessTodayStr();
  const sanaYuborish = tanlanganSana !== businessTodayStr() ? { date: tanlanganSana } : {};
  /**
   * QO'SHIMCHA TO'LOV REJIMI — kitob, forma, sertifikat.
   *
   * Bitta oyna, ikki rejim: belgilansa forma o'quv materiali sotuviga
   * aylanadi. Alohida tugma qo'yilmadi — kassir uchun bu AYNI ish
   * (o'quvchidan pul olish) va ikkita tugma tanlash yuki bo'lardi
   * (egasining taklifi, 2026-09-18).
   */
  const [material, setMaterial] = useState(false);
  const [materialKat, setMaterialKat] = useState("");
  const [materialQarzga, setMaterialQarzga] = useState(false);
  const [infoOchiq, setInfoOchiq] = useState(false);

  /** Qo'shimcha to'lov kategoriyalari — oyna ochilgandagina yuklanadi. */
  const { data: matKatRaw } = useSWR<{ id: string; name: string }[]>(
    showPayModal ? "/api/materials/categories" : null, _fetcher);
  const matKat = Array.isArray(matKatRaw) ? matKatRaw : [];

  /**
   * QARZNI YOPISH REJIMI.
   *
   * Ilgari qo'shimcha to'lov qarzini yopishning YO'LI YO'Q EDI:
   * modal har doim YANGI SOTUV yaratardi. Qarzi bor o'quvchiga
   * "to'lov" qilingan deb 60 000 kiritilsa, tizim 60 000 lik yangi
   * kitob sotib, uni darhol to'langan deb yozardi — qarz esa
   * tegilmay qolardi (egasi 2026-09-20 da shunga duch keldi:
   * "sotilgan 110 000, qarz hamon 50 000").
   *
   * Server tomonda `POST /api/materials/pay` allaqachon bor edi va
   * qarzdan ortiq to'lovni rad etardi — shunchaki hech kim uni
   * chaqirmasdi.
   */
  const [qarzYopish, setQarzYopish] = useState(false);
  const { data: matHolat } = useSWR<{ debt: number }>(
    showPayModal ? `/api/materials/student/${id}` : null, _fetcher);
  const matQarz = matHolat?.debt ?? 0;
  const [payForm,      setPayForm]      = useState({ amount: "", method: "NAQD", note: "", groupId: "" });
  const [payErr,       setPayErr]       = useState("");
  const [paying,       setPaying]       = useState(false);

  // Guruh amallari. `targetSg` — AYNAN qaysi a'zolik ustida ish ketayotgani.
  // Ilgari bu yerda faqat "birinchi faol guruh" olinardi: ikki fanga
  // qatnashadigan o'quvchida chiqarish/almashtirish har doim tasodifiy
  // guruhga tegardi va ikkinchisiga umuman yetib bo'lmasdi.
  // Chek — to'lov qatoridagi tugma ochadi.
  const [receiptId,    setReceiptId]    = useState<string | null>(null);
  const [exitTarget,   setExitTarget]   = useState<any>(null);
  // Chiqarishda qisman hisob. Standart — "to'liq qarz qolsin", ya'ni
  // bugungi xulq: markaz o'zi tanlamaguncha hech qanday raqam qimirlamaydi.
  const [exitInfo,     setExitInfo]     = useState<any>(null);
  const [exitLoading,  setExitLoading]  = useState(false);
  const [exitPartial,  setExitPartial]  = useState(false);
  const [exitKeep,     setExitKeep]     = useState("");
  const [exiting,      setExiting]      = useState(false);
  // Chiqarish xatosi. Ilgari javob UMUMAN tekshirilmasdi: server rad
  // etsa ham modal yopilar va ekranda hech narsa chiqmasdi — xato
  // "hech narsa bo'lmayapti" bo'lib ko'rinardi (2026-09-11).
  const [exitErr,      setExitErr]      = useState("");
  /** Chiqish sanasi (2026-12-01) — shu kundan guruhda yo'q. Bugun = eski xulq. */
  const [exitDate,     setExitDate]     = useState("");
  const [planCancelling, setPlanCancelling] = useState<string | null>(null);

  /** null → yopiq; { sg: null } → yangi guruhga QO'SHISH; { sg } → SHU guruhni almashtirish. */
  const [groupModal,      setGroupModal]      = useState<{ sg: any | null } | null>(null);
  const [transferGroupId, setTransferGroupId] = useState("");
  /**
   * GURUH TO'LGANI HAQIDA OGOHLANTIRISH.
   *
   * Kartochkada "13/12 (108%)" ko'rinardi — ya'ni tizim chegaradan
   * oshganini BILARDI, lekin qo'shish paytida hech narsa demasdi.
   * Xodim faqat keyin, ro'yxatga qarab sezardi (egasining talabi,
   * 2026-09-17).
   *
   * Chegara — guruhning O'Z `maxStudents` i (kartochkadagi raqamning
   * aynan o'zi), xonaning sig'imi emas: xona bir necha guruhga
   * tegishli bo'lishi mumkin va guruh formasida mos xonalar
   * allaqachon `maxStudents` bo'yicha filtrlanadi.
   */
  const [sigimOgoh, setSigimOgoh] = useState<
    { groupId: string; groupName: string; cnt: number; max: number } | null>(null);
  const [transferErr,     setTransferErr]     = useState("");
  /** Guruhga qanday holatda qo'shilsin — xodim ataylab tanlaydi. */
  const [enrollAs,        setEnrollAs]        = useState<"SINOV" | "FAOL">("SINOV");
  /** Guruhga qo'shilgan sana — standarti bugun, lekin o'zgartirsa bo'ladi. */
  const [enrollDate,      setEnrollDate]      = useState(todayStr());
  /** Qaysi a'zolikning sanasi tahrirlanmoqda. */
  const [dateModalId,     setDateModalId]     = useState<string | null>(null);
  /** Qaysi a'zolik muzlatilmoqda (M7). */
  const [freezeFor,       setFreezeFor]       = useState<{ id: string; groupName: string } | null>(null);
  const [unfreezing,      setUnfreezing]      = useState<string | null>(null);
  async function unfreeze(sgId: string, freezeId: string) {
    setUnfreezing(freezeId);
    try {
      const res = await fetch(`/api/student-groups/${sgId}/freezes/${freezeId}`, { method: "DELETE" });
      if (res.ok) revalidateAll();
    } finally { setUnfreezing(null); }
  }
  /**
   * O'QUVCHI QAYTDI — muzlatish tugaydi, tarixda qoladi. "bekor" bilan
   * aralashtirmaslik kerak: bekor go'yo muzlatilmagandek qiladi va
   * dvigatel muzlatilgan oylarni ham yozib yuboradi.
   */
  async function endFreeze(sgId: string, freezeId: string) {
    setUnfreezing(freezeId);
    try {
      const res = await fetch(`/api/student-groups/${sgId}/freezes/${freezeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: todayStr() }),
      });
      if (res.ok) revalidateAll();
    } finally { setUnfreezing(null); }
  }
  const [transferring,    setTransferring]    = useState(false);
  /**
   * Almashtirilayotgan a'zolikning ESKI guruhida qarz bo'lsa — API
   * chaqirilishidan OLDIN shu bilan to'ldiriladi va tasdiqlash oynasi
   * ochiladi. `null` — oyna yopiq.
   */
  /**
   * ESKI GURUHNING OCHIQ DAVRI bilan nima qilinsin.
   *
   * Standart — MARKAZ SOZLAMASI (Sozlamalar → O'quvchi to'lovlari →
   * "Guruh almashtirishda eski davr"). Ilgari qattiq "QOLSIN" turardi
   * va 34 ko'chirishdan 29 tasi shu bilan ketgan: eski ustoz o'zi
   * o'qitmagan kunlar uchun ulush olgan, o'quvchi ustma-ust kunlar
   * uchun ikki marta to'lagan.
   */
  const { data: orgSozlama } = useOrganization();
  const kochirishStandarti: "QOLSIN" | "DARSLAR" | "KECHIRILSIN" =
    (orgSozlama as { transferOldPeriod?: "QOLSIN" | "DARSLAR" | "KECHIRILSIN" } | undefined)
      ?.transferOldPeriod ?? "DARSLAR";
  const [oldPeriod, setOldPeriod] =
    useState<"QOLSIN" | "DARSLAR" | "KECHIRILSIN">("DARSLAR");
  const [transferDebtChoice, setTransferDebtChoice] =
    useState<{ replacing: any; groupName: string; debt: number } | null>(null);

  const [activating,      setActivating]      = useState<string | null>(null);
  const [groupActionErr,  setGroupActionErr]  = useState("");

  function revalidateAll() {
    revalidate();
    mutate((k: string) => typeof k === "string" && k.startsWith("/api/students"), undefined, { revalidate: true });
  }

  // ── Faollashtirish — AYNAN bitta a'zolikni sinovdan faolga o'tkazadi ────────
  //
  // Har bir guruh alohida faollashtiriladi: o'quvchi ingliz tiliga to'lab,
  // matematikada hali sinovda bo'lishi mumkin. Ilgari bitta tugma "birinchi"
  // a'zolikni faollashtirardi va ikkinchisiga yo'l yo'q edi.
  /**
   * FAOLLASHTIRISH SANASI (Mindset, 2026-12-06). O'quvchi kechagi sana bilan
   * qo'shilgan bo'lsa, qaysi kundan faol ekanini so'raymiz: sinov darslari
   * tekin (bugundan) yoki u aslida o'sha kundan o'qiyapti (qo'shilgan kundan).
   * Ilgari doim "bugun" yozilardi va kelgan kunning darsi pulsiz qolardi.
   */
  type FaolAzolik = { id: string; joinedAt?: string | null; group?: { name?: string } };
  const [faolTarget, setFaolTarget] = useState<FaolAzolik | null>(null);
  function onActivateClick(sg: FaolAzolik) {
    const qoshilgan = sg?.joinedAt ? String(sg.joinedAt).slice(0, 10) : null;
    if (qoshilgan && qoshilgan < businessTodayStr()) { setFaolTarget(sg); return; }
    void activateMembership(sg);
  }

  async function activateMembership(sg: any, activateFrom?: string) {
    if (!sg) return;
    setActivating(sg.id);
    try {
      const res = await fetch(`/api/student-groups/${sg.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enrollmentStatus: "FAOL", ...(activateFrom ? { activateFrom } : {}) }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setGroupActionErr(d.error ?? "Faollashtirib bo'lmadi");
        return;
      }
      setGroupActionErr("");
      revalidateAll();
    } catch { setGroupActionErr("Serverga ulanib bo'lmadi"); }
    finally { setActivating(null); }
  }

  // ── Payment ──────────────────────────────────────────────────────────────────
  const { me } = useMe();
  const [archiving, setArchiving] = useState(false);
  const [archiveErr, setArchiveErr] = useState("");
  const [confirmArchive, setConfirmArchive] = useState(false);
  // "Ketgan" modalidagi qarz qarori — markaz sozlamasi standart bo'lib
  // keladi, lekin har o'quvchida o'zgartirilishi mumkin.
  const [debtAction, setDebtAction] = useState<"QOLSIN" | "QISMAN" | "KECHIRILSIN">("QOLSIN");
  const [keepAmount, setKeepAmount] = useState("");
  const [preview, setPreview] = useState<ArchivePreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  // Moliya (qarz va to'lov) — faqat to'lov huquqi borlarga. "To'lov qabul
  // qilmaydi" deb belgilangan o'qituvchida bu huquq yo'q, server ham
  // balansni bermaydi.
  const canSeeMoney = hasPerm(me?.permissions, "payments.view");

  /**
   * KEYINGI HISOBDA TUSHADIGAN CHEGIRMA.
   *
   * Qoida FAQAT bundan keyingi hisoblarga ta'sir qiladi — allaqachon
   * yozilgan qarz o'zgarmaydi. Oylik markazda keyingi hisob 1-sanada
   * yoziladi, ya'ni 21-sentabrda chegirma bergan admin 1-oktabrgacha
   * HECH QANDAY o'zgarish ko'rmasdi va "chegirma ishlamadi" degan
   * xulosaga kelardi (markaz so'radi, 2026-09-21).
   *
   * Server hech narsa yozmaydi — qarz yozadigan yo'l bilan aynan bir
   * xil funksiyadan o'tib, faqat hisoblab beradi.
   */
  const { data: kelgusiRaw } = useSWR<{
    groupId: string; groupName: string; netto: number; amount: number; label: string;
  }[]>(canSeeMoney ? `/api/discounts/for-student/${id}` : null, _fetcher);
  const kelgusi = (groupId: string) =>
    (Array.isArray(kelgusiRaw) ? kelgusiRaw : []).find((x) => x.groupId === groupId);

  /**
   * DAVOMAT — ALOHIDA RUXSAT.
   *
   * O'quvchini ko'rish (`students.view`) davomatni ko'rish degani
   * EMAS. Sotuvchi/operator roli aynan shunday. Backend javobda
   * maydonni `null` qiladi, bu yerda esa kartochkaning o'zi
   * chizilmaydi (2026-09-17, egasining xabari).
   */
  const canSeeAttendance = hasPerm(me?.permissions, "attendance.view");
  // Guruhni almashtirish/chiqarish — o'quvchini tahrirlash huquqi bilan.
  // O'qituvchida bu huquq yo'q: tugma bosilsa server 403 berardi.
  const canManageGroups = hasPerm(me?.permissions, "students.update");

  // TABLAR — sahifa ilgari bitta uzun ustunda edi: Moliya, Guruhlar,
  // Davomat, Gamifikatsiya ustma-ust terilib, ko'p guruh/to'lovli
  // o'quvchida ekranlab pastga cho'zilardi. Standart tab "Guruhlar" —
  // bu yagona tab HAR DOIM (ruxsatdan qat'i nazar) ko'rinadi, ya'ni
  // sahifa hech qachon bo'sh tab bilan ochilmaydi.
  //
  // 2026-10-05: sahifa endi "Umumiy" bilan ochiladi — hisob holati, davomat,
  // guruhlar, so'nggi to'lovlar va izohlar bir ekranda. Profil, izohlar,
  // vazifalar va fayllar "Ma'lumot" tabida. Qolgan tablarning ichi o'zgarmagan.
  const [tab, setTab] = useState("umumiy");
  /** "Ma'lumot"dagi uch blokning (izoh, vazifa, fayl) umumiy o'lchami — teng balandlik. */
  // Faqat uch ustunli holatda (≥1024px): tor ekranda bloklar ustma-ust
  // turadi va har biri o'z mazmuniga yarasha balandlikda bo'ladi.
  const BLOK = "lg:h-[30rem]";
  // Gamifikatsiya sozlamasi TEPADA olinadi (ilgari faqat
  // `StudentPointsCard` ichida edi) — tab ro'yxati funksiya yoqiq-yo'qligini
  // bilishi kerak, aks holda o'chiq markazda bo'sh "Gamifikatsiya" tabi
  // ko'rinib turardi.
  const { data: gamifCfg } = useGamificationSettings();
  const showGamification = gamifCfg?.active === true;
  // Bosqichma-bosqich chiqarish — SMS/Fayllar/Vazifalar hozircha faqat
  // demo markazda (egasining talabi, 2026-09-29). `undefined` — bayroq
  // hali yuklanmagan, shu tabdorada miltillab ko'rinmasin deb yashirilgan.
  const remindersOn = useFeature("reminders") === true;
  const studentFilesOn = useFeature("student-files") === true;
  // RUXSATLAR — backend `@Perm` bilan AYNAN bir xil ("kamida bittasi").
  // Tab/tugma ruxsatsiz ko'rinsa, bosilganda 403 olib bo'sh ro'yxat
  // ko'rsatardi — xodim "funksiya ishlamayapti" deb o'ylardi.
  const perms = me?.permissions;
  const canReminders = hasPerm(perms, "reminders.view") || hasPerm(perms, "reminders.viewAll") || canManageGroups;
  const canAddReminder = hasPerm(perms, "reminders.create") || canManageGroups;
  const canSeeDocs = hasPerm(perms, "documents.view") || hasPerm(perms, "documents.manage") || canManageGroups;
  const canManageDocs = hasPerm(perms, "documents.manage") || canManageGroups;
  const canSeeSms = hasPerm(perms, "sms.view");
  const canSeeHistory = hasPerm(perms, "activity.view");

  /** Ko'rinadigan tablar — ruxsat va bayroqlarga qarab. */
  const tablar = [
    { id: "umumiy", label: "Umumiy", icon: LayoutDashboard },
    ...(canSeeMoney ? [{ id: "moliya", label: "Moliya", icon: Wallet }] : []),
    { id: "guruhlar", label: "Guruhlar", icon: Users },
    ...(canSeeAttendance ? [{ id: "davomat", label: "Davomat", icon: CalendarCheck2 }] : []),
    ...(studentFilesOn && canSeeSms ? [{ id: "sms", label: "SMS", icon: MessageSquare }] : []),
    ...(canSeeHistory ? [{ id: "tarix", label: "Tarix", icon: History }] : []),
    ...(showGamification ? [{ id: "gamifikatsiya", label: "Gamifikatsiya", icon: Trophy }] : []),
    { id: "profil", label: "Ma'lumot", icon: UserRound },
  ];

  /**
   * OCHIQ TAB MANZILDA — `?tab=moliya` (2026-10-14, sozlamalar sahifasidagi
   * kabi). Sahifa yangilanganda (masalan to'lovdan keyin F5) odam turgan
   * tabida qoladi, havolani boshqaga yuborsa ham aynan shu tab ochiladi.
   *
   * Faqat KO'RINADIGAN tab qabul qilinadi: ruxsati yo'q xodim
   * `?tab=moliya` havolasi bilan yashirin tabni ocholmaydi. Ruxsatlar
   * (`me`) kechroq kelgani uchun effekt ro'yxat to'lgach yana tekshiradi;
   * `tabQollandi` — bir marta: keyin odam tanlagan tabni qaytarib qo'ymaydi.
   */
  const searchParams = useSearchParams();
  const tabQollandi = useRef("");
  const tabIds = tablar.map(t => t.id).join(",");
  useEffect(() => {
    const t = searchParams.get("tab");
    if (!t || tabQollandi.current === t) return;
    if (tabIds.split(",").includes(t)) {
      tabQollandi.current = t;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTab(t);
    }
  }, [searchParams, tabIds]);

  /**
   * Tab tanlash — manzil ham yangilanadi. `history.replaceState`: serverga
   * so'rov yo'q va tarixga qadam qo'shilmaydi ("Orqaga" tablar bo'ylab
   * yurmaydi, o'quvchilar ro'yxatiga qaytaradi). Standart tab ("Umumiy")
   * manzilda yozilmaydi — havola toza qoladi.
   */
  const tabniOch = (id: string) => {
    setTab(id);
    tabQollandi.current = id;
    const url = new URL(window.location.href);
    if (id === "umumiy") url.searchParams.delete("tab");
    else url.searchParams.set("tab", id);
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  };

  // To'lov uchun mos a'zoliklar (guruhni tashlab ketganlar chiqarib tashlanadi)
  const payableGroups: Membership[] = (student?.groups ?? []).filter(
    (sg: Membership) => sg.enrollmentStatus !== "CHIQIB_KETGAN",
  );
  const selectedPayGroupId =
    payableGroups.some((g: Membership) => g.groupId === payForm.groupId)
      ? payForm.groupId
      : payableGroups.length === 1
        ? payableGroups[0].groupId
        : "";
  const payMuz = activeFreeze(
    payableGroups.find((g: Membership) => g.groupId === selectedPayGroupId)?.freezes);
  /** Muzlatilgan guruhga to'lov — xodim ataylab tasdiqlashi shart. */
  const [muzTasdiq, setMuzTasdiq] = useState(false);
  /** "Qaysi oy uchun" — oldindan oyi va ro'yxatda yo'q oy (payment-months.tsx). */
  const [oylar, setOylar] = useState<MonthsValue>(EMPTY_MONTHS);
  /** Oyna qaysi yo'l bilan yopilmasin (X, Bekor, muvaffaqiyat) — tasdiq o'chadi. */
  const yopPayModal = () => { setShowPayModal(false); setMuzTasdiq(false); setTolovSana(""); setOylar(EMPTY_MONTHS); };

  async function setArchived(archived: boolean) {
    setArchiving(true); setArchiveErr("");
    try {
      // Qarz bo'yicha qaror FAQAT arxivlashda yuboriladi. `QISMAN` da
      // summa ham ketadi — bo'sh qoldirilsa 0 deb qaraladi, ya'ni to'liq
      // kechirimga aylanib qolardi; shuning uchun tugma bloklanadi.
      const body = archived
        ? JSON.stringify({
            debtAction,
            ...(debtAction === "QISMAN"
              ? { keepAmount: Math.round(Number(keepAmount.replace(/\s/g, "")) || 0) }
              : {}),
          })
        : undefined;
      const res = await fetch(`/api/students/${id}/${archived ? "archive" : "unarchive"}`, {
        method: "POST",
        ...(body ? { headers: { "Content-Type": "application/json" }, body } : {}),
      });
      const data = await res.json().catch(() => ({}));
      // Javob tekshirilmasa (filial doirasi, obuna, tarmoq) amal bajarilmagani
      // bilinmas va tugma ishlamayotgandek tuyulardi.
      if (!res.ok) { setArchiveErr(data?.error ?? "Xatolik"); return; }
      revalidateAll();
      setConfirmArchive(false);
    } catch { setArchiveErr("Serverga ulanib bo'lmadi"); }
    finally { setArchiving(false); }
  }
  const unarchiveStudent = () => setArchived(false);

  // ── Profil rasmi — `Student.avatar`, base64 data-URL. ─────────────────────
  // 400 px gacha kichraytiriladi: telefon rasmi (3–6 MB) Vercel proksisidan
  // o'tmasdi, o'tganda ham har profil ochilganda megabaytlab yuklanardi.
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarErr, setAvatarErr] = useState("");
  const avatarInputRef = useRef<HTMLInputElement>(null);
  async function uploadAvatar(file: File | undefined) {
    if (!file) return;
    setAvatarUploading(true); setAvatarErr("");
    try {
      const siqilgan = await compressImage(file, { maxSide: 400, quality: 0.85 });
      if (!siqilgan) { setAvatarErr("Bu rasmni ochib bo'lmadi — JPG yoki PNG tanlang"); return; }
      const res = await fetch(`/api/students/${id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatar: siqilgan.dataUrl }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setAvatarErr(d?.error ?? "Rasm saqlanmadi");
        return;
      }
      revalidateAll();
    } catch {
      setAvatarErr("Serverga ulanib bo'lmadi");
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  }

  /**
   * Modal ochilganda qarz va taklif summasi yuklanadi.
   *
   * Server standart tanlovni ham qaytaradi (markaz sozlamasi) — modal
   * o'sha bilan ochiladi. Taklif chiqmasa (davomat belgilanmagan) summa
   * bo'sh qoladi va admin o'zi kiritadi.
   */
  // Kiritilgan summa va undan kelib chiqadigan kechirim. Bo'sh maydon
  // `NaN` beradi — uni 0 deb qaramaymiz, aks holda "hammasi kechirilsin"
  // ga aylanib ketardi; `qismanNotogri` tugmani bloklaydi.
  const keepRaw = keepAmount.replace(/\s/g, "");
  const keepNum = keepRaw === "" ? NaN : Number(keepRaw);
  const qismanNotogri = debtAction === "QISMAN"
    && (!Number.isFinite(keepNum) || keepNum < 0 || keepNum > (preview?.debt ?? 0));
  const kechiriladi = Math.max((preview?.debt ?? 0) - (Number.isFinite(keepNum) ? keepNum : 0), 0);

  async function openArchive() {
    setArchiveErr(""); setConfirmArchive(true);
    setPreview(null); setPreviewLoading(true);
    setDebtAction("QOLSIN"); setKeepAmount("");
    try {
      const res = await fetch(`/api/students/${id}/archive-preview`);
      if (!res.ok) return;
      const p = await res.json();
      setPreview(p);
      setDebtAction(p?.defaultAction ?? "QOLSIN");
      const taklif = p?.settlement?.suggestedTotal;
      if (typeof taklif === "number") setKeepAmount(String(taklif));
    } catch { /* taklifsiz ham ishlayveradi — summa qo'lda kiritiladi */ }
    finally { setPreviewLoading(false); }
  }

  /** Qo'shimcha to'lov — BOSHQA jurnalga yoziladi, balansga tegmaydi. */
  async function submitMaterial(amount: number) {
    const yopish = qarzYopish && matQarz > 0;
    if (!yopish && !materialKat) { setPayErr("Nima uchun ekanini tanlang"); return; }
    /**
     * QARZDAN KO'P TO'LAB BO'LMAYDI.
     *
     * Ortib qolgan pulni boshqa narsaga ishlatib bo'lmaydi: bu jurnal
     * kurs balansidan butunlay ajratilgan va "ortiqcha" tushuncha
     * yo'q (egasining qarori). Server ham rad etadi — bu yerdagi
     * tekshiruv xatoni so'rovsiz, joyida aytish uchun.
     */
    if (yopish && amount > matQarz) {
      setPayErr(`Qarzdan ko'p: ${fmt(matQarz)} qarz bor`); return;
    }
    setPaying(true); setPayErr("");
    try {
      const res = await fetch(yopish ? "/api/materials/pay" : "/api/materials", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(yopish
          ? {
              studentId: id, amount,
              method: payForm.method, note: payForm.note || undefined,
              ...sanaYuborish,
            }
          : {
              studentId: id, category: materialKat, amount,
              method: payForm.method, note: payForm.note || undefined,
              paidNow: !materialQarzga,
              ...sanaYuborish,
            }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setPayErr(data.error ?? "Xatolik"); return; }
      revalidateAll();
      mutate(`/api/materials/student/${id}`);
      yopPayModal();
      setMaterial(false); setMaterialKat(""); setMaterialQarzga(false);
      setQarzYopish(false);
      setPayForm({ amount: "", method: "NAQD", note: "", groupId: "" });
    } catch { setPayErr("Serverga ulanib bo'lmadi"); }
    finally { setPaying(false); }
  }

  async function submitPayment() {
    const amount = parseFloat(payForm.amount.replace(/\s/g, ""));
    if (!amount || amount <= 0) { setPayErr("Summa to'g'ri kiriting"); return; }
    // QO'SHIMCHA TO'LOV — boshqa yo'l: guruh ham, qarz ham tekshirilmaydi.
    if (material) return submitMaterial(amount);
    if (payableGroups.length > 1 && !selectedPayGroupId) {
      setPayErr("Qaysi guruh uchun to'lov ekanini tanlang"); return;
    }
    setPaying(true); setPayErr("");
    try {
      // To'lov QAYSI guruh uchun ekani — foizli o'qituvchi maoshi shunga
      // qarab hisoblanadi. Bir nechta faol a'zolik bo'lsa foydalanuvchi
      // o'zi tanlaydi; ilgari birinchi qaytgan a'zolik olinardi va pul
      // tasodifiy o'qituvchiga yozilardi.
      const sg = payableGroups.find((g: Membership) => g.groupId === selectedPayGroupId)
        ?? payableGroups[0]
        ?? student?.groups?.[0];
      const res = await fetch("/api/payments", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: id, groupId: sg?.groupId ?? undefined,
          amount, method: payForm.method, note: payForm.note || undefined,
          ...sanaYuborish,
          // QAYSI OY UCHUN — faqat guruh tanlangan va ma'lumot kelgan bo'lsa.
          ...(sg?.groupId && payOylari ? oylarPayload(payOylari, payForm.amount, oylar, payBoshqaQarz, payKalendar) : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) { setPayErr(data.error ?? "Xatolik"); return; }
      revalidateAll();
      yopPayModal();
      setPayForm({ amount: "", method: "NAQD", note: "", groupId: "" });
    } catch { setPayErr("Serverga ulanib bo'lmadi"); }
    finally { setPaying(false); }
  }

  // ── Guruhdan chiqarish — faqat TANLANGAN a'zolik ────────────────────────────
  /**
   * Chiqarish oynasini ochish — hisobni OLDINDAN so'raymiz.
   *
   * Server arifmetikani tayyor satr bilan qaytaradi va oyna AYNAN shuni
   * ko'rsatadi. Jurnalga ham o'sha satr yoziladi, ya'ni ekran bilan tarix
   * bir-biriga zid gapirmaydi.
   */
  async function openExit(sg: any, sana?: string) {
    const kun = sana ?? businessTodayStr();
    setExitTarget(sg); setExitErr(""); setExitDate(kun);
    setExitInfo(null); setExitPartial(false); setExitKeep("");
    setExitLoading(true);
    try {
      const r = await fetch(`/api/student-groups/${sg.id}/exit-preview?date=${kun}`);
      if (r.ok) {
        const d = await r.json();
        setExitInfo(d);
        if (d?.settlement?.suggested != null) setExitKeep(String(d.settlement.suggested));
        // STANDART — MARKAZ SOZLAMASI ("Ketganda hisob-kitob"). Ilgari oyna
        // sozlamaga qaramay har doim "to'liq qarz qolsin"dan boshlanardi —
        // sozlamada "o'tgan darslar bo'yicha" turgan markazda ham. Xodim
        // tanlovni ko'rmay tasdiqlasa, ketgan o'quvchiga butun oy yozilardi
        // (Doniyorjon, 2026-09-22: "avto hisoblashda chalkashlik").
        const siyosat = (orgSozlama as { archiveDebtPolicy?: string } | undefined)?.archiveDebtPolicy ?? "QOLSIN";
        if (d?.settlement && !d.settlement.reason && d.settlement.forgive > 0) {
          if (siyosat === "QISMAN") setExitPartial(true);
          else if (siyosat === "KECHIRILSIN") { setExitPartial(true); setExitKeep("0"); }
        }
      }
    } catch { /* hisobsiz ham chiqarish ishlayveradi */ }
    finally { setExitLoading(false); }
  }

  async function exitGroup() {
    const sg = exitTarget;
    if (!sg) return;
    setExiting(true); setExitErr("");
    try {
      // `exitSettlement` FAQAT admin ataylab tanlaganda yuboriladi.
      // Yuborilmasa server hech qanday pul harakati qilmaydi.
      const keep = Math.round(Number(exitKeep.replace(/\s/g, "")) || 0);
      const r = await fetch(`/api/student-groups/${sg.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enrollmentStatus: "CHIQIB_KETGAN",
          ...(exitDate && exitDate !== businessTodayStr() ? { leaveDate: exitDate } : {}),
          ...(exitPartial ? { exitSettlement: { keepAmount: keep } } : {}),
        }),
      });
      // JAVOB TEKSHIRILADI. Busiz server rad etganda ham modal yopilar
      // va o'quvchi guruhda qolib ketardi — hech kim sababini bilmasdi.
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setExitErr(d?.error ?? "Chiqarib bo'lmadi");
        return;
      }
      // O'quvchi faqat BOSHQA guruhi qolmagan bo'lsa nofaol bo'ladi.
      // Ilgari bu shartsiz bajarilardi: ikki fanga qatnashadigan o'quvchi
      // bittasidan chiqarilganda butunlay nofaol bo'lib, ro'yxatdan
      // yo'qolib qolardi.
      const others = (student?.groups ?? []).filter(
        (g: any) => g.id !== sg.id && g.enrollmentStatus !== "CHIQIB_KETGAN",
      );
      // Kelajak sana — faqat rejalashtirildi, o'quvchi hozircha faol qoladi.
      const rejalashtirildi = !!exitDate && exitDate > businessTodayStr();
      if (others.length === 0 && !rejalashtirildi) {
        await fetch(`/api/students/${id}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: false }),
        });
      }
      revalidateAll();
      setExitTarget(null); setExitInfo(null);
    } finally { setExiting(false); }
  }

  /** Rejalashtirilgan chiqishni bekor qilish. */
  async function cancelPlannedLeave(sgId: string) {
    setPlanCancelling(sgId);
    try {
      const r = await fetch(`/api/student-groups/${sgId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cancelPlannedLeave: true }),
      });
      if (r.ok) revalidateAll();
    } finally { setPlanCancelling(null); }
  }

  // ALMASHTIRISHDA DAVR HISOBI — oldindan, hech narsa yozmasdan.
  // Xodim tanlashdan OLDIN raqamni ko'rishi kerak, aks holda uch
  // tanlovning farqi faqat so'zda qolardi.
  const { data: exitPreview } = useSWR<{
    settlement: {
      charged: number; periodStart: string; periodEnd: string;
      totalLessons: number; usedLessons: number;
      suggested: number; reason: string | null;
    } | null;
  }>(
    groupModal?.sg && canSeeMoney
      ? `/api/student-groups/${groupModal.sg.id}/exit-preview` : null,
    _fetcher);
  const hisob = exitPreview?.settlement ?? null;

  /** Guruh almashtirish tarixi — `findOne` javobida keladi. */
  const transfers: {
    id: string; movedAt: string; fromGroupName: string; toGroupName: string;
    oldPeriod: string; keptAmount: number | null; refundedAmount: number | null;
    chargedAmount: number | null; note: string | null; actorName: string;
  }[] = (student as { transfers?: never[] } | undefined)?.transfers ?? [];
  const hisoblanadi = !!hisob && !hisob.reason && hisob.totalLessons > 0;

  // ── Guruhga qo'shish / guruhni almashtirish ─────────────────────────────────
  //
  // Ikkalasi bitta oyna: `groupModal.sg` bor bo'lsa — AYNAN o'sha a'zolik
  // yangisiga almashtiriladi; `null` bo'lsa — mavjudlariga qo'shimcha
  // guruh qo'shiladi. Ilgari faqat "almashtirish" bor edi va u har doim
  // eski guruhdan chiqarib yuborardi, ya'ni ikkinchi fanni qo'shishning
  // umuman iloji yo'q edi.
  // Haqiqiy API chaqiruvi — ajratilgan, chunki almashtirishda bittasi
  // to'g'ridan-to'g'ri, ikkinchisi esa eski qarz tasdiqlash oynasidan
  // keyin chaqiriladi.
  async function runTransfer(replacing: any, waiveOldDebt: boolean) {
    setTransferring(true); setTransferErr("");
    try {
      // ALMASHTIRISH — bitta amal (server tomonda).
      //
      // Ilgari bu yerda "yangisiga qo'shish" + "eskisidan chiqarish" ikki
      // chaqiruv edi va o'quvchidan BIR OYDA IKKI MARTA pul yechilardi:
      // `lastChargedMonth` a'zolikka bog'langan, yangi a'zolikda esa bo'sh.
      const res = replacing
        ? await fetch("/api/student-groups/transfer", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              fromId: replacing.id, groupId: transferGroupId,
              ...(enrollDate ? { joinedAt: enrollDate } : {}),
              ...(waiveOldDebt ? { waiveOldDebt: true } : {}),
              // HAR DOIM yuboriladi: oynadagi tanlov markaz standartidan
              // ustun. Yuborilmasa server o'z standartini qo'llardi va
              // admin ataylab tanlagan "QOLSIN" jimgina almashib ketardi.
              oldPeriod,
            }),
          })
        : await fetch("/api/student-groups", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              studentId: id, groupId: transferGroupId,
              enrollmentStatus: enrollAs,
              ...(enrollDate ? { joinedAt: enrollDate } : {}),
            }),
          });
      const data = await res.json();
      if (!res.ok) { setTransferErr(data.error ?? "Xatolik"); return; }
      revalidateAll();
      setGroupModal(null);
      setTransferGroupId("");
      setTransferDebtChoice(null);
      setOldPeriod(kochirishStandarti);
    } catch { setTransferErr("Serverga ulanib bo'lmadi"); }
    finally { setTransferring(false); }
  }

  /**
   * Sig'im tekshiruvidan KEYINGI qadam — qarz tasdiqlash va o'tkazish.
   * Ogohlantirishdagi "Ha" tugmasi ham shu yerga tushadi.
   */
  async function afterSigim() {
    const replacing = groupModal?.sg ?? null;

    // ALMASHTIRISH bo'lsa — eski guruhda qarz bormi tekshiramiz. Bor bo'lsa
    // to'g'ridan-to'g'ri o'tkazmasdan, avval xodimga ko'rsatib tasdiqlatamiz
    // (Gulsevar/BePro: "guruhni o'zgartirsam, eskisiga ham to'lov
    // hisoblanib qoladi" — endi bu ko'rinmas emas, ATAYLAB tanlanadi).
    // `canSeeMoney` bo'lmasa raqamni ko'rsata olmaymiz — ogohlantirishsiz
    // hozirgidek davom etamiz.
    if (replacing && canSeeMoney) {
      const debt = (student as any)?.groupLedger?.rows
        ?.find((r: any) => r.groupId === replacing.groupId)?.debt ?? 0;
      if (debt > 0) {
        setTransferDebtChoice({ replacing, groupName: replacing.group?.name ?? "", debt });
        return;
      }
    }
    await runTransfer(replacing, false);
  }

  async function submitGroupModal() {
    if (!transferGroupId) { setTransferErr("Guruhni tanlang"); return; }

    // TO'LGAN GURUH — qo'shishdan OLDIN so'raymiz.
    //
    // `_count.students` CHIQIB KETGANLARNI sanamaydi (server shunday
    // filtrlaydi), ya'ni raqam kartochkadagi bilan aynan bir xil.
    const nishon = allGroups.find((g: { id: string }) => g.id === transferGroupId) as
      { id: string; name?: string; maxStudents?: number; _count?: { students?: number } } | undefined;
    const cnt = nishon?._count?.students ?? 0;
    const max = nishon?.maxStudents ?? 15;
    if (nishon && cnt >= max) {
      setSigimOgoh({ groupId: nishon.id, groupName: nishon.name ?? "", cnt, max });
      return;
    }

    await afterSigim();
  }

  // ── Loading / Not found ───────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="p-5 space-y-5">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1,2,3].map(i => <Skeleton key={i} className="h-40" />)}
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (error || !student) {
    const status = (error as Error & { status?: number })?.status;
    return (
      <div className="p-5 flex flex-col items-center py-20 text-neutral-400">
        <AlertCircle className="w-10 h-10 mb-2 opacity-40" />
        <p className="text-sm font-semibold text-neutral-600 dark:text-neutral-300">
          {status === 403 ? "Bu o'quvchini ko'rishga ruxsatingiz yo'q" : "O'quvchi topilmadi"}
        </p>
        {status === 403 && (
          <p className="text-[12px] mt-1 max-w-sm text-center">
            O&apos;qituvchi faqat o&apos;z guruhidagi o&apos;quvchilarni ko&apos;ra oladi.
          </p>
        )}
        {error && status !== 403 && status !== 404 && (
          <p className="text-[12px] mt-1">{(error as Error).message}</p>
        )}
        <Link href="/students" className="mt-3 text-sm text-blue-500 hover:underline">Orqaga</Link>
      </div>
    );
  }

  // BARCHA faol a'zoliklar. Ilgari `.find()` bilan faqat BIRINCHISI olinardi —
  // ikki guruhda o'qiydigan o'quvchining ikkinchi guruhi va kursi umuman
  // ko'rinmasdi ("guruhlari, kurslari to'g'ri ishlamayapti").
  const activeSgs: any[] = (student.groups ?? []).filter(
    (g: any) => g.enrollmentStatus !== "CHIQIB_KETGAN",
  );
  // OLDINGI GURUHLAR — chiqib ketgan / ko'chirilgan a'zoliklar. Ma'lumot
  // hech qachon o'chmagan (davomat, hisob-kitob o'sha a'zolikda turadi),
  // lekin ekranda ko'rinmasdi (Doniyorjon, 2026-09-22).
  const ketganSgs: KetganAzolik[] = (student.groups ?? []).filter(
    (g: KetganAzolik) => g.enrollmentStatus === "CHIQIB_KETGAN",
  );
  // QAYTARISH / QARZ OYNALARI UCHUN — har a'zolik va uning savatidagi
  // ortiqcha pul. Chiqib ketgan guruhlar ham: pul odatda ketgandan keyin qaytariladi.
  const ledgerRows: { groupId: string | null; advance: number; debt: number }[] =
    (student as { groupLedger?: { rows?: { groupId: string | null; advance: number; debt: number }[] } }).groupLedger?.rows ?? [];
  // TO'LOV OYNASI — tanlangan guruhning yopilmagan oylari (serverdagi taqsimotdan).
  const payLedger = (student as { groupLedger?: { months?: Record<string, GroupMonths> } }).groupLedger;
  // `months` faqat yangi backendda bor — bo'lmasa blok chizilmaydi.
  const payOylari: GroupMonths | null = selectedPayGroupId && payLedger?.months
    ? payLedger.months[selectedPayGroupId] ?? { open: [], charged: [] }
    : null;
  const payAzo = ((student.groups ?? []) as { groupId: string; priceOverride?: number | null; schedule?: { mode?: string }; group?: { course?: { price?: number } } }[])
    .find((g) => g.groupId === selectedPayGroupId);
  const payKalendar = (payAzo?.schedule?.mode ?? "OYLIK_KALENDAR") === "OYLIK_KALENDAR";
  const payOylikNarx = payAzo?.priceOverride ?? payAzo?.group?.course?.price ?? 0;
  const payBoshqaQarz = ledgerRows.filter((r) => r.groupId !== selectedPayGroupId).reduce((sum, r) => sum + r.debt, 0);
  const pulGuruhlari: MoneyGroup[] = (student.groups ?? [])
    .filter((g: KetganAzolik & { groupId: string }) => !!g.groupId)
    .map((g: KetganAzolik & { groupId: string }) => ({
      groupId: g.groupId,
      name:    g.group?.name ?? "Guruh",
      advance: Math.max(0, ledgerRows.find((r) => r.groupId === g.groupId)?.advance ?? 0),
      active:  g.enrollmentStatus !== "CHIQIB_KETGAN",
    }));
  // Umumiy holat: kamida bitta FAOL a'zolik bo'lsa — faol, aks holda sinov.
  // "Ketgan" — faqat ATAYLAB belgilangan bo'lsa. Guruhga hali biriktirilmagan
  // yangi o'quvchi "Yangi" bo'ladi (ilgari u ham "Ketgan" ko'rinardi).
  const overallEnroll =
    student.archivedAt ? "CHIQIB_KETGAN"
    : activeSgs.length === 0 ? "YANGI"
    : activeSgs.some((g: any) => g.enrollmentStatus === "FAOL") ? "FAOL"
    : "SINOV";
  const enroll    = ENROLL_CFG[overallEnroll];
  const attended  = student.attendance?.filter((a: any) => a.status === "KELDI").length ?? 0;
  const total     = student.attendance?.filter((a: any) => a.status !== "SINOV_DARSI").length ?? 0;
  const rate      = total > 0 ? Math.round((attended / total) * 100) : 0;

  // Tanlash mumkin bo'lgan guruhlar — o'quvchi ALLAQACHON a'zo bo'lganlari
  // chiqarib tashlanadi (backend baribir "allaqachon ro'yxatda" deb rad
  // etardi). Almashtirishda esa almashtirilayotgan guruhning o'zi ham
  // ro'yxatda turishi keraksiz.
  const memberGroupIds = new Set(activeSgs.map((sg: any) => sg.groupId));
  const availableGroups = allGroups.filter(g => !memberGroupIds.has(g.id));

  // CHEGIRMALAR TARIXI. Ilgari chegirma balansni jimgina kamaytirardi —
  // xodim ekranga qarab bu to'lovmi, chegirmami yoki tuzatishmi farqlay
  // olmasdi ("hisob-kitob tushunarsiz" degan taassurotning bir qismi
  // aynan shundan edi). `charges` backend'dan ALLAQACHON to'liq kelardi
  // (`reason`, `discountAmount`, `discountLabel`) — faqat sahifa buni
  // hech qachon o'qimasdi.
  const groupNameById = new Map<string, string>(
    (student.groups ?? []).map((sg: any) => [sg.groupId, sg.group?.name]),
  );

  /**
   * TO'LOV QAYSI GURUH UCHUN.
   *
   * Ma'lumot ALLAQACHON bazada edi — `Payment.groupId` to'lov qabul
   * qilishda tanlanadi va `ledgerGroupName` o'sha lahzadagi nom nusxasi.
   * Ekran esa buni hech qachon ko'rsatmasdi: bir nechta guruhga
   * qatnaydigan o'quvchida uch qator to'lov bir xil ko'rinardi va
   * qaysi biri qaysi guruhga tushgani faqat Moliya jadvalidan
   * bilinardi (2026-09-16, egasining talabi).
   *
   * Avval JONLI nom, keyin NUSXA: guruh o'chirilsa `groupId` nullanadi,
   * `ledgerGroupName` esa joyida qoladi — shuning uchun eski to'lov ham
   * nomsiz qolmaydi. Ikkalasi ham bo'sh bo'lsa (guruhsiz umumiy to'lov)
   * hech narsa chiqmaydi — bo'sh yorliq shovqindan boshqa narsa emas.
   */
  const tolovGuruhi = (p: { groupId?: string | null; ledgerGroupName?: string | null }) =>
    (p.groupId ? groupNameById.get(p.groupId) : null) || p.ledgerGroupName || null;

  const recentDiscounts: any[] = (student.charges ?? [])
    // Bekor qilingani ko'rinmasin — u endi chegirma emas.
    .filter((c: any) => c.reason === "DISCOUNT" && !c.voidedAt)
    .slice(0, 5);

  // CHEGIRMA QOPLAGAN QARZ — "nega bu o'quvchi qarzdor emas?"
  //
  // Yuqoridagi ro'yxat BIR MARTALIK chegirmalar (`reason === "DISCOUNT"`,
  // alohida musbat qator). Qoidadan kelgan chegirma esa boshqacha: u
  // qarz qatorining O'ZIDA yashaydi (`discountAmount` / `discountLabel`)
  // va ekranda HECH QAYERDA ko'rinmasdi.
  //
  // Prodda oqibati (BePro, 15.09.2026): 100% chegirmali o'quvchining
  // balansi 0 so'm bo'lib turardi — qarz ham, chegirma ham, sabab ham
  // ko'rinmasdi. Xodim uchun bu "tizim bu o'quvchini hisoblamayapti"
  // degani edi, aslida esa hisoblagan va chegirma to'liq qoplagan.
  const chegirmaQoplagan: any[] = (student.charges ?? [])
    // DISCOUNT qatori (qoida mavjud davrga keyin qo'llanganda yoziladigan
    // musbat kompensatsiya) ham `discountAmount` ga ega — u pastdagi
    // ro'yxatda allaqachon bor. Bu yerga ham tushsa bitta chegirma ikki
    // marta, ikki xil summa bilan chiqardi (Mindset, 2026-12-09).
    .filter((c: any) => (c.discountAmount ?? 0) > 0 && !c.voidedAt && c.reason !== "DISCOUNT")
    .slice(0, 5);

  /** Shu guruhdagi eng so'nggi chegirmali qarz qatori (`charges` — yangi→eski). */
  const guruhChegirmasi = (groupId: string) => (student.charges ?? [])
    .find((c: any) => c.groupId === groupId && (c.discountAmount ?? 0) > 0 && !c.voidedAt);

  return (
    <div>
      <TopHeader
        title={student.name}
        subtitle={
          <Link href="/students" className="flex items-center gap-1 text-neutral-400 hover:text-neutral-600 text-sm transition-colors">
            <ArrowLeft className="w-3.5 h-3.5" />
            O'quvchilar
          </Link>
        }
        action={canSeeMoney
          ? { label: "To'lov qo'shish", onClick: () => { setPayErr(""); setShowPayModal(true); } }
          : undefined}
      />

      {/* Payment modal */}
      <Modal open={showPayModal} onClose={() => yopPayModal()}
        title={material ? "Qo'shimcha to'lov" : "To'lov qabul qilish"}
        subtitle={student.name}
        footer={
          <>
            <Button onClick={submitPayment} disabled={paying || (!material && !!payMuz && !muzTasdiq)}
 className="flex-1 h-9 bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 text-white text-[13px]">
              {paying ? "Saqlanmoqda..."
                : material
                  ? (qarzYopish ? "Qarzni yopish"
                    : materialQarzga ? "Qarzga yozish" : "Qabul qilish")
                : "Qabul qilish"}
            </Button>
            <Button variant="outline" className="h-9 px-4 text-[13px]" onClick={() => yopPayModal()}>Bekor</Button>
          </>
        }>
        {/* GURUH TANLASH — faqat KURS to'lovida. Qo'shimcha to'lov
            guruhga bog'lanmaydi: u o'qituvchi foiziga kirmaydi. */}
        {!material && payableGroups.length > 1 && (
          <FormField label="Qaysi guruh uchun" required>
            <select
              value={selectedPayGroupId}
              onChange={e => { setPayForm(p => ({ ...p, groupId: e.target.value })); setPayErr(""); setMuzTasdiq(false); setOylar(EMPTY_MONTHS); }}
              className="w-full h-10 px-3 text-[13px] rounded-xl glass-panel border border-white/60 dark:border-white/10 outline-none"
            >
              <option value="">Tanlang…</option>
              {payableGroups.map((sg: Membership) => (
                <option key={sg.groupId} value={sg.groupId}>
                  {sg.group?.name ?? sg.groupId}{activeFreeze(sg.freezes) ? " — muzlatilgan" : ""}
                </option>
              ))}
            </select>
          </FormField>
        )}
        {/* TANLANGAN GURUH QARZI — qaysi guruh tanlansa o'shaning qarzi
            (Doniyorjon, 2026-10-04). Bitta guruhda ham ko'rinadi. */}
        {!material && selectedPayGroupId && (() => {
          const q = ledgerRows.find((r) => r.groupId === selectedPayGroupId);
          const umumiy = ledgerRows.find((r) => r.groupId === null);   // guruhsiz savat
          const nom = payableGroups.find((g: Membership) => g.groupId === selectedPayGroupId)?.group?.name ?? "Guruh";
          return (
            <p className="text-[12px] -mt-2" data-guruh-qarzi>
              <span className="text-neutral-500 dark:text-neutral-400">{nom}: </span>
              {q && q.debt > 0
                ? <span className="font-semibold text-red-600 dark:text-red-400">{fmt(q.debt)} qarz</span>
                : q && q.advance > 0
                  ? <span className="font-semibold text-green-600 dark:text-green-400">{fmt(q.advance)} avans</span>
                  : umumiy && umumiy.debt > 0
                    ? <span className="text-neutral-500 dark:text-neutral-400">guruhda qarz yo&apos;q · guruhsiz qarz <b className="text-red-600 dark:text-red-400">{fmt(umumiy.debt)}</b></span>
                    : <span className="text-neutral-500 dark:text-neutral-400">qarz yo&apos;q</span>}
            </p>
          );
        })()}
        {/* MUZLATILGAN GURUHGA TO'LOV — ogohlantirish + tasdiq (taqiq emas:
            pul balansga tushadi va o'quvchi qaytganda ishlatiladi). */}
        {!material && payMuz && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-800 px-3 py-2.5 space-y-2" data-muzlatilgan>
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
              <p className="text-[12px] text-amber-800 dark:text-amber-200">
                <strong>Diqqat: bu o&apos;quvchi shu guruhda muzlatilgan</strong> ({freezeUntilLabel(payMuz)}).
                Siz muzlatilgan guruh uchun to&apos;lov qilyapsiz — pul balansga tushadi va o&apos;quvchi
                qaytganda ishlatiladi. Guruh to&apos;g&apos;ri tanlanganini tekshiring.
              </p>
            </div>
            <label className="flex items-center gap-2 text-[12px] font-medium text-amber-900 dark:text-amber-100 cursor-pointer">
              <input type="checkbox" checked={muzTasdiq} onChange={(e) => setMuzTasdiq(e.target.checked)} className="h-4 w-4 accent-amber-600" />
              Tushundim, baribir shu guruhga yozilsin
            </label>
          </div>
        )}
        {/* QAYSI OY UCHUN — pul qaysi oyni yopishi to'lovdan OLDIN ko'rinadi. */}
        {!material && selectedPayGroupId && payOylari && (
          <PaymentMonths
            key={selectedPayGroupId}
            calendar={payKalendar}
            data={payOylari}
            amount={payForm.amount}
            onAmount={(v) => { setPayForm(p => ({ ...p, amount: v })); setPayErr(""); }}
            value={oylar}
            onChange={setOylar}
            monthlyPrice={payOylikNarx}
            canAddMonth={hasPerm(perms, "payments.update")}
            otherDebt={payBoshqaQarz}
          />
        )}
        <FormField label="Summa (UZS)" required>
          <Input placeholder="500 000" value={payForm.amount} type="number" min="0"
            onChange={e => { setPayForm(p => ({...p, amount: e.target.value})); setPayErr(""); }}
            className="h-10 text-[14px] font-semibold" />
        </FormField>

        {/* ─── QO'SHIMCHA TO'LOV — summa TAGIDA, egasining taklifiday ─── */}
        <div className={cn("rounded-xl border transition-colors",
          material
            ? "border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20"
            : "border-white/60 dark:border-white/10")}>
          <div className="flex items-center gap-2 px-3 py-2.5">
            <button type="button"
              onClick={() => { setMaterial(v => !v); setPayErr(""); }}
              className="flex items-center gap-2 min-w-0 flex-1 text-left">
              <span className={cn("h-4 w-4 shrink-0 rounded border grid place-items-center",
                material
                  ? "bg-amber-600 border-amber-600"
                  : "border-neutral-300 dark:border-neutral-600")}>
                {material && <Check className="w-3 h-3 text-white" />}
              </span>
              <span className={cn("text-[13px] font-semibold truncate",
                material
                  ? "text-amber-800 dark:text-amber-300"
                  : "text-neutral-700 dark:text-neutral-300")}>
                O&apos;quv materiallari uchun
              </span>
            </button>
            <button type="button" onClick={() => setInfoOchiq(v => !v)}
              aria-label="Bu qanaqa to'lov"
              className="w-7 h-7 shrink-0 flex items-center justify-center rounded-lg
                text-neutral-400 hover:text-indigo-600 hover:bg-indigo-50
                dark:hover:bg-indigo-950/30 transition-colors">
              <Info className="w-4 h-4" />
            </button>
          </div>

          {infoOchiq && (
            <p className="px-3 pb-2.5 text-[11.5px] text-neutral-500 dark:text-neutral-400">
              {"Kitob, ish daftari, forma, sertifikat kabi to'lovlar. "}
              {"Bu to'lov o'quvchining "}<b>kurs qarziga tegmaydi</b>
              {" va o'qituvchi foiziga "}<b>kirmaydi</b>
              {" — markazning qo'shimcha daromadi sifatida hisobotda alohida ko'rinadi."}
            </p>
          )}

          {material && matQarz > 0 && (
            /* REJIM TANLOVI — faqat qarzi bor o'quvchida.
               Qarzsiz o'quvchida tanlaydigan narsa yo'q va ikki tugma
               ortiqcha savol bo'lib turardi. */
            <div className="px-3 pb-2.5">
              <div className="flex items-center gap-2 mb-2">
                <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span className="text-[12px] font-semibold text-amber-800 dark:text-amber-300">
                  Qarz: {fmt(matQarz)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { v: true,  l: "Qarzni yopish" },
                  { v: false, l: "Yangi sotuv" },
                ].map(o => (
                  <button key={String(o.v)} type="button"
                    onClick={() => {
                      setQarzYopish(o.v); setPayErr("");
                      // "Qarzga yozilsin" qarz yopishda ma'nosiz — pul
                      // aynan hozir olinyapti. Qolib ketsa to'lov usuli
                      // bloki yashirinib, kassir usulni tanlay olmasdi.
                      if (o.v) setMaterialQarzga(false);
                    }}
                    className={cn("h-8 rounded-lg text-[12px] font-semibold border transition-colors",
                      qarzYopish === o.v
                        ? "bg-amber-600 text-white border-amber-600"
                        : "border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-amber-400")}>
                    {o.l}
                  </button>
                ))}
              </div>
              {qarzYopish && (
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1.5">
                  Ko&apos;pi bilan {fmt(matQarz)}. Kamroq to&apos;lasangiz —
                  qolgani qarzda qoladi.
                </p>
              )}
            </div>
          )}

          {material && !qarzYopish && (
            <div className="px-3 pb-3 space-y-2.5">
              <div>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mb-1.5">
                  Nima uchun <span className="text-red-500">*</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {matKat.map((k) => (
                    <button key={k.id} type="button"
                      onClick={() => { setMaterialKat(k.name); setPayErr(""); }}
                      className={cn("px-2.5 h-8 rounded-lg text-[12px] font-semibold border transition-colors",
                        materialKat === k.name
                          ? "bg-amber-600 text-white border-amber-600"
                          : "border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-amber-400")}>
                      {k.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* QARZGA BERISH — kitob berildi, puli keyin olinadi. */}
              <button type="button" onClick={() => setMaterialQarzga(v => !v)}
                className="flex items-center gap-2 text-left">
                <span className={cn("h-4 w-4 shrink-0 rounded border grid place-items-center",
                  materialQarzga
                    ? "bg-amber-600 border-amber-600"
                    : "border-neutral-300 dark:border-neutral-600")}>
                  {materialQarzga && <Check className="w-3 h-3 text-white" />}
                </span>
                <span className="text-[12px] text-neutral-600 dark:text-neutral-300">
                  Hozir to&apos;lanmadi — qarz sifatida yozilsin
                </span>
              </button>
            </div>
          )}
        </div>
        {!(material && materialQarzga && !qarzYopish) && (
          <FormField label="To'lov sanasi"
            hint={tanlanganSana !== businessTodayStr() ? "O'tgan sana: tushum shu sana oyiga yoziladi" : undefined}>
            <DatePicker value={tanlanganSana} min={tolovSanaMin()} max={businessTodayStr()}
              onChange={setTolovSana} />
          </FormField>
        )}
        {/* To'lov usuli — qarzga berilganda ma'nosiz (pul olinmadi). */}
        {!(material && materialQarzga && !qarzYopish) && (
        <FormField label="To'lov usuli">
          <div className={cn("grid gap-2", methodGridCls(SELECTABLE_METHODS.length))}>
            {SELECTABLE_METHODS.map(({ value: m, label }) => (
              <button key={m} type="button" onClick={() => setPayForm(p => ({...p, method: m}))}
                className={cn("h-10 rounded-xl border text-[13px] font-semibold transition-all",
                  payForm.method === m
                    ? "bg-indigo-600 text-white dark:bg-indigo-500 border-neutral-900"
                    : "glass-panel text-neutral-600 dark:text-neutral-300 border-white/60 dark:border-white/10 hover:border-neutral-400")}>
                {label}
              </button>
            ))}
          </div>
        </FormField>
        )}
        <FormField label="Izoh" hint="Ixtiyoriy">
          <Input placeholder="Masalan: otasi to'ladi" value={payForm.note}
            onChange={e => setPayForm(p => ({...p, note: e.target.value}))} className="h-10" />
        </FormField>
        <div className="flex items-center justify-between glass-soft rounded-xl px-4 py-2.5">
          <span className="text-[12px] text-neutral-500">Joriy balans</span>
          <span className={cn("text-[13px] font-bold", student.balance >= 0 ? "text-green-600" : "text-red-600")}>
            {fmt(student.balance)}
          </span>
        </div>
        {payErr && (
          <div className="flex items-center gap-2 bg-red-50 dark:bg-red-900/20 border border-red-100 rounded-xl px-3 py-2.5">
            <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
            <p className="text-[12px] font-medium text-red-600 dark:text-red-400">{payErr}</p>
          </div>
        )}
      </Modal>

      <ReceiptModal paymentId={receiptId} open={!!receiptId}
        onClose={() => setReceiptId(null)} />

      {/* Faollashtirish — qaysi kundan (kechagi sana bilan qo'shilgan o'quvchi) */}
      <Modal open={!!faolTarget} onClose={() => setFaolTarget(null)}
        title="Qaysi kundan faol?"
        subtitle={`${student.name} — ${faolTarget?.group?.name ?? "guruh"}`}
        footer={<Button variant="outline" className="h-9 px-4 text-[13px]" onClick={() => setFaolTarget(null)}>Bekor</Button>}>
        {faolTarget && (() => {
          const qoshilgan = String(faolTarget.joinedAt).slice(0, 10);
          const bugun = businessTodayStr();
          const tanla = (sana?: string) => { const sg = faolTarget; setFaolTarget(null); void activateMembership(sg, sana); };
          return (
            <div className="space-y-2">
              <p className="text-[12px] text-neutral-500 dark:text-neutral-400">
                To&apos;lov tanlangan kundan hisoblanadi.
              </p>
              <button type="button" onClick={() => tanla(qoshilgan)}
                className="w-full text-left rounded-xl border border-neutral-200 dark:border-white/10 px-3.5 py-3 hover:border-indigo-400">
                <span className="block text-[13px] font-semibold">Qo&apos;shilgan kundan — {formatUzDate(qoshilgan)}</span>
                <span className="block text-[11.5px] text-neutral-500 dark:text-neutral-400">
                  O&apos;quvchi o&apos;sha kundan beri o&apos;qiyapti — o&apos;tgan darslar ham to&apos;lovga kiradi
                </span>
              </button>
              <button type="button" onClick={() => tanla(undefined)}
                className="w-full text-left rounded-xl border border-neutral-200 dark:border-white/10 px-3.5 py-3 hover:border-indigo-400">
                <span className="block text-[13px] font-semibold">Bugundan — {formatUzDate(bugun)}</span>
                <span className="block text-[11.5px] text-neutral-500 dark:text-neutral-400">
                  Oldingi kunlar sinov darsi edi — ular tekin
                </span>
              </button>
            </div>
          );
        })()}
      </Modal>

      {/* Guruhdan chiqarish — aynan tanlangan a'zolik */}
      <Modal open={!!exitTarget} onClose={() => { setExitTarget(null); setExitInfo(null); setExitErr(""); }}
        title="Guruhdan chiqarish"
        subtitle={`${student.name} — ${exitTarget?.group?.name ?? "guruh"}`}
        footer={
          <>
            <Button onClick={exitGroup} disabled={exiting || exitLoading || !!exitInfo?.blocked}
              className="flex-1 h-9 bg-red-600 hover:bg-red-700 text-white text-[13px]">
              {exiting ? "Saqlanmoqda..." : exitDate > businessTodayStr() ? "Rejalashtirish" : "Ha, chiqarish"}
            </Button>
            <Button variant="outline" className="h-9 px-4 text-[13px]" onClick={() => setExitTarget(null)}>Bekor</Button>
          </>
        }>
        {exitTarget && (() => {
          const bugun = businessTodayStr();
          const kelajak = exitDate > bugun;
          const otgan = !!exitDate && exitDate < bugun;
          const surish = (n: number) => {
            const d = new Date(`${bugun}T12:00:00`); d.setDate(d.getDate() + n);
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          };
          const bekorlar: { month: string | null; amount: number }[] = exitInfo?.voidPeriods ?? [];
          return (
            <div className="mb-3 space-y-2">
              <FormField label="Qaysi kundan guruhda yo'q"
                hint="O'tgan sana — darhol chiqariladi. Kelgusi sana — o'sha kuni avtomatik chiqariladi">
                <DatePicker value={exitDate} min={surish(-62)} max={surish(92)}
                  onChange={(v) => { if (v) void openExit(exitTarget, v); }} />
              </FormField>
              {kelajak && !exitInfo?.blocked && (
                <p className="text-[12px] text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/30 rounded-lg px-3 py-2">
                  O&apos;quvchi {formatUzDate(exitDate)}{" "}gacha guruhda qoladi va shu kuni avtomatik chiqariladi.
                  Undan keyingi davrlar uchun qarz yozilmaydi.
                </p>
              )}
              {otgan && bekorlar.length > 0 && !exitInfo?.blocked && (
                <p className="text-[12px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 rounded-lg px-3 py-2">
                  Shu sanadan keyin yozilgan qarz bekor qilinadi:{" "}
                  {bekorlar.map((b) => `${b.month ?? "davr"} — ${formatNumber(b.amount)}`).join(", ")}{" "}so&apos;m
                </p>
              )}
              {exitInfo?.blocked && (
                <p className="text-[12px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded-lg px-3 py-2">
                  {exitInfo.blocked}
                </p>
              )}
            </div>
          );
        })()}

        {/* QARZ BO'YICHA QAROR.
            Standart — "to'liq qarz qolsin", ya'ni bugungi xulq. Markaz
            o'zi tanlamaguncha bironta raqam o'z-o'zidan o'zgarmaydi. */}
        {exitLoading && (
          <p className="text-[12px] text-neutral-400 mb-3">Hisob tekshirilmoqda...</p>
        )}
        {!exitLoading && exitInfo?.settlement && !exitInfo.settlement.reason
          && exitInfo.settlement.forgive > 0 && (
          <div className="mb-3 rounded-xl border border-white/60 dark:border-white/10 p-3">
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
              {exitInfo.settlement.explain}
            </p>

            <label className="flex items-start gap-2.5 p-2 mt-2 rounded-lg cursor-pointer
              hover:bg-neutral-50 dark:hover:bg-white/5">
              <input type="radio" name="exitDebt" className="mt-1"
                checked={!exitPartial} onChange={() => setExitPartial(false)} />
              <span className="flex-1">
                <span className="block text-[13px] font-medium">To&apos;liq qarz qolsin</span>
                <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
                  {formatNumber(exitInfo.settlement.charged)}{" "}so&apos;m qarzdor bo&apos;lib qoladi
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 p-2 rounded-lg cursor-pointer
              hover:bg-neutral-50 dark:hover:bg-white/5">
              <input type="radio" name="exitDebt" className="mt-1"
                checked={exitPartial} onChange={() => setExitPartial(true)} />
              <span className="flex-1">
                <span className="block text-[13px] font-medium">
                  Faqat o&apos;tgan darslar uchun
                </span>
                <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
                  {exitInfo.settlement.usedLessons}/{exitInfo.settlement.totalLessons}{" "}dars
                  {exitInfo.settlement.attended !== null && (
                    <>{" "}· {exitInfo.settlement.attended}{" "}tasiga kelgan</>
                  )}
                </span>
              </span>
            </label>

            {exitPartial && (
              <div className="pl-7 mt-1">
                <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
                  O&apos;quvchi qancha to&apos;lasin
                </label>
                <input value={exitKeep} inputMode="numeric"
                  onChange={(e) => setExitKeep(e.target.value.replace(/[^\d\s]/g, ""))}
                  className="w-full h-9 px-3 rounded-lg text-[13px] bg-white dark:bg-neutral-900
                    border border-neutral-200 dark:border-white/10" />
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
                  {formatNumber(Math.max(exitInfo.settlement.charged
                    - (Number(exitKeep.replace(/\s/g, "")) || 0), 0))}
                  {" "}so&apos;m kechiriladi
                </p>
                <p className="text-[11px] text-neutral-400 mt-1">
                  Kamaytirish kerak bo&apos;lsa chegirmadan foydalaning.
                </p>
              </div>
            )}
          </div>
        )}

        {exitErr && (
          <div className="mb-3 flex items-start gap-2 rounded-xl bg-red-50 dark:bg-red-900/20
            border border-red-200 dark:border-red-900/40 px-3 py-2.5">
            <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
            <p className="text-[12px] font-medium text-red-600 dark:text-red-400">{exitErr}</p>
          </div>
        )}

        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/40 rounded-xl px-4 py-3">
          <p className="text-[13px] text-red-700 dark:text-red-400">
            <strong>{student.name}</strong> <strong>{exitTarget?.group?.name}</strong> guruhidan chiqariladi.
          </p>
          {(() => {
            const others = activeSgs.filter((g: any) => g.id !== exitTarget?.id);
            return others.length > 0 ? (
              <p className="text-[12px] text-red-600/80 dark:text-red-400/80 mt-1.5">
                Qolgan {others.length} ta guruhi ({others.map((g: any) => g.group?.name).join(", ")})
                saqlanadi — o&apos;quvchi faol bo&apos;lib qoladi.
              </p>
            ) : (
              <p className="text-[12px] text-red-600/80 dark:text-red-400/80 mt-1.5">
                Bu uning yagona guruhi — o&apos;quvchi nofaol holatga o&apos;tkaziladi.
              </p>
            );
          })()}
        </div>
      </Modal>

      {/* "Ketgan" — qaytarib bo'lmaydigan amal: o'quvchi BARCHA guruhlaridan
          chiqariladi va belgini olib tashlash ularni QAYTARMAYDI. Shuning
          uchun tasdiq oynasi va aniq ogohlantirish. */}
      <Modal
        open={confirmArchive}
        onClose={() => setConfirmArchive(false)}
        title="Ketgan deb belgilansinmi?"
        subtitle={student.name}
        footer={
          <>
            <Button onClick={() => setArchived(true)}
              disabled={archiving || previewLoading || qismanNotogri}
              className="flex-1 h-9 bg-red-600 hover:bg-red-700 text-white text-[13px]">
              {archiving ? "Belgilanmoqda..." : "Ha, ketgan"}
            </Button>
            <Button variant="outline" className="h-9 px-4 text-[13px]"
              onClick={() => setConfirmArchive(false)}>Bekor</Button>
          </>
        }>
        <p className="text-[13px] text-neutral-600 dark:text-neutral-300">
          O&apos;quvchi ro&apos;yxatda &quot;Ketgan&quot; bo&apos;lib qoladi
          {activeSgs.length > 0 && (
            <> va <b>{activeSgs.length} ta guruhdan</b> chiqariladi</>
          )}. Analitikada boshqa sanalmaydi.
        </p>

        {/* QARZ BO'YICHA QAROR.
            Qarzi yo'q o'quvchida umuman ko'rsatilmaydi — tanlaydigan
            narsa yo'q va uchta tugma faqat chalkashtirardi. */}
        {previewLoading && (
          <p className="text-[12px] text-neutral-400 mt-3">Hisob tekshirilmoqda...</p>
        )}
        {!previewLoading && preview && preview.debt > 0 && (
          <div className="mt-3 rounded-xl border border-white/60 dark:border-white/10 p-3">
            <div className="flex items-center justify-between text-[13px] mb-2">
              <span className="text-neutral-500 dark:text-neutral-400">Qarzi</span>
              <b className="text-red-600 dark:text-red-400">
                {formatNumber(preview.debt)}{" "}so&apos;m
              </b>
            </div>

            {([
              ["QOLSIN",      "Qarzi qolsin",                  `${formatNumber(preview.debt)} so'm qarzdor bo'lib qoladi`],
              ["QISMAN",      "Faqat qatnashgan darslar uchun", "Summani kiritasiz, qolgani kechiriladi"],
              ["KECHIRILSIN", "Butunlay kechirilsin",           "Hisobi 0 ga tushadi"],
            ] as const).map(([qiymat, sarlavha, izoh]) => (
              <label key={qiymat}
                className={`flex items-start gap-2.5 p-2 rounded-lg cursor-pointer transition-colors
                  ${debtAction === qiymat
                    ? "bg-neutral-100 dark:bg-white/10"
                    : "hover:bg-neutral-50 dark:hover:bg-white/5"}`}>
                <input type="radio" name="debtAction" className="mt-1"
                  checked={debtAction === qiymat}
                  onChange={() => setDebtAction(qiymat)} />
                <span className="flex-1">
                  <span className="block text-[13px] font-medium">{sarlavha}</span>
                  <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">{izoh}</span>
                </span>
              </label>
            ))}

            {debtAction === "QISMAN" && (
              <div className="mt-2 pl-7">
                {/* Har guruh bo'yicha hisob — admin taklif qayerdan
                    chiqqanini ko'rib turishi kerak, aks holda raqamga
                    ishonmaydi. */}
                {preview.settlement.items.map((it, i) => (
                  <p key={i} className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {it.groupName}: {it.suggested !== null
                      ? <>{it.attended}/{it.totalLessons} dars → <b>{formatNumber(it.suggested)}</b></>
                      : <span className="text-amber-600 dark:text-amber-400">{it.reason}</span>}
                  </p>
                ))}
                <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mt-2 mb-1">
                  O&apos;quvchi qancha to&apos;lasin
                </label>
                <input
                  value={keepAmount}
                  onChange={(e) => setKeepAmount(e.target.value.replace(/[^\d\s]/g, ""))}
                  inputMode="numeric" placeholder="0"
                  className="w-full h-9 px-3 rounded-lg text-[13px] bg-white dark:bg-neutral-900
                    border border-neutral-200 dark:border-white/10" />
                {qismanNotogri ? (
                  <p className="text-[11px] text-red-600 dark:text-red-400 mt-1">
                    Summa 0 dan {formatNumber(preview.debt)}{" "}gacha bo&apos;lishi kerak
                  </p>
                ) : (
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
                    {formatNumber(kechiriladi)}{" "}so&apos;m kechiriladi
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        {!previewLoading && preview && preview.credit > 0 && (
          <p className="text-[12px] text-amber-600 dark:text-amber-400 mt-3">
            Diqqat: hisobida <b>{formatNumber(preview.credit)} so&apos;m</b> ortiqcha
            pul bor. Uni qaytarish alohida hal qilinadi — bu oyna faqat qarz
            bilan ishlaydi.
          </p>
        )}
        <p className="text-[12px] text-amber-600 dark:text-amber-400 mt-2">
          Diqqat: keyinroq belgini olib tashlasangiz, guruhlar avtomatik
          qaytmaydi — ularni qayta biriktirish kerak bo&apos;ladi.
        </p>
        <p className="text-[12px] text-neutral-400 mt-2">
          To&apos;lovlar va davomat tarixi saqlanadi.
        </p>
        {/* Xato AYNAN shu yerda: modal ochiq qolgani uchun profil
            kartochkasidagi xabar ko'rinmasdi va tugma ishlamayotgandek
            tuyulardi. */}
        {archiveErr && (
          <p className="text-[12px] text-red-600 dark:text-red-400 mt-3">{archiveErr}</p>
        )}
      </Modal>

      {/* O'quvchi ma'lumotlarini tahrirlash — ism yonidagi "Tahrirlash" tugmasi */}
      <StudentFormModal
        open={showEdit}
        mode="edit"
        initial={student}
        onClose={() => setShowEdit(false)}
        onSaved={revalidateAll}
      />

      {/* Guruhga qo'shilgan sanani tuzatish */}
      <MembershipDateModal
        membershipId={dateModalId}
        open={!!dateModalId}
        onClose={() => setDateModalId(null)}
        onSaved={revalidateAll}
      />

      {/* Muzlatish (M7) */}
      <FreezeModal
        membership={freezeFor}
        open={!!freezeFor}
        canSeeMoney={canSeeMoney}
        onClose={() => setFreezeFor(null)}
        onSaved={revalidateAll}
      />

      {/* Guruhga qo'shish / almashtirish — bitta oyna, ikki rejim */}
      <Modal open={!!groupModal} onClose={() => { setGroupModal(null); setTransferGroupId(""); setTransferErr(""); }}
        title={groupModal?.sg ? "Guruh almashtirish" : "Guruhga qo'shish"}
        subtitle={groupModal?.sg
          ? `Hozir: ${groupModal.sg.group?.name}`
          : activeSgs.length > 0
            ? `Hozirgi ${activeSgs.length} ta guruhi saqlanadi`
            : "O'quvchi hali guruhga biriktirilmagan"}
        footer={
          <>
            <Button onClick={submitGroupModal} disabled={transferring || availableGroups.length === 0}
              data-tour={TOUR_TARGETS.studentEnrollSubmit}
              className="flex-1 h-9 bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 text-white text-[13px]">
              {transferring ? "Saqlanmoqda..." : groupModal?.sg ? "O'tkazish" : "Qo'shish"}
            </Button>
            <Button variant="outline" className="h-9 px-4 text-[13px]"
              onClick={() => { setGroupModal(null); setTransferGroupId(""); setTransferErr(""); }}>Bekor</Button>
          </>
        }>
        {availableGroups.length === 0 ? (
          <p className="text-[13px] text-neutral-500 dark:text-neutral-400 text-center py-4">
            Qo&apos;shish uchun boshqa guruh yo&apos;q — o&apos;quvchi mavjud guruhlarning hammasida.
          </p>
        ) : (
          <>
            <FormField label={groupModal?.sg ? "Yangi guruh" : "Guruh"} required
              error={transferErr.includes("guruh") || transferErr.includes("Guruh") ? transferErr : ""}>
              <select value={transferGroupId} onChange={e => { setTransferGroupId(e.target.value); setTransferErr(""); }}
                data-tour={TOUR_TARGETS.studentEnrollSelect}
                className="w-full h-10 px-3 text-[13px] rounded-xl border border-white/60 dark:border-white/10 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 outline-none">
                <option value="">Guruhni tanlang...</option>
                {/* To'lganlik ro'yxatda KO'RINADI — shunda ogohlantirish
                    kutilmagan bo'lib chiqmaydi va xodim bo'sh guruhni
                    darhol tanlay oladi. */}
                {availableGroups.map((g: any) => {
                  const bor = g._count?.students ?? 0;
                  const chek = g.maxStudents ?? 15;
                  return (
                    <option key={g.id} value={g.id}>
                      {g.name} — {g.course?.name} ({bor}/{chek}{bor >= chek ? ", to'lgan" : ""})
                    </option>
                  );
                })}
              </select>
            </FormField>
            {/* HOLAT TANLOVI — ro'yxatdagi ommaviy oyna bilan bir xil.
                Ilgari bu yerda tanlov yo'q edi va o'quvchi HAR DOIM darhol
                "Faol" bo'lib, kurs to'lovi yechilardi. */}
            {/* Almashtirishda holat tanlanmaydi: o'quvchi allaqachon
                o'qiyapti, u FAOL bo'lib ko'chadi. */}
            {!groupModal?.sg && (
            <FormField label="Qaysi holatda qo'shilsin" required>
              <div className="grid grid-cols-2 gap-2">
                {([
                  { v: "SINOV" as const, l: "Sinov darsi", d: "Pul yechilmaydi" },
                  { v: "FAOL"  as const, l: "Faol",        d: "Kurs to'lovi yechiladi" },
                ]).map(o => (
                  <button key={o.v} type="button" onClick={() => setEnrollAs(o.v)}
                    className={cn(
                      "px-3 py-2.5 rounded-xl border-2 text-left transition-all",
                      enrollAs === o.v
                        ? "border-indigo-600 bg-indigo-50 dark:bg-indigo-900/20 dark:border-indigo-400"
                        : "border-white/60 dark:border-white/10 hover:border-neutral-400",
                    )}>
                    <p className={cn("text-[13px] font-semibold",
                      enrollAs === o.v
                        ? "text-indigo-700 dark:text-indigo-300"
                        : "text-neutral-700 dark:text-neutral-300")}>
                      {o.l}
                    </p>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">{o.d}</p>
                  </button>
                ))}
              </div>
            </FormField>
            )}

            {/* QO'SHILGAN SANA — ilgari doim "bugun" edi va o'zgartirib
                bo'lmasdi. Markazlar ma'lumotni ko'pincha keyin kiritadi. */}
            <FormField label="Guruhga qo'shilgan sana"
              hint="Haqiqiy sanani kiriting — hisob shundan yuritiladi">
              <DatePicker value={enrollDate} max={todayStr()} onChange={setEnrollDate} />
            </FormField>

            {/* ESKI GURUHNING OCHIQ DAVRI — uch tanlov.
                "Ketgan" moduli bilan bir xil naqsh: sozlama emas, HAR
                o'tkazishda qaror. Raqamlar tanlashdan OLDIN ko'rinadi,
                aks holda uch tanlovning farqi faqat so'zda qolardi. */}
            {groupModal?.sg && canSeeMoney && hisoblanadi && (
              <FormField label="Eski guruhdagi ochiq davr">
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mb-2">
                  {hisob.periodStart}–{hisob.periodEnd}: {fmt(hisob.charged)} yozilgan.
                  {" "}Qo&apos;shilganidan beri {hisob.totalLessons}{" "}ta dars,
                  {" "}{hisob.usedLessons}{" "}tasi o&apos;tgan.
                </p>
                <div className="space-y-2">
                  {([
                    { v: "QOLSIN" as const, l: "To'liq qolsin",
                      d: `${fmt(hisob.charged)} eski guruhda qoladi — yangi guruh shu oy uchun yozmaydi` },
                    { v: "DARSLAR" as const, l: "O'tgan darslar uchun",
                      d: `${hisob.usedLessons}/${hisob.totalLessons} dars uchun ${fmt(hisob.suggested)} eski guruhda qoladi,`
                       + ` ${fmt(hisob.charged - hisob.suggested)} balansga o'tib yangi guruh to'lovini qoplaydi` },
                    { v: "KECHIRILSIN" as const, l: "Kechirilsin",
                      d: `${fmt(hisob.charged)} to'liq qaytariladi — faqat yangi guruh hisoblanadi` },
                  ]).map(o => (
                    <button key={o.v} type="button" onClick={() => setOldPeriod(o.v)}
                      className={cn(
                        "w-full px-3 py-2.5 rounded-xl border-2 text-left transition-all",
                        oldPeriod === o.v
                          ? "border-indigo-600 bg-indigo-50 dark:bg-indigo-900/20 dark:border-indigo-400"
                          : "border-white/60 dark:border-white/10 hover:border-neutral-400",
                      )}>
                      <p className={cn("text-[13px] font-semibold",
                        oldPeriod === o.v
                          ? "text-indigo-700 dark:text-indigo-300"
                          : "text-neutral-700 dark:text-neutral-300")}>
                        {o.l}
                      </p>
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">{o.d}</p>
                    </button>
                  ))}
                </div>
                {/* TO'LIQ KO'CHISH — sana orqaga surilsa bo'linish yo'q. */}
                {oldPeriod === "DARSLAR" && enrollDate
                  && enrollDate <= String(groupModal.sg.joinedAt ?? "").slice(0, 10) && (
                  <p className="text-[11px] text-blue-600 dark:text-blue-400 mt-2">
                    Sana o&apos;quvchi eski guruhga qo&apos;shilgan kundan oldin —
                    davr BO&apos;LINMAYDI: eski guruh to&apos;liq qaytaradi, yangi guruh
                    butun davrni yozadi.
                  </p>
                )}
              </FormField>
            )}

            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/40 rounded-xl px-4 py-3">
              <p className="text-[12px] text-amber-700 dark:text-amber-400">
                {groupModal?.sg
                  ? <><strong>{groupModal.sg.group?.name}</strong> dan chiqarilib, tanlangan guruhga qo&apos;shiladi.</>
                  : <>Mavjud guruhlariga <strong>qo&apos;shimcha</strong> qilib biriktiriladi (hech qaysisidan chiqarilmaydi).</>}
                {groupModal?.sg
                  ? " Shu oy uchun allaqachon hisoblangan bo'lsa qayta yechilmaydi — yangi kurs qimmatroq bo'lsa faqat farqi yoziladi."
                  : enrollAs === "FAOL"
                    ? " Kurs to'lovi shu oy uchun balansdan yechiladi."
                    : " Sinov darsida pul yechilmaydi — keyin faollashtirasiz."}
              </p>
            </div>
          </>
        )}
        {transferErr && !transferErr.includes("guruh") && !transferErr.includes("Guruh") && (
          <div className="flex items-center gap-2 bg-red-50 dark:bg-red-900/20 border border-red-100 rounded-xl px-3 py-2.5">
            <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
            <p className="text-[12px] font-medium text-red-600 dark:text-red-400">{transferErr}</p>
          </div>
        )}
      </Modal>

      {/* GURUH TO'LGAN — uch tanlov.
          Kartochkadagi "13/12" raqami tizim chegaradan oshganini
          BILGANINI ko'rsatardi, lekin qo'shish paytida hech narsa
          demasdi. Endi so'raydi va uchala yo'l ham ochiq qoladi:
          baribir qo'shish, boshqa guruh tanlash, yoki xonani
          almashtirishga o'tish. */}
      <Modal open={!!sigimOgoh} onClose={() => setSigimOgoh(null)}
        title="Guruh to'lgan"
        subtitle={sigimOgoh ? sigimOgoh.groupName : ""}
        footer={
          <Button variant="outline" className="h-9 px-4 text-[13px] ml-auto"
            onClick={() => setSigimOgoh(null)}>Bekor</Button>
        }>
        <div className="space-y-3">
          <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-xl
            bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="text-[12.5px] text-amber-800 dark:text-amber-300">
              Bu guruh <span className="font-bold">{sigimOgoh?.max}</span> kishiga
              mo&apos;ljallangan, hozir <span className="font-bold">{sigimOgoh?.cnt}</span> ta
              o&apos;quvchi bor. Davom ettirasizmi?
            </p>
          </div>

          <div className="space-y-2">
            {/* HA — hozirgidek qolaveradi, o'quvchi ortiqcha bo'lib qo'shiladi. */}
            <button type="button" disabled={transferring}
              onClick={() => { setSigimOgoh(null); void afterSigim(); }}
              className="w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors
                border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-900/20
                hover:bg-indigo-100 dark:hover:bg-indigo-900/40 disabled:opacity-50">
              <p className="text-[13px] font-semibold text-indigo-700 dark:text-indigo-300">
                {transferring ? "Saqlanmoqda..." : "Ha, davom etish"}
              </p>
              <p className="text-[11px] text-indigo-600/80 dark:text-indigo-400/80 mt-0.5">
                O&apos;quvchi chegaradan ortiq bo&apos;lib qo&apos;shiladi
              </p>
            </button>

            {/* YO'Q — guruh tanlash oynasiga QAYTARADI. Tanlangan guruh
                tozalanadi, aks holda xodim yana o'sha to'lgan guruh
                tanlangan holatni ko'rardi. */}
            <button type="button"
              onClick={() => { setSigimOgoh(null); setTransferGroupId(""); setTransferErr(""); }}
              className="w-full text-left px-3.5 py-2.5 rounded-xl border transition-colors
                border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50
                dark:hover:bg-neutral-800">
              <p className="text-[13px] font-semibold text-neutral-800 dark:text-neutral-200">
                Yo&apos;q, boshqa guruhga qo&apos;shish
              </p>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                Guruh tanlash oynasiga qaytadi
              </p>
            </button>

            {/* XONANI ALMASHTIRISH — guruh formasini ochib beradi.
                Forma guruhlar sahifasining ichki holati, shuning uchun
                manzil orqali ochiladi (`?edit=<id>`). */}
            <Link href={`/groups?edit=${sigimOgoh?.groupId ?? ""}`}
              onClick={() => { setSigimOgoh(null); setGroupModal(null); }}
              className="block px-3.5 py-2.5 rounded-xl border transition-colors
                border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50
                dark:hover:bg-neutral-800">
              <p className="text-[13px] font-semibold text-neutral-800 dark:text-neutral-200">
                Xonani almashtirish
              </p>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                Guruh sozlamasi ochiladi — xona va o&apos;rin sonini o&apos;zgartirish
              </p>
            </Link>
          </div>
        </div>
      </Modal>

      {/* Guruh almashtirishda ESKI guruhdagi qarz — saqlansinmi, kechirilsinmi.
          Faqat shu guruhda haqiqiy qarz bo'lsa ochiladi (`submitGroupModal`da
          tekshiriladi); qarzsiz almashtirish hozirgidek to'g'ridan-to'g'ri o'tadi. */}
      <Modal open={!!transferDebtChoice} onClose={() => setTransferDebtChoice(null)}
        title="Eski guruhdagi qarz"
        subtitle={transferDebtChoice?.groupName}
        footer={
          <>
            <Button variant="outline" disabled={transferring}
              className="flex-1 h-9 text-[13px]"
              onClick={() => runTransfer(transferDebtChoice?.replacing, false)}>
              {transferring ? "Saqlanmoqda..." : "Saqlab qolish"}
            </Button>
            <Button disabled={transferring}
              className="flex-1 h-9 bg-amber-600 hover:bg-amber-700 text-white text-[13px]"
              onClick={() => runTransfer(transferDebtChoice?.replacing, true)}>
              {transferring ? "Saqlanmoqda..." : "Kechirish"}
            </Button>
          </>
        }>
        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/40 rounded-xl px-4 py-3">
          <p className="text-[13px] text-amber-700 dark:text-amber-400">
            <strong>{transferDebtChoice?.groupName}</strong> guruhida hali{" "}
            <strong>{transferDebtChoice ? fmt(transferDebtChoice.debt) : ""}</strong> qarz bor.
          </p>
          <p className="text-[12px] text-amber-600/80 dark:text-amber-400/80 mt-1.5">
            <strong>Saqlab qolish</strong>{" "}— qarz eski guruhda qolaveradi, o&apos;zgarish yo&apos;q (standart).
            <br />
            <strong>Kechirish</strong>{" "}— shu summa o&apos;quvchi balansiga qaytariladi, eski guruh qarzsiz bo&apos;ladi.
          </p>
        </div>
        {transferErr && (
          <div className="flex items-center gap-2 bg-red-50 dark:bg-red-900/20 border border-red-100 rounded-xl px-3 py-2.5 mt-3">
            <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
            <p className="text-[12px] font-medium text-red-600 dark:text-red-400">{transferErr}</p>
          </div>
        )}
      </Modal>

      {/* Tepada ixcham sarlavha kartasi: kim, holati, telefonlar. */}
      <div className="px-5 pt-5">
        <StudentHero
          name={student.name} avatar={student.avatar}
          statusLabel={enroll?.label} statusCls={enroll?.cls}
          phone={student.phone} extraPhone={student.extraPhone} parentPhone={student.parentPhone} parentName={student.parentName}
          joined={formatUzDate(student.joinedAt ?? student.createdAt)}
          onEdit={canManageGroups ? () => setShowEdit(true) : undefined}
          // To'lov tugmasi bu yerda YO'Q: tepa panelda ("To'lov qo'shish") va
          // "Hisob holati" kartasida bor — uchinchisi faqat takror bo'lardi.
          // PROFIL RASMI — bosilganda o'zgartiriladi. Bosqichma-bosqich
          // chiqarish: rasm yuklash hozircha faqat demo markazda.
          avatarEdit={canManageGroups && studentFilesOn ? (
            <>
              <input ref={avatarInputRef} type="file" accept="image/*" className="hidden"
                onChange={e => uploadAvatar(e.target.files?.[0])} />
              <button onClick={() => avatarInputRef.current?.click()} disabled={avatarUploading}
                title="Rasmni o'zgartirish"
                className="absolute inset-0 rounded-2xl bg-black/50 opacity-0 group-hover:opacity-100
                  flex items-center justify-center transition-opacity disabled:opacity-100">
                <Camera className="w-4 h-4 text-white" />
              </button>
            </>
          ) : undefined}
          // TAVSIYA QILGAN — kim orqali kelgani. `referralCode`
          // (gamifikatsiya kartasida) bu o'quvchining O'ZINI tavsiya qilish
          // kodi — bu esa TESKARI: uni kim taklif qilgani.
          meta={student.referredBy && (
            <Link href={`/students/${student.referredBy.id}`}
              className="flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
              <UserPlus2 className="w-3 h-3" />
              {student.referredBy.name} orqali keldi
            </Link>
          )}
          // "Ketgan" holati ATAYLAB belgilanadi — avval u guruhi yo'qligidan
          // chiqarilar va yangi o'quvchi ham ketgan bo'lib ko'rinardi.
          actions={canManageGroups && (
            student.archivedAt ? (
              <button onClick={unarchiveStudent} disabled={archiving}
                className="flex h-9 items-center gap-1.5 rounded-xl bg-green-600 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-green-700 disabled:opacity-60">
                <UserCheck className="w-3.5 h-3.5" />
                {archiving ? "..." : "Ketgan belgisini olib tashlash"}
              </button>
            ) : (
              <button onClick={openArchive} disabled={archiving}
                className="flex h-9 items-center gap-1.5 rounded-xl glass-soft px-3 text-[13px] font-medium text-neutral-500 transition-colors hover:text-red-600 dark:text-neutral-400 dark:hover:text-red-400 disabled:opacity-60">
                <UserRoundX className="w-3.5 h-3.5" />
                {archiving ? "..." : "Ketgan deb belgilash"}
              </button>
            )
          )}
        />
        {avatarErr && <p className="mt-2 text-[11.5px] text-red-600 dark:text-red-400">{avatarErr}</p>}
        {archiveErr && !confirmArchive && <p className="mt-2 text-[12px] text-red-600 dark:text-red-400">{archiveErr}</p>}
      </div>
      <div className="p-5 gap-5 flex flex-col">
        {/* "MA'LUMOT" TABINING ICHI (egasi, 2026-10-05). DOMda tablardan oldin
            turadi, ekranda esa keyin (`order-2`); boshqa tabda yashirin.
              UCHTA BIR XIL blok: izohlar, vazifalar, fayllar. Eni teng
              (`grid-cols-3`), balandligi ham teng (`BLOK`); ichidagi ro'yxat
              sig'masa blokning O'ZIDA aylanadi — biri uzayib qatorni buzmaydi.
              768–1023px: ikki ustun (fayllar ostida to'liq enda), telefonda bitta. */}
        <div className={tab === "profil"
          ? cn(TAB_IN, "order-2 grid grid-cols-1 gap-4 items-start [&>*]:min-w-0 md:grid-cols-2 lg:grid-cols-3")
          : "hidden"}>
          {/* IZOH — profil bilan Moliya orasida.
              Maydon allaqachon bor edi, lekin bu sahifada hech qayerda
              ko'rinmasdi: o'qish ham, yozish ham faqat "Tahrirlash"
              oynasini ochib formani aylanib chiqish orqali mumkin edi. */}
          {/* Bir nechta izoh, har biri muallifi va vaqti bilan. */}
          <StudentNotes
            className={BLOK}
            studentId={student.id}
            canEdit={hasPerm(me?.permissions, "students.update")}
            onChanged={revalidateAll}
          />

          {/* VAZIFALAR — follow-up ("3 kundan keyin qo'ng'iroq qilish").
              Izohdan farqi: bu muddatli VAZIFA (nomi ham shu — "Eslatma"
              "Izoh" bilan juda yaqin turardi, egasining talabi, 2026-09-30).
              Bosqichma-bosqich chiqarish — hozircha faqat demo markazda. */}
          {remindersOn && canReminders && (
            <StudentReminders className={BLOK} studentId={student.id} canEdit={canAddReminder} />
          )}

          {/* FAYLLAR — alohida tab emas, "Ma'lumot" ichidagi uchinchi blok. */}
          {studentFilesOn && canSeeDocs && (
            <div className={cn(BLOK, "min-w-0 md:col-span-2 lg:col-span-1 [&>*]:h-full [&>*]:overflow-y-auto")}>
              <StudentDocumentsSection studentId={student.id} canUpload={canManageDocs} />
            </div>
          )}
        </div>

        {/* TABLAR — bir vaqtda faqat bittasining ichi ko'rinadi. */}
        <div className="min-w-0 space-y-4">
          {/* Tanlangan tabning foni bitta element — tabdan tabga sirpanadi
              (`TabGlide`); kontent esa yengil ko'tarilib ochiladi (`TabPanel`). */}
          <nav className="overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabGlide watch={tab} className="flex w-max items-center gap-1">
            {tablar.map(t => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button key={t.id} onClick={() => tabniOch(t.id)}
                  data-tab-active={active} aria-pressed={active}
                  className={tabCls(active)}>
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </TabGlide>
          </nav>

          <TabPanel k={tab} className="space-y-4">

          {tab === "umumiy" && (
            <StudentOverview
              balance={student.balance ?? 0}
              canSeeMoney={canSeeMoney} canSeeAttendance={canSeeAttendance}
              groups={activeSgs} attendance={student.attendance ?? []}
              attended={attended} total={total} rate={rate}
              payments={student.payments ?? []}
              notes={
                <StudentNotes
                  studentId={student.id}
                  canEdit={hasPerm(me?.permissions, "students.update")}
                  limit={3} onMore={() => tabniOch("profil")}
                  onChanged={revalidateAll}
                />
              }
              paymentGroup={tolovGuruhi}
              onPay={() => { setPayErr(""); setShowPayModal(true); }}
              onTab={tabniOch}
            />
          )}

          {/* MOLIYA — joylashuv `StudentFinance` da (uch variant, tanlash uchun).
              Hisob-kitob bloklari shu yerda yig'ilib, tayyor bo'lak sifatida
              beriladi: mantiq va oynalar o'zgarmagan, faqat tartib boshqa. */}
          {tab === "moliya" && canSeeMoney && (
            <StudentFinance
              balance={student.balance ?? 0}
              nextDue={activeSgs.map((sg: any) => sg.schedule?.nextDue).filter(Boolean).sort()[0] ?? null}
              payments={student.payments ?? []}
              covered={chegirmaQoplagan}
              discounts={recentDiscounts}
              groupName={(id) => (id ? groupNameById.get(id) ?? "O'chirilgan guruh" : "Umumiy")}
              paymentGroup={tolovGuruhi}
              onPay={() => { setPayErr(""); setShowPayModal(true); }}
              // CHEGIRMA TUGMALARI — "Chegirmalar" ichki bo'limida turadi
              // (ilgari tepada, "To'lov" yonida ham bor edi — bir narsa ikki joyda).
              // Bir martalik chegirma MAVJUD qarzni kamaytiradi; sozlamalardagi
              // qoida esa faqat kelajakka ta'sir qiladi.
              onCancelDiscount={hasPerm(me?.permissions, "discounts.manage") ? async (c) => {
                const res = await fetch(`/api/discounts/one-time/${c.id}/cancel`, { method: "POST" });
                const j = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(j?.error ?? "Bekor qilib bo'lmadi");
                await mutate(`/api/students/${student.id}`);
              } : undefined}
              discountActions={hasPerm(me?.permissions, "discounts.manage") ? (<>
                  <OneTimeDiscount
                    studentId={student.id}
                    studentName={student.name}
                    balance={student.balance ?? 0}
                    // Qarzi qolgan oylar — "qaysi oy uchun" tanlovi.
                    months={Object.entries((student as { groupLedger?: { months?: Record<string, { open?: { month: string | null; left: number }[] }> } }).groupLedger?.months ?? {})
                      .flatMap(([gid, g]) => (g.open ?? [])
                        .filter((o) => o.month && o.left > 0)
                        .map((o) => ({ groupId: gid, month: o.month as string, left: o.left })))}
                    // Faol a'zoliklar + har birining qarzi. Ikkitadan
                    // ko'p bo'lsa oynada guruh tanlovi chiqadi.
                    groups={activeSgs.map((sg: any) => ({
                      groupId: sg.groupId,
                      name: sg.group?.name ?? "Guruh",
                      debt: Math.max(0, (student as any)?.groupLedger?.rows
                        ?.find((r: any) => r.groupId === sg.groupId)?.debt ?? 0),
                    }))}
                    onDone={() => mutate(`/api/students/${student.id}`)}
                  />
                  {/* Doimiy chegirma — sozlamalardagi qoida, lekin kartochkadan
                      (ijtimoiy holat uchun; bir martalik har oy qaytarilmasin). */}
                  <PermanentDiscount
                    studentId={student.id}
                    studentName={student.name}
                    groups={activeSgs.map((sg) => ({ groupId: sg.groupId, name: sg.group?.name ?? "Guruh" }))}
                    onDone={() => mutate(`/api/students/${student.id}`)}
                  />
                </>) : null}
              actions={<>
                {/* TO'LOV + o'q: qaytarish va qarzdorlikka kiritish (2026-09-24). */}
                <PayActions
                  studentId={student.id}
                  studentName={student.name}
                  balance={student.balance ?? 0}
                  groups={pulGuruhlari}
                  canAdjust={hasPerm(me?.permissions, "payments.update")}
                  onPay={() => { setPayErr(""); setShowPayModal(true); }}
                  onDone={() => mutate(`/api/students/${student.id}`)}
                />
              </>}
              breakdown={<>
                {/* Qaysi guruhga qancha qarz — umumiy raqam o'z-o'zicha
                    "qayerga?" degan savolni ochiq qoldiradi. */}
                <GroupDebtBreakdown
                  ledger={(student as any).groupLedger}
                  balance={student.balance ?? 0}
                  fmt={fmt}
                />
                {/* BALANS NIMADAN IBORAT — qator-qator, pastda jami.
                    Guruh bo'yicha taqsimot bitta guruhli o'quvchida
                    o'zini umuman ko'rsatmaydi, ya'ni u yerda kartochka
                    bo'm-bo'sh qolardi va "−300 000 qayerdan?" degan
                    savol javobsiz edi. */}
                <BalanceBreakdown
                  charges={student.charges ?? []}
                  payments={student.payments ?? []}
                  balance={student.balance ?? 0}
                  fmt={fmt}
                  groupName={(id) => (id ? groupNameById.get(id) ?? "O'chirilgan guruh" : "Umumiy")}
                />
              </>}
              // BALANS DINAMIKASI — charges+payments'dan hisoblanadi, alohida
              // so'rov kerak emas. 2 nuqtadan kam bo'lsa o'zi chizilmaydi.
              chart={<BalanceTrendChart charges={student.charges ?? []} payments={student.payments ?? []} fmt={fmt} />}
              // QO'SHIMCHA TO'LOVLAR — to'lovlar ro'yxatiga qo'shilmaydi: bu pul
              // kurs qarziga tegmaydi va aralashtirilsa qarz to'lovi deb o'qilardi.
              materials={<StudentMaterials studentId={student.id} fmt={fmt} />}
              paymentActions={(p: any) => (<>
                {p.amount > 0 && (
                  <button onClick={() => setReceiptId(p.id)} title="Chek"
                    className="w-7 h-7 flex items-center justify-center rounded-lg
                      text-neutral-400 hover:text-indigo-600 hover:bg-indigo-50
                      dark:hover:bg-indigo-950/30 transition-colors">
                    <Printer className="w-3.5 h-3.5" />
                  </button>
                )}
                {hasPerm(me?.permissions, "payments.update") && (
                  <PaymentEdit
                    payment={p}
                    onDone={() => mutate(`/api/students/${student.id}`)}
                  />
                )}
              </>)}
            />
          )}

          {tab === "guruhlar" && (
          <div className="space-y-4">
          {/* Guruhlar — har biri mustaqil kartochka, o'z amallari bilan.
              Ilgari bu yerda bitta "Guruh almashtirish" va bitta "Chiqarish"
              tugmasi bo'lib, ikkalasi ham HAR DOIM birinchi guruhga tegardi:
              ikki fanga qatnashadigan o'quvchining ikkinchi guruhini boshqarish
              mumkin emas edi. */}
          <div className="glass-panel border border-white/60 dark:border-white/10 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                {activeSgs.length > 1 ? `Guruhlari (${activeSgs.length})` : "Guruh"}
              </h3>
              {canManageGroups && availableGroups.length > 0 && (
                <button data-tour={TOUR_TARGETS.studentEnrollBtn}
                  onClick={() => { setTransferGroupId(""); setTransferErr(""); setGroupModal({ sg: null }); }}
                  className="flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
                  <Plus className="w-3 h-3" />{" "}Guruhga qo&apos;shish
                </button>
              )}
            </div>

            {activeSgs.length === 0 ? (
              <div className="space-y-2.5 py-2">
                <p className="text-[13px] text-neutral-400">Guruhga biriktirilmagan</p>
                {canManageGroups && (
                  <button data-tour={TOUR_TARGETS.studentEnrollBtn}
                    onClick={() => { setTransferGroupId(""); setTransferErr(""); setGroupModal({ sg: null }); }}
                    className="flex items-center gap-1.5 text-[12px] px-3 py-2 rounded-lg font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors">
                    <Plus className="w-3.5 h-3.5" />{" "}Guruhga qo&apos;shish
                  </button>
                )}
              </div>
            ) : (
              /* Bir ustunda TO'LIQ KENGLIKDA — `sm:grid-cols-2` bilan ikki
                 yoki uch guruh bo'lgan o'quvchida kartochkalar juda tor
                 bo'lib, muzlatish/rejim bloklari bir-birining ustiga
                 siqilib chiqardi. Keng ekranda ham ikki ustun endi FAQAT
                 `xl` dan boshlab — har kartochka o'qish uchun yetarli joy
                 oladi. */
              <div className="grid xl:grid-cols-2 gap-3 items-start">
                {/* TUGAGAN GURUH — oxirida, kulrang, amallarsiz (Doniyorjon,
                    2026-11-20). Guruhning o'zi ochiladi: davomat, to'lov va
                    tarix o'sha yerda saqlanib turadi. */}
                {[...activeSgs]
                  .sort((a: { group?: { status?: string } }, b: { group?: { status?: string } }) =>
                    Number(a.group?.status === "COMPLETED") - Number(b.group?.status === "COMPLETED"))
                  .map((sg: any) => {
                  const g = sg.group;
                  const t = g?.teacher?.user;
                  const tugagan = g?.status === "COMPLETED";
                  const isTrial = !tugagan && sg.enrollmentStatus === "SINOV";
                  // MUZLATILGAN — kartochka ko'k, belgi to'q (Doniyorjon, 2026-09-22:
                  // "sal bilinarli bo'lsin"). Holat FAOL bo'lib qolaveradi.
                  const muz = activeFreeze(sg.freezes as FreezeLike[] | undefined);
                  return (
                    <div key={sg.id}
                      className={cn("rounded-xl border p-4 space-y-2.5",
                        tugagan
                          ? "border-neutral-200 dark:border-neutral-700 bg-neutral-100/70 dark:bg-neutral-800/40 opacity-80"
                          : muz
                          ? "border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-900/20"
                          : isTrial
                            ? "border-amber-200 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-900/10"
                            : "border-white/60 dark:border-white/10 glass-soft")}>
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/groups/${g.id}`}
                          className="text-[13px] font-bold text-blue-600 hover:underline leading-tight">
                          {g.name}
                        </Link>
                        {tugagan ? (
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0 bg-neutral-200 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300">
                            Tugagan{g.endDate ? ` · ${formatUzDate(g.endDate)}` : ""}
                          </span>
                        ) : muz ? (
                          <span title={freezeUntilLabel(muz)}
                            className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0 bg-sky-600 text-white dark:bg-sky-500">
                            <Snowflake className="w-2.5 h-2.5" /> Muzlatilgan
                          </span>
                        ) : (
                          <span className={cn("text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0",
                            ENROLL_CFG[sg.enrollmentStatus]?.cls ?? "bg-neutral-100 text-neutral-500")}>
                            {ENROLL_CFG[sg.enrollmentStatus]?.label ?? sg.enrollmentStatus}
                          </span>
                        )}
                      </div>

                      <p className="text-[12px] text-neutral-500">{g.course?.name}</p>

                      {/* QO'SHILGAN SANA — foydalanuvchi kiritgan sana shu
                          yerda ko'rinadi. Ilgari u hech qayerda
                          ko'rsatilmasdi va to'g'ri saqlanganini bilib
                          bo'lmasdi. */}
                      {sg.joinedAt && (
                        <div className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                          <CalendarDays className="w-3 h-3 shrink-0" />
                          <span>{formatUzDate(sg.joinedAt)} dan</span>
                          {canManageGroups && !tugagan && (
                            // Sanani KEYIN ham tuzatish mumkin: ma'lumot
                            // ko'pincha kechikib kiritiladi va hamma
                            // a'zolikda kiritilgan kun turib qoladi.
                            <button onClick={() => setDateModalId(sg.id)}
                              className="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold">
                              o&apos;zgartirish
                            </button>
                          )}
                        </div>
                      )}

                      {t && (
                        <div className="flex items-center gap-2">
                          <div className="w-5 h-5 rounded-md bg-gradient-to-br from-purple-400 to-pink-400 flex items-center justify-center text-white text-[9px] font-bold">
                            {t.name[0]}
                          </div>
                          <Link href={`/teachers/${g.teacher?.id}`}
                            className="text-[12px] text-neutral-600 dark:text-neutral-300 hover:text-blue-600 transition-colors truncate">
                            {t.name}
                          </Link>
                        </div>
                      )}

                      <p className="text-[11px] text-neutral-400">
                        {g.scheduleDays?.join(", ").toUpperCase()} · {g.startTime}–{g.endTime}
                      </p>

                      {/* TO'LOV JADVALI — bu ma'lumot dvigatelda bor edi,
                          lekin hech qayerda ko'rinmasdi. Prodda oqibati:
                          BePro markazining rejimi INDIVIDUAL, 89 ta
                          a'zolikdan 88 tasi esa OYLIK_KALENDAR da
                          muzlatilgan — markaz buni bilmay yurgan. */}
                      {sg.schedule && (
                        <div className="rounded-lg bg-neutral-50 dark:bg-white/5 px-2.5 py-2 space-y-0.5">
                          <p className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-200">
                            {sg.schedule.rule}
                          </p>
                          <p className="text-[10px] text-neutral-400">
                            {MODE_LABEL[sg.schedule.mode] ?? sg.schedule.mode}
                            {sg.schedule.nextDue && <>{" "}· keyingi: {formatUzDate(sg.schedule.nextDue)}</>}
                          </p>
                          {/* NARX — "bu guruh qancha turadi?" degan savolga
                              javob kartochkada yo'q edi, kursni alohida
                              ochish kerak bo'lardi. Rejim aniq ma'lum
                              (`schedule.mode` — a'zolik→guruh→kurs→markaz),
                              shuning uchun yorlig'i ham to'g'ri chiqadi.
                              Pul ko'rish huquqi yo'q xodimga ko'rsatilmaydi. */}
                          {canSeeMoney && (() => {
                            const n = guruhNarxi(sg.schedule.mode, sg.group?.course, sg.priceOverride);
                            return n && (
                              <p className="text-[10px] text-neutral-500 dark:text-neutral-400">
                                {narxMatni(n)}
                                {n.kelishilgan && (
                                  <span className="text-indigo-500 dark:text-indigo-400">
                                    {" "}· kelishilgan narx
                                  </span>
                                )}
                              </p>
                            );
                          })()}
                          {/* NARX YOLG'ON GAPIRMASIN. Yuqoridagi qator kurs
                              narxini ko'rsatadi — chegirmani BILMAYDI. 100%
                              chegirmali o'quvchining kartochkasida "300 000
                              so'm / oylik" deb turardi, aslida u hech narsa
                              to'lamasdi. Raqam qayta HISOBLANMAYDI: aynan
                              yozilgan qarz qatoridan olinadi, shunda ekran
                              bilan jurnal bir-biridan ajralib keta olmaydi. */}
                          {canSeeMoney && (() => {
                            const ch = guruhChegirmasi(sg.groupId);
                            if (ch) {
                              return (
                                <p className="text-[10px] text-pink-600 dark:text-pink-400">
                                  Chegirma −{fmt(ch.discountAmount)}{ch.discountLabel ? ` (${ch.discountLabel})` : ""} · to&apos;lanadi: {fmt(Math.abs(ch.amount ?? 0))}
                                </p>
                              );
                            }
                            /* QARZDA CHEGIRMA YO'Q, lekin QOIDA BOR —
                               keyingi hisobda tushadi. Busiz admin chegirma
                               berib, o'quvchi kartochkasida hech qanday
                               o'zgarish ko'rmasdi va "ishlamadi" degan
                               xulosaga kelardi. */
                            const k = kelgusi(sg.groupId);
                            if (!k) return null;
                            return (
                              <p className="text-[10px] text-pink-600 dark:text-pink-400">
                                Keyingi hisobdan: −{fmt(k.amount)}
                                {k.label ? ` (${k.label})` : ""} · to&apos;lanadi: {fmt(k.netto)}
                              </p>
                            );
                          })()}
                          {sg.schedule.modeSource === "membership" && (
                            <p className="text-[10px] text-amber-600 dark:text-amber-400">
                              Bu o&apos;quvchiga alohida qotirilgan — markaz rejimi
                              o&apos;zgarsa ham o&apos;zgarmaydi.
                            </p>
                          )}
                        </div>
                      )}

                      {/* MUZLATISHLAR (M7) — oraliqda pul yechilmaydi. */}
                      {Array.isArray(sg.freezes) && sg.freezes.length > 0 && (
                        <div className="space-y-1">
                          {sg.freezes.map((f: any) => (
                            <div key={f.id} className="text-[11px] rounded-lg bg-sky-50 dark:bg-sky-900/20 text-sky-700 dark:text-sky-300 px-2 py-1 space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <Snowflake className="w-3 h-3 shrink-0" />
                                <span className="truncate">
                                  {formatUzDate(f.from)} – {f.to ? formatUzDate(f.to) : "ochiq"}{f.reason ? ` · ${f.reason}` : ""}
                                </span>
                                {canManageGroups && (
                                  <span className="ml-auto flex items-center gap-2 shrink-0">
                                    {!f.to && (
                                      <button onClick={() => endFreeze(sg.id, f.id)} disabled={unfreezing === f.id}
                                        title="O'quvchi bugundan qaytdi — muzlatish tugaydi"
                                        className="font-semibold hover:underline disabled:opacity-50">
                                        qaytdi
                                      </button>
                                    )}
                                    <button onClick={() => unfreeze(sg.id, f.id)} disabled={unfreezing === f.id}
                                      title="Go'yo muzlatilmagandek — qaytarilgan pul qayta yoziladi"
                                      className="font-semibold hover:underline disabled:opacity-50 opacity-70">
                                      bekor
                                    </button>
                                  </span>
                                )}
                              </div>
                              {/* HISOB-KITOB — sarflangan guruhda qoldi, qolgani balansda. */}
                              {canSeeMoney && f.keptAmount != null && (
                                <p className="text-[10px] text-sky-600/80 dark:text-sky-300/70 pl-[18px]">
                                  sarflangan {fmt(f.keptAmount)}
                                  {f.refundedAmount ? <> · balansga qaytdi {fmt(f.refundedAmount)}</> : null}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {isTrial && (
                        <button onClick={() => onActivateClick(sg)} disabled={activating === sg.id}
                          className="w-full flex items-center justify-center gap-1.5 h-8 rounded-lg text-[12px] font-semibold bg-green-600 hover:bg-green-700 text-white transition-colors disabled:opacity-60">
                          <UserCheck className="w-3.5 h-3.5" />
                          {activating === sg.id ? "Faollashtirilmoqda..." : "Faollashtirish"}
                        </button>
                      )}

                      {sg.plannedLeaveAt && (
                        <div className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 px-2.5 py-1.5">
                          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                            {formatUzDate(sg.plannedLeaveAt)}{" "}dan chiqadi
                          </span>
                          {canManageGroups && (
                            <button onClick={() => cancelPlannedLeave(sg.id)} disabled={planCancelling === sg.id}
                              className="text-[11px] font-semibold text-amber-800 dark:text-amber-200 hover:underline disabled:opacity-50">
                              {planCancelling === sg.id ? "..." : "Bekor qilish"}
                            </button>
                          )}
                        </div>
                      )}

                      {canManageGroups && !tugagan && (
                        <div className="flex gap-1.5 pt-0.5">
                          <button onClick={() => { setTransferGroupId(""); setTransferErr(""); setGroupModal({ sg }); }}
                            className="flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors">
                            <Shuffle className="w-3 h-3" /> Almashtirish
                          </button>
                          {!isTrial && (
                            <button onClick={() => setFreezeFor({ id: sg.id, groupName: g.name })}
                              className="flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg font-semibold text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-900/30 transition-colors">
                              <Snowflake className="w-3 h-3" /> Muzlatish
                            </button>
                          )}
                          <button onClick={() => openExit(sg)}
                            className="flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors">
                            <LogOut className="w-3 h-3" /> Chiqarish
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {ketganSgs.length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer select-none text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200">
                  Oldingi guruhlar ({ketganSgs.length})
                </summary>
                <div className="mt-2 space-y-1.5">
                  {ketganSgs.map((sg) => (
                    <div key={sg.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-neutral-50 dark:bg-white/5 px-3 py-2">
                      <div className="min-w-0">
                        <Link href={`/groups/${sg.group?.id}`}
                          className="text-[12px] font-semibold text-neutral-700 dark:text-neutral-200 hover:underline truncate block">
                          {sg.group?.name ?? "Guruh"}
                        </Link>
                        <p className="text-[11px] text-neutral-400">
                          {formatUzDate(sg.joinedAt)} – {sg.leftAt ? formatUzDate(sg.leftAt) : "…"}
                          {sg.group?.teacher?.user?.name ? ` · ${sg.group.teacher.user.name}` : ""}
                        </p>
                      </div>
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0 bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                        Ketgan
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            )}

            {groupActionErr && (
              <div className="flex items-center gap-2 mt-3 bg-red-50 dark:bg-red-900/20 border border-red-100 rounded-xl px-3 py-2">
                <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                <p className="text-[12px] font-medium text-red-600 dark:text-red-400">{groupActionErr}</p>
              </div>
            )}
          </div>

        {/* GURUH ALMASHTIRISH TARIXI.
            Ilgari bu ma'lumot faqat umumiy jurnal tasmasida yotardi:
            "qaysi guruhdan qaysi guruhga, qachon" degan savolni
            o'quvchi sahifasidan so'rab bo'lmasdi. */}
        {transfers.length > 0 && (
          <div className="glass-panel border border-white/60 dark:border-white/10 rounded-2xl p-5">
            <h3 className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-3">
              Guruh almashtirish tarixi
            </h3>
            <ul className="space-y-2.5">
              {transfers.map((t) => (
                <li key={t.id} className="flex items-start gap-2.5">
                  <Shuffle className="w-3.5 h-3.5 shrink-0 text-indigo-500 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] text-neutral-800 dark:text-neutral-200">
                      <span className="font-medium">{t.fromGroupName}</span>
                      {" → "}
                      <span className="font-medium">{t.toGroupName}</span>
                    </p>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      {formatUzDate(t.movedAt)}
                      {t.actorName ? ` · ${t.actorName}` : ""}
                    </p>
                    {/* PUL NATIJASI — "qachon o'tdi" o'z-o'zicha yarim javob;
                        markazning haqiqiy savoli "o'shanda pul qanday
                        bo'lindi". Eski yozuvlarda bu saqlanmagan. */}
                    {canSeeMoney && t.oldPeriod !== "QOLSIN" && (
                      <p className="text-[11px] text-neutral-600 dark:text-neutral-300 mt-0.5">
                        {t.oldPeriod === "KECHIRILSIN" ? "Eski davr kechirildi" : "O'tgan darslar bo'yicha"}
                        {t.keptAmount != null ? ` · qoldi ${fmt(t.keptAmount)}` : ""}
                        {t.refundedAmount ? ` · qaytarildi ${fmt(t.refundedAmount)}` : ""}
                        {t.chargedAmount ? ` · yangi guruhga ${fmt(t.chargedAmount)}` : ""}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
          </div>
          )}

          {tab === "davomat" && canSeeAttendance && (
          <div className="glass-panel border border-white/60 dark:border-white/10 rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-white/50 dark:border-white/10 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-neutral-400" />
              <h3 className="text-[13px] font-bold text-neutral-900 dark:text-neutral-100">Davomat tarixi</h3>
            </div>
            {/* STATISTIKA ro'yxat USTIDA: "nechta kelgan" degan savolga
                javob birinchi ko'rinsin, qatorlar esa tafsilot bo'lib
                qolsin. To'liq tarixdan hisoblanadi — pastdagi ro'yxat
                faqat oxirgi 30 qator. */}
            <AttendanceStats studentId={student.id} />
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800 max-h-80 overflow-y-auto">
              {student.attendance?.length === 0 && (
                <p className="text-[12px] text-neutral-400 p-4 text-center">Davomat yo'q</p>
              )}
              {student.attendance?.map((a: any) => {
                const cfg = ATTEND_CFG[a.status];
                return (
                  <div key={a.id} className="flex items-center justify-between px-5 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className={cn("w-2 h-2 rounded-full shrink-0", cfg?.dot ?? "bg-neutral-300")} />
                      <p className="text-[13px] text-neutral-700 dark:text-neutral-300">
                        {formatUzDate(a.date)}
                      </p>
                    </div>
                    <span className={cn("text-[11px] px-2 py-0.5 rounded-full font-semibold", cfg?.cls)}>
                      {cfg?.label ?? a.status}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {studentFilesOn && canSeeSms && tab === "sms" && <StudentSmsSection studentId={student.id} />}

          {/* `entity` — jurnaldagi NOM ("Student"), URL segmenti emas. Ilgari
              "students" yuborilardi va tab har doim bo'sh chiqardi. */}
          {canSeeHistory && tab === "tarix" && (
            <EntityHistorySection entity="Student" entityId={student.id}
              emptyHint="O'quvchi bilan bog'liq harakatlar (qo'shilishi, to'lovlar, guruh almashtirish...) shu yerda ko'rinadi." />
          )}

          {/* Gamifikatsiya — API allaqachon qaytarardi, lekin sahifa ko'rsatmasdi */}
          {tab === "gamifikatsiya" && showGamification && (
            <StudentPointsCard student={student} cfg={gamifCfg} />
          )}
          </TabPanel>
        </div>
      </div>
    </div>
  );
}

// ─── Gamifikatsiya kartasi ────────────────────────────────────────────────────

/**
 * O'quvchining ball holati.
 *
 * `GET /api/students/:id` javobida `xpTotal`, `coinBalance`, `streak`,
 * `referralCode` allaqachon bor edi — sahifa ularni umuman chizmasdi.
 * Gamifikatsiya markazda o'chiq bo'lsa blok ko'rsatilmaydi.
 */
function StudentPointsCard({ student, cfg }: { student: any; cfg: any }) {
  const { data: history } = useStudentPointHistory(cfg?.active ? student.id : undefined);

  if (!cfg?.active) return null;

  const level = levelFromXp(student.xpTotal ?? 0);

  return (
    <div className="glass-panel border border-white/60 dark:border-white/10 rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/50 dark:border-white/10">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-900/40 flex items-center justify-center">
            <Trophy className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <h3 className="text-[13px] font-bold text-neutral-900 dark:text-neutral-100">Gamifikatsiya</h3>
        </div>
        {student.referralCode && (
          <span className="text-[11px] font-black tracking-widest text-neutral-500 dark:text-neutral-400">
            {student.referralCode}
          </span>
        )}
      </div>

      <div className="p-4 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <PointStat value={`${level.level}`} label={level.name} cls="text-indigo-600 dark:text-indigo-400" />
          <PointStat value={String(student.xpTotal ?? 0)} label="Jami XP" cls="text-neutral-900 dark:text-neutral-100" />
          <PointStat value={`${cfg.coinIcon} ${student.coinBalance ?? 0}`} label={`${cfg.coinName} balansi`} cls="text-amber-600 dark:text-amber-400" />
          <PointStat value={String(student.streak ?? 0)} label="Ketma-ket dars" cls="text-orange-500" />
        </div>

        {level.nextXp != null && (
          <div>
            <div className="h-1.5 rounded-full bg-neutral-200/70 dark:bg-white/10 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500"
                style={{ width: `${level.progress}%` }} />
            </div>
            <p className="text-[11px] text-neutral-400 mt-1">
              Keyingi darajagacha {level.nextXp - (student.xpTotal ?? 0)} XP
            </p>
          </div>
        )}

        {(history ?? []).length > 0 && (
          <div className="pt-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-1.5">So&apos;nggi ballar</p>
            <div className="space-y-1">
              {(history ?? []).slice(0, 5).map(t => (
                <div key={t.id} className="flex items-center gap-2.5 text-[12px]">
                  <span className={cn("text-[10px] px-2 py-0.5 rounded-lg font-semibold shrink-0",
                    REASON_COLORS[t.reason] ?? "bg-neutral-100 text-neutral-600")}>
                    {REASON_LABELS[t.reason] ?? t.reason}
                  </span>
                  <span className="text-neutral-400 flex-1 truncate">{t.note}</span>
                  <span className="text-neutral-400 shrink-0">{formatUzDate(t.createdAt)}</span>
                  {t.coin !== 0 && (
                    <span className={cn("font-bold shrink-0 w-14 text-right",
                      t.coin > 0 ? "text-amber-600 dark:text-amber-400" : "text-red-500")}>
                      {t.coin > 0 ? "+" : ""}{t.coin} {cfg.coinIcon}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PointStat({ value, label, cls }: { value: string; label: string; cls: string }) {
  return (
    <div className="glass-soft rounded-xl p-3">
      <p className={cn("text-[16px] font-black leading-none", cls)}>{value}</p>
      <p className="text-[11px] text-neutral-400 mt-1 truncate">{label}</p>
    </div>
  );
}
