"use client";

import { useState } from "react";
import type { BizAccount } from "@/lib/session";

/** W = 도매(골드펜형) 화면, R = 소매(쥬얼리츠형) 화면. */
export type GpView = "W" | "R";

const VIEW_KEY = "goldsilver_gp_view";

/**
 * 화면별 첫 화면 — 도매는 재고 목록, 소매는 주문 목록.
 * @param view 지금 화면
 * @returns 첫 화면 주소
 */
export function gpHome(view: GpView): string {
  return view === "R" ? "/gp/orders" : "/gp/inventory";
}

/**
 * 매장 운영 방식(gpMode)과 둘 다일 때 고른 화면을 합쳐 지금 화면을 정한다.
 * 메뉴만 바꾸는 값이다 — 소매 API 는 서버(GpRetailGuard)가 운영 방식으로 따로 막는다.
 * @param gpMode 서버가 준 운영 방식(없으면 도매)
 * @returns 지금 화면, 둘 다일 때만 바꾸는 함수
 */
export function useGpView(gpMode: BizAccount["gpMode"]): {
  view: GpView;
  setView: ((v: GpView) => void) | null;
} {
  const [picked, setPicked] = useState<GpView>(() => {
    try {
      return window.sessionStorage.getItem(VIEW_KEY) === "R" ? "R" : "W";
    } catch {
      return "W";
    }
  });
  if (gpMode === "RETAIL") return { view: "R", setView: null };
  if (gpMode !== "BOTH") return { view: "W", setView: null };
  return {
    view: picked,
    setView: (v: GpView) => {
      setPicked(v);
      try {
        window.sessionStorage.setItem(VIEW_KEY, v);
      } catch {
        // 저장이 막혀도 이 탭 안에서는 고른 화면이 유지된다.
      }
    },
  };
}
