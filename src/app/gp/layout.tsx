"use client";

import { BizSessionProvider } from "@/components/shell/BizSessionProvider";
import { GpShell } from "@/components/gp/GpShell";

/**
 * GP(골드펜형) 화면 레이아웃. 셸은 biz-web 공용 `GpShell` 의 GP 구역.
 * @param children 본문
 * @returns 세션 가드 + 셸
 */
export default function GpLayout({ children }: { children: React.ReactNode }) {
  return (
    <BizSessionProvider>
      <GpShell area="gp">{children}</GpShell>
    </BizSessionProvider>
  );
}
