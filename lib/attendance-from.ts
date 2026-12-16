/**
 * O'QUVCHI QAYSI KUNDAN DAVOMATGA KIRADI — server bilan bir xil qoida
 * (`attendance.service.ts` → `attendanceFrom`).
 *
 * Guruhga qo'shilgan kun (qabul sanasi faqat zaxira).
 * Undan oldingi darsga davomat belgilanmaydi (Doniyorjon, 2026-09-24:
 * bugun qo'shilgan o'quvchiga o'tgan kunlarning davomati yozilib qolardi).
 * Sanalar kun o'zligida (UTC yarim tuni) keladi — faqat "YYYY-MM-DD" qismi olinadi.
 */
export function attendanceFrom(
  sgJoinedAt?: string | null, studentJoinedAt?: string | null,
): string | null {
  // Guruhga qo'shilgan kun ustun; qabul sanasi faqat zaxira (u yozuv
  // kuniga tushadi va haqiqiy boshlanishdan kechroq bo'lishi mumkin).
  if (sgJoinedAt) return String(sgJoinedAt).slice(0, 10);
  return studentJoinedAt ? String(studentJoinedAt).slice(0, 10) : null;
}

/**
 * SHU KUNI MUZLATILGANMI — server bilan bir xil qoida (`isFrozenOn`):
 * `from` kuni muzlatilgan, `to` kuni (qaytish kuni) yo'q, `to` bo'sh — hali
 * muzlatilgan. Topilsa o'sha muzlatish qaytadi (sabab matni uchun).
 *
 * Juniors (2026-12-14): muzlatilgan o'quvchi davomatda turar, belgilanmasa
 * "belgilanmagan o'quvchi bor" xabari kelardi.
 */
export function frozenOn<F extends { from: string; to?: string | null }>(
  freezes: F[] | null | undefined, ds: string,
): F | null {
  for (const f of freezes ?? []) {
    const dan = String(f.from).slice(0, 10);
    const gacha = f.to ? String(f.to).slice(0, 10) : null;
    if (ds >= dan && (!gacha || ds < gacha)) return f;
  }
  return null;
}

/** Muzlatishning odam o'qiydigan oralig'i: "05.12.2026 dan 20.12.2026 gacha". */
export function muzlatishMatni(f: { from: string; to?: string | null }): string {
  const dan = kunUz(String(f.from).slice(0, 10));
  return f.to ? `${dan} dan ${kunUz(String(f.to).slice(0, 10))} gacha` : `${dan} dan`;
}

/** "2026-09-24" → "24.09.2026". */
export function kunUz(d: string): string {
  return d.split("-").reverse().join(".");
}
