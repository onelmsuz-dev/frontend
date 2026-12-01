import { useEffect, useRef } from "react";
import useSWR, { mutate as globalMutate } from "swr";
import { fetcher } from "@/lib/fetcher";
import { BRAUZER_TURLARI, brauzergaChiqar } from "@/lib/browser-notify";

const KEY = "/api/notifications";

export function useNotifications() {
  const { data, isLoading } = useSWR(KEY, fetcher, { refreshInterval: 30_000 });

  /**
   * BRAUZER BILDIRISHNOMASI (2026-12-01) — so'rovda YANGI paydo bo'lgan
   * o'qilmagan lid / davomat xabari ekran burchagida chiqadi (sozlamada
   * shu brauzerda yoqilgan bo'lsa). Birinchi yuklanishdagi eski xabarlar
   * chiqarilmaydi — sahifa har ochilganda o'nlab oyna otilmasin.
   */
  const korilgan = useRef<Set<string> | null>(null);
  useEffect(() => {
    const items: Notification[] = Array.isArray(data?.items) ? data.items : [];
    if (!data) return;
    if (korilgan.current == null) {
      korilgan.current = new Set(items.map((n) => n.id));
      return;
    }
    for (const n of items) {
      if (korilgan.current.has(n.id)) continue;
      korilgan.current.add(n.id);
      if (n.isRead || !BRAUZER_TURLARI.has(n.type)) continue;
      brauzergaChiqar(n.title, n.body, n.id, n.type === "attendance-missing" ? "/attendance" : "/leads");
    }
  }, [data]);

  async function markAllRead() {
    await fetch(KEY, { method: "PATCH" });
    globalMutate(KEY);
  }

  return {
    items:    (data?.items  ?? []) as Notification[],
    unread:   (data?.unread ?? 0)  as number,
    isLoading,
    markAllRead,
  };
}

export type Notification = {
  id:        string;
  type:      string;
  title:     string;
  body:      string;
  isRead:    boolean;
  createdAt: string;
};
