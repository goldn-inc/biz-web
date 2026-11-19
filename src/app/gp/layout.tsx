"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { gpHome, useGpView, type GpView as View } from "@/lib/gpView";
import { BizSessionProvider, useBizSession } from "@/components/shell/BizSessionProvider";

/**
 * GP 매장 프로그램 전용 서브셸(확정 4안 — 밀착형 다듬기).
 * 골드펜의 정보 구조(좌측 상시 트리 2단 + 본문 격자)는 유지하고 질감만 현대화:
 * 세로 격자선 없음, 흰 헤더, 13px, biz-web 디자인 토큰 위에서.
 * (shell) 레이아웃과 별개의 풀스크린 프레임 — biz 사이드바와 이중 내비를 만들지 않는다.
 * 세션 가드는 동일하게 BizSessionProvider.
 */

type TreeLeaf = { href: string; label: string; planned?: boolean; external?: boolean; only?: View };
type TreeGroup = { label: string; children: TreeLeaf[]; only?: View };

const GP_TREE: TreeGroup[] = [
  {
    label: "고객관리",
    only: "R",
    children: [
      { href: "/gp/customers", label: "고객 목록" },
      { href: "/gp/customers/anniversaries", label: "기념일" },
      { href: "/gp/customers/appointments", label: "예약관리" },
      { href: "/gp/customers/consults", label: "상담관리" },
      { href: "/gp/customers/referrers", label: "소개자" },
    ],
  },
  {
    label: "주문관리",
    only: "R",
    children: [
      { href: "/gp/orders", label: "주문 목록" },
      { href: "/gp/orders/due-order", label: "발주예정" },
      { href: "/gp/orders/due-in", label: "입고예정" },
      { href: "/gp/orders/due-visit", label: "고객방문예정" },
      { href: "/gp/orders/deleted", label: "삭제주문" },
    ],
  },
  {
    label: "재고관리",
    children: [
      { href: "/gp/inventory", label: "재고 목록" },
      { href: "/gp/stocktake", label: "재고조사" },
      { href: "/gp/inventory/arrived-customers", label: "입고고객", only: "R" },
    ],
  },
  {
    label: "판매관리",
    children: [
      { href: "/gp/sales/new", label: "판매 등록" },
      { href: "/gp/sales", label: "판매 내역" },
      { href: "/gp/sales/returns", label: "반품하기", only: "R" },
      { href: "/gp/sales/balances", label: "고객잔금", only: "R" },
      { href: "/gp/buybacks", label: "고금 매입", only: "R" },
      { href: "/gp/buybacks/ledger", label: "매입 장부", only: "R" },
      { href: "/gp/buybacks/fund", label: "매입 자금", only: "R" },
    ],
  },
  {
    label: "금·현금 시재",
    children: [{ href: "/gp/ledger", label: "시재 원장" }],
  },
  {
    label: "발주관리",
    only: "W",
    children: [
      { href: "/gp/receiving", label: "발주·입고" },
      { href: "/wholesale", label: "도매 발주 바로가기", external: true },
    ],
  },
  {
    label: "카다로그",
    children: [
      { href: "/gp/catalog", label: "모델 관리" },
      { href: "/gp/stones", label: "스톤 관리" },
    ],
  },
  {
    label: "거래처관리",
    children: [
      { href: "/gp/suppliers", label: "거래처" },
      { href: "/gp/purchases", label: "매입 등록", only: "W" },
    ],
  },
  {
    label: "문자관리",
    only: "R",
    children: [{ href: "/gp/sms", label: "내 문자함" }],
  },
  {
    label: "통계",
    children: [{ href: "/gp/stats", label: "판매·재고 통계" }],
  },
  {
    label: "기초관리",
    children: [
      { href: "/gp/settings", label: "개시 잔액·재질 기준" },
      { href: "/gp/staff", label: "매장 직원" },
      { href: "/gp/import", label: "초기 재고 이관" },
      { href: "/gp/import/catalog", label: "카다로그 이관" },
    ],
  },
];

/**
 * 매장 운영 방식에 맞는 메뉴 트리. 둘 다인 매장은 고른 화면(도매/소매)만.
 * @param view 지금 화면
 * @returns 걸러진 트리
 */
function treeFor(view: View): TreeGroup[] {
  return GP_TREE.filter((g) => !g.only || g.only === view)
    .map((g) => ({ ...g, children: g.children.filter((l) => !l.only || l.only === view) }))
    .filter((g) => g.children.length > 0);
}

/**
 * 한쪽 화면에만 있는 주소면 그 화면을 돌려준다(둘 다인 매장이 도매 탭에서 고객 카드를 열어도 소매 메뉴가 보이게).
 * @param pathname 지금 주소
 * @returns 주소가 정하는 화면, 공용 주소면 null
 */
function viewOfPath(pathname: string): View | null {
  for (const g of GP_TREE) {
    for (const l of g.children) {
      const only = l.only ?? g.only;
      if (only && !l.external && (pathname === l.href || pathname.startsWith(`${l.href}/`))) {
        return only;
      }
    }
  }
  return null;
}

function GpShell({ children }: { children: React.ReactNode }) {
  const { account, logout } = useBizSession();
  const pathname = usePathname();
  const router = useRouter();
  const { view: pickedView, setView } = useGpView(account.gpMode);
  // 둘 다인 매장만 주소가 화면을 이긴다. 한쪽 매장은 서버가 막으므로 메뉴를 바꾸지 않는다.
  const view = (setView ? viewOfPath(pathname) : null) ?? pickedView;
  const tree = treeFor(view);
  const home = gpHome(view);

  /** 가장 긴 prefix 가 이긴다 — /gp/sales/new 에서 「판매 등록」만 활성(「판매 내역」 오점등 방지). */
  const activeHref = tree.flatMap((g) => g.children)
    .filter((l) => !l.external && !l.planned)
    .filter((l) => pathname === l.href || pathname.startsWith(`${l.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <div className="h-screen flex flex-col bg-white text-ink text-[13px]">
      {/* 상단 띠 — 흰 헤더 + 강한 위계(파랑 그라데이션 타이틀바 금지) */}
      <header className="h-11 shrink-0 flex items-center gap-3 px-4 border-b border-line bg-white">
        <Link href={home} className="font-extrabold text-[14px] tracking-tight">
          GP <span className="text-primary">매장 프로그램</span>
        </Link>
        <span className="text-caption">|</span>
        <span className="font-semibold">{account.storeName}</span>
        {setView ? (
          <div className="ml-2 inline-flex rounded-md border border-line overflow-hidden" role="tablist" aria-label="화면 고르기">
            {(["W", "R"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => {
                  setView(v);
                  router.push(gpHome(v));
                }}
                className={`h-7 px-3 text-[12px] ${view === v ? "bg-primary text-white font-bold" : "bg-white hover:bg-surface"}`}
              >
                {v === "W" ? "도매" : "소매"}
              </button>
            ))}
          </div>
        ) : (
          <span className="ml-1 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-surface text-caption">
            {view === "R" ? "소매" : "도매"}
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Link
            href="/dashboard"
            className="h-7 px-3 inline-flex items-center rounded-md border border-line text-body hover:bg-surface"
          >
            biz-web 홈
          </Link>
          <button
            type="button"
            onClick={logout}
            className="h-7 px-3 inline-flex items-center rounded-md border border-line text-body hover:bg-surface"
          >
            로그아웃
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* 좌측 상시 트리(2단) — 접히지 않는다. 골드펜 정보 구조 유지 */}
        <nav className="w-44 shrink-0 border-r border-line overflow-y-auto py-2 bg-white">
          {tree.map((group) => (
            <div key={group.label} className="mb-1">
              <div className="px-3 py-1.5 text-[11px] font-bold text-caption select-none">
                {group.label}
              </div>
              {group.children.map((leaf) => {
                const active = !leaf.external && leaf.href === activeHref;
                if (leaf.planned) {
                  return (
                    <div
                      key={leaf.href}
                      className="px-5 py-1.5 text-caption/70 cursor-default select-none"
                      title="2차 화면 — 준비 중"
                    >
                      {leaf.label}
                      <span className="ml-1 text-[10px] border border-line rounded px-1">2차</span>
                    </div>
                  );
                }
                return (
                  <Link
                    key={leaf.href}
                    href={leaf.href}
                    className={`block px-5 py-1.5 hover:bg-surface ${
                      active ? "bg-surface font-bold text-primary" : "text-body"
                    }`}
                  >
                    {leaf.label}
                    {leaf.external ? <span className="ml-1 text-caption text-[11px]">↗</span> : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">{children}</main>
      </div>
    </div>
  );
}

export default function GpLayout({ children }: { children: React.ReactNode }) {
  return (
    <BizSessionProvider>
      <GpShell>{children}</GpShell>
    </BizSessionProvider>
  );
}
