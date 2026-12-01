/**
 * BRAUZER (Chrome) BILDIRISHNOMASI — 2026-12-01.
 *
 * Yangi lid yoki davomat eslatmasi kelganda, OneRoom ochiq turgan bo'lsa
 * (boshqa tabda ham), kompyuter ekranining burchagida xabar chiqadi.
 * Sayt yopiq bo'lsa ishlamaydi — buning uchun Telegram bildirishnomasi bor.
 *
 * Yoqish — HAR XODIM O'Z BRAUZERIDA (sozlamalardagi tugma). Ruxsat
 * brauzer tomonidan so'raladi; tanlov shu brauzerda saqlanadi.
 */

const KALIT = "oneroom:browser-notify";
/** Brauzerga chiqariladigan turlar. To'lov va boshqalar — shovqin. */
export const BRAUZER_TURLARI = new Set(["lead", "lead-reminder", "attendance-missing"]);

export function brauzerQollaydimi(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function brauzerYoqilgan(): boolean {
  if (!brauzerQollaydimi()) return false;
  try {
    return localStorage.getItem(KALIT) === "1" && Notification.permission === "granted";
  } catch { return false; }
}

/** Ruxsat so'raydi va yoqadi. Natija — haqiqiy holat. */
export async function brauzerniYoq(): Promise<"yoqildi" | "rad" | "qollamaydi"> {
  if (!brauzerQollaydimi()) return "qollamaydi";
  const ruxsat = Notification.permission === "granted"
    ? "granted" : await Notification.requestPermission();
  if (ruxsat !== "granted") return "rad";
  try { localStorage.setItem(KALIT, "1"); } catch { /* xususiy oyna */ }
  return "yoqildi";
}

export function brauzerniOchir() {
  try { localStorage.removeItem(KALIT); } catch { /* xususiy oyna */ }
}

export function brauzergaChiqar(title: string, body: string, tag: string, href?: string) {
  if (!brauzerYoqilgan()) return;
  try {
    const n = new Notification(title, { body, tag, icon: "/favicon.ico" });
    n.onclick = () => {
      window.focus();
      if (href) window.location.href = href;
      n.close();
    };
  } catch { /* ba'zi brauzerlar faqat service worker orqali ruxsat beradi */ }
}
