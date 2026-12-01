"use client";

import { useState, useSyncExternalStore } from "react";
import useSWR, { mutate } from "swr";
import { Send, Monitor, Plus, X } from "lucide-react";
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
type Org = { tgChatIds?: string[]; tgNotifyLeads?: boolean; tgNotifyAttendance?: boolean };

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
  const [yangiId, setYangiId] = useState("");
  const [saqlanmoqda, setSaqlanmoqda] = useState(false);
  const [xato, setXato] = useState("");

  const ids = Array.isArray(org?.tgChatIds) ? org!.tgChatIds! : [];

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

  async function qosh() {
    const id = yangiId.trim();
    if (!/^-?\d{4,20}$/.test(id)) { setXato("Chat ID faqat raqamlardan iborat bo'ladi"); return; }
    if (ids.includes(id)) { setYangiId(""); return; }
    if (await saqla({ tgChatIds: [...ids, id] })) setYangiId("");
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
          <li>Shu raqamni pastga kiriting. Bir nechta xodim qo&apos;shish mumkin.</li>
        </ol>

        <div className="space-y-2">
          {ids.map((id) => (
            <div key={id} className="flex items-center justify-between gap-2 rounded-lg glass-soft px-3 py-2">
              <span className="text-[13px] font-mono text-neutral-800 dark:text-neutral-200">{id}</span>
              {canEdit && (
                <button type="button" aria-label="O'chirish" disabled={saqlanmoqda}
                  onClick={() => saqla({ tgChatIds: ids.filter((x) => x !== id) })}
                  className="w-7 h-7 flex items-center justify-center rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
          {canEdit && (
            <div className="flex gap-2">
              <input value={yangiId} onChange={(e) => { setYangiId(e.target.value); setXato(""); }}
                onKeyDown={(e) => { if (e.key === "Enter") void qosh(); }}
                inputMode="numeric" placeholder="Chat ID, masalan 123456789"
                className="flex-1 h-9 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 text-[13px] outline-none focus:border-indigo-400" />
              <Button onClick={qosh} disabled={saqlanmoqda || !yangiId.trim()}
                className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white text-[13px]">
                <Plus className="w-3.5 h-3.5 mr-1" />Qo&apos;shish
              </Button>
            </div>
          )}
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
