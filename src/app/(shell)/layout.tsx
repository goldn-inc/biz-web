"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BizSessionProvider } from "@/components/shell/BizSessionProvider";
import { GpShell, STORE_HOME } from "@/components/gp/GpShell";
import { isLockedRoute } from "@/lib/nav";

/** 잠금 경로 진입 시 페이지 본문 대신 렌더 — nav.ts NAV_LOCKDOWN 해제 시 자동으로 사라짐. */
function UnderConstruction() {
  return (
    <div className="flex-1 grid place-items-center py-20">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="text-5xl font-bold text-slate-200">404</div>
        <div className="text-base font-bold">아직 만들어지지 않은 페이지입니다</div>
        <div className="text-sm text-caption">준비 중인 기능이에요. 조금만 기다려 주세요.</div>
        <Link
          href={STORE_HOME}
          className="mt-2 h-9 px-4 rounded-md bg-primary hover:bg-primary-light text-white text-sm font-bold inline-flex items-center"
        >
          홈으로 돌아가기
        </Link>
      </div>
    </div>
  );
}

/**
 * 매장 화면 본문. 셸은 GP 화면과 같은 GpShell 이고, 이 화면들은 카드형이라 여백과 세로 스크롤만 더한다.
 * @param children 본문
 * @returns 스크롤 본문
 */
function ShellBody({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const locked = isLockedRoute(pathname);
  return (
    <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-ground p-4 md:p-8 flex flex-col text-base">
      <div className="flex-1 flex flex-col gap-5 md:gap-6">{locked ? <UnderConstruction /> : children}</div>
    </div>
  );
}

/**
 * 매장 화면(평소 쓰는 매입·앱 연동 화면) 레이아웃. 셸은 GpShell 의 매장 구역이고 머리줄 GP 버튼으로 골드펜형 화면에 간다.
 * @param children 본문
 * @returns 세션 가드 + 셸
 */
export default function ShellLayout({ children }: { children: React.ReactNode }) {
  return (
    <BizSessionProvider>
      <GpShell area="store">
        <ShellBody>{children}</ShellBody>
      </GpShell>
    </BizSessionProvider>
  );
}
