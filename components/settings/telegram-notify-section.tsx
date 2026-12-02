"use client";

import { useState, useSyncExternalStore } from "react";
import useSWR, { mutate } from "swr";
import { Send, Monitor, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { fetcher } from "@/lib/fetcher";
import { cn } from "@/lib/utils";
import {
  brauzerQollaydimi, brauzerYoqilgan, brauzerniYoq, brauzerniOchir,
} from "@/lib/browser-notify";

/**
 * TELEGRAM VA BRAUZER BILDIRISHNOMALARI (Doniyorjon, 2026-12-01):
 * yangi lid va belgilanmagan davomat haqida.
 *
 * Telegram — platforma boti orqali: xodim botda /start bosadi, bot unga
 * chat ID sini aytadi, xodim uni shu yerga qo'shadi. Guruh chatiga ham
 * bo'ladi (botni guruhga qo'shib /id yoziladi).
 */
type Org = { tgNotifyLeads?: boolean; tgNotifyAttendance?: boolean };
/** Xodim va unga qaysi Telegram xabari borishi — `GET /api/notifications/telegram-recipients`. */
type Oluvchi = {
  id: string; name: string; role: string; roleName: string | null;
  telegramChatId: string | null; lead: boolean; attendance: boolean; teacher: boolean;
};

const obunaYoq = () => () => {};

function Kalit({ on, onClick, disabled }: { on: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={on}
      className={cn("relative w-10 h-6 rounded-full transition-colors shrink-0 disabled:opacity-60",
        on ? "bg-green-500" : "bg-neutral-300 dark:bg-neutral-600")}>
      <span className={cn("absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform",
        on && "translate-x-4")} />
    </button>
  );
}

export function TelegramNotifySection({ canEdit }: { canEdit: boolean }) {
  const { data: org } = useSWR<Org>("/api/organization", fetcher);
  const { data: bot } = useSWR<{ username: string | null }>("/api/notifications/telegram-bot", fetcher);
  const { data: xodimlarXom, mutate: mutateXodimlar } =
    useSWR<Oluvchi[]>("/api/notifications/telegram-recipients", fetcher);
  const xodimlar = Array.isArray(xodimlarXom) ? xodimlarXom : [];
  const [tahrir, setTahrir] = useState<Record<string, string>>({});
  const [saqlanmoqda, setSaqlanmoqda] = useState(false);
  const [xato, setXato] = useState("");

  async function saqla(patch: Partial<Org>) {
    setSaqlanmoqda(true); setXato("");
    try {
      const res = await fetch("/api/organization", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setXato(d.error ?? "Saqlanmadi"); return false; }
      mutate("/api/organization");
      return true;
    } catch { setXato("Serverga ulanib bo'lmadi"); return false; }
    finally { setSaqlanmoqda(false); }
  }

  /** Xodimning chat ID sini saqlash (bo'sh — o'chirish). */
  async function xodimgaSaqla(userId: string) {
    const id = (tahrir[userId] ?? "").trim();
    if (id && !/^-?\d{4,20}$/.test(id)) { setXato("Chat ID faqat raqamlardan iborat bo'ladi"); return; }
    setSaqlanmoqda(true); setXato("");
    try {
      const res = await fetch(`/api/notifications/telegram-recipients/${userId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId: id || null }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setXato(d.error ?? "Saqlanmadi"); return; }
      setTahrir((p) => { const n = { ...p }; delete n[userId]; return n; });
      mutateXodimlar();
    } catch { setXato("Serverga ulanib bo'lmadi"); }
    finally { setSaqlanmoqda(false); }
  }

  // Brauzer — shu qurilmaning o'zida (server emas).
  // Holat brauzerning o'zida (localStorage + ruxsat) — serverda doim "o'chiq".
  const [, yangila] = useState(0);
  const brauzer = useSyncExternalStore(obunaYoq, brauzerYoqilgan, () => false);
  const [brauzerXabar, setBrauzerXabar] = useState("");
  async function brauzerKalit() {
    setBrauzerXabar("");
    if (brauzer) { brauzerniOchir(); yangila((x) => x + 1); return; }
    const r = await brauzerniYoq();
    if (r === "yoqildi") yangila((x) => x + 1);
    else if (r === "rad") setBrauzerXabar("Brauzer ruxsat bermadi — manzil satridagi qulf belgisidan bildirishnomaga ruxsat bering");
    else setBrauzerXabar("Bu brauzer bildirishnomani qo'llamaydi");
  }

  return (
    <Card className="border border-white/60 dark:border-white/10 shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-[15px] flex items-center gap-2">
          <Send className="w-4 h-4 text-sky-500" />{" "}Telegram va brauzer bildirishnomalari
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ol className="text-[12.5px] text-neutral-600 dark:text-neutral-400 space-y-1 list-decimal pl-4">
          <li>
            Telegram&apos;da{" "}
            {bot?.username
              ? <a href={`https://t.me/${bot.username}`} target="_blank" rel="noreferrer"
                  className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">@{bot.username}</a>
              : "OneRoom botini"}
            {" "}oching va <b>Start</b> bosing — bot sizga ID raqamingizni yozadi.
          </li>
          <li>Shu raqamni pastda o&apos;sha xodimning qatoriga kiriting.</li>
        </ol>
        <p className="text-[11.5px] text-neutral-500 dark:text-neutral-400">
          Kimga nima borishi xodimning huquqiga qarab: lidlarni ko&apos;ra oladiganlarga — yangi lid,
          o&apos;qituvchiga — faqat o&apos;z guruhlarining davomati, davomatni ko&apos;ra oladigan xodimga — hamma guruhlar davomati.
        </p>

        <div className="rounded-xl border border-white/60 dark:border-white/10 divide-y divide-neutral-100 dark:divide-white/5">
          {xodimlar.map((u) => {
            const qiymat = tahrir[u.id] ?? u.telegramChatId ?? "";
            const ozgardi = tahrir[u.id] !== undefined && tahrir[u.id] !== (u.telegramChatId ?? "");
            return (
              <div key={u.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <div className="flex-1 min-w-[140px]">
                  <p className="text-[13px] font-semibold text-neutral-800 dark:text-neutral-200">{u.name}</p>
                  <p className="text-[11px] text-neutral-400">
                    {u.teacher ? "O'qituvchi" : (u.roleName ?? u.role)}
                    {" · "}
                    {[u.lead && "lid", u.attendance && (u.teacher ? "o'z davomati" : "davomat")].filter(Boolean).join(" + ") || "hech narsa"}
                  </p>
                </div>
                <input value={qiymat} disabled={!canEdit || !(u.lead || u.attendance)}
                  onChange={(e) => { setTahrir((p) => ({ ...p, [u.id]: e.target.value.replace(/[^\d-]/g, "") })); setXato(""); }}
                  onKeyDown={(e) => { if (e.key === "Enter") void xodimgaSaqla(u.id); }}
                  inputMode="numeric" placeholder="Chat ID"
                  className="w-36 h-8 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2.5 text-[12.5px] font-mono outline-none focus:border-indigo-400 disabled:opacity-50" />
                {canEdit && ozgardi && (
                  <Button onClick={() => xodimgaSaqla(u.id)} disabled={saqlanmoqda}
                    className="h-8 px-3 bg-indigo-600 hover:bg-indigo-700 text-white text-[12px]">Saqlash</Button>
                )}
                {canEdit && !ozgardi && u.telegramChatId && (
                  <button type="button" aria-label="O'chirish" disabled={saqlanmoqda}
                    onClick={() => { setTahrir((p) => ({ ...p, [u.id]: "" })); }}
                    className="w-7 h-7 flex items-center justify-center rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="space-y-2">
          {([
            ["tgNotifyLeads", "Yangi lid kelganda", "Target sahifa, Facebook/Instagram yoki qo'lda qo'shilgan ariza"],
            ["tgNotifyAttendance", "Davomat belgilanmasa", "Dars tugaganiga 30 daqiqa bo'lsa ham davomat qilinmagan guruhlar"],
          ] as const).map(([k, nom, izoh]) => (
            <div key={k} className="flex items-center justify-between gap-3 rounded-xl border border-white/60 dark:border-white/10 px-3.5 py-3">
              <div>
                <p className="text-[13px] font-semibold text-neutral-800 dark:text-neutral-200">{nom}</p>
                <p className="text-[11px] text-neutral-400 mt-0.5">{izoh}</p>
              </div>
              <Kalit on={org?.[k] ?? true} disabled={!canEdit || saqlanmoqda}
                onClick={() => saqla({ [k]: !(org?.[k] ?? true) })} />
            </div>
          ))}
        </div>

        {brauzerQollaydimi() && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/60 dark:border-white/10 px-3.5 py-3">
            <div className="flex items-start gap-2.5">
              <Monitor className="w-4 h-4 text-neutral-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-[13px] font-semibold text-neutral-800 dark:text-neutral-200">Shu brauzerda ham ko&apos;rsatish</p>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  OneRoom ochiq tursa, yangi lid va davomat eslatmasi ekran burchagida chiqadi. Faqat shu kompyuterga tegishli
                </p>
              </div>
            </div>
            <Kalit on={brauzer} onClick={brauzerKalit} />
          </div>
        )}
        {brauzerXabar && <p className="text-[12px] text-amber-600 dark:text-amber-400">{brauzerXabar}</p>}
        {xato && <p className="text-[12px] text-red-600 dark:text-red-400">{xato}</p>}
      </CardContent>
    </Card>
  );
}
