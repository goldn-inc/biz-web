"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { gpHome, useGpView } from "@/lib/gpView";

/**
 * GP 첫 화면 — 도매 매장은 재고 목록(gp-design.md §5), 소매 매장은 주문 목록(쥬얼리츠 첫 화면).
 * 둘 다인 매장은 마지막에 고른 화면.
 * @returns 없음(이동만)
 */
export default function GpIndexPage() {
  const { account } = useBizSession();
  const { view } = useGpView(account.gpMode);
  const router = useRouter();
  useEffect(() => {
    router.replace(gpHome(view));
  }, [router, view]);
  return null;
}
