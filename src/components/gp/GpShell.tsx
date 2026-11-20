"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { bizApiFetch } from "@/lib/api";
import { usePathname, useRouter } from "next/navigation";
import { gpHome, useGpView, type GpView as View } from "@/lib/gpView";
import { useBizSession } from "@/components/shell/BizSessionProvider";

/*
 * biz-web 공용 셸. 두 구역을 같은 틀로 연다(11-20 사용자 결정).
 * - 매장 화면(store): 평소 쓰는 매입·앱 연동 화면(앱 현황·방문 예약·거래·쿠폰·본사 도매·매장 정보). 로그인하면 여기.
 * - GP(gp): 골드펜형 매장 업무. 머리줄 GP 버튼으로 들어가고 매장 화면 버튼으로 돌아온다.
 * 골드펜의 정보 구조(좌측 상시 트리 2단 + 본문 격자)를 두 구역이 같이 쓴다.
 * 세션 가드는 쓰는 레이아웃이 BizSessionProvider 로 감싼다.
 */

type TreeLeaf = { href: string; label: string; planned?: boolean; external?: boolean; only?: View };
type TreeGroup = { label: string; children: TreeLeaf[]; only?: View };

// 골드펜 골드앤 계정 왼쪽 메뉴 순서(11-20, 계획 bizweb-gp-goldpen-full-parity-plan.md D16). 소매(쥬얼리츠)만 있는 묶음은 only: "R".
// 아직 없는 화면은 planned(준비 중) — 단계마다 하나씩 연다.
const GP_TREE: TreeGroup[] = [
  {
    label: "시세관리",
    children: [{ href: "/gp/spot", label: "시세관리", planned: true }],
  },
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
    label: "카다로그",
    children: [
      { href: "/gp/catalog", label: "카다로그" },
      { href: "/gp/stones", label: "스톤관리" },
    ],
  },
  {
    label: "주문관리",
    children: [
      { href: "/gp/orders", label: "주문 목록", only: "R" },
      { href: "/gp/orders/due-order", label: "발주예정", only: "R" },
      { href: "/gp/orders/due-in", label: "입고예정", only: "R" },
      { href: "/gp/orders/due-visit", label: "고객방문예정", only: "R" },
      { href: "/gp/orders/deleted", label: "삭제주문", only: "R" },
      { href: "/gp/wholesale-orders", label: "주문관리", only: "W", planned: true },
      { href: "/gp/receiving", label: "발주·입고", only: "W" },
      { href: "/gp/wholesale-orders/today", label: "출고예정", only: "W", planned: true },
      { href: "/gp/wholesale-orders/deleted", label: "삭제관리", only: "W", planned: true },
    ],
  },
  {
    label: "수리관리",
    children: [{ href: "/gp/repairs", label: "수리관리", planned: true }],
  },
  {
    label: "재고관리",
    children: [
      { href: "/gp/inventory", label: "재고 목록" },
      { href: "/gp/inventory/sum", label: "누적재고", planned: true },
      { href: "/gp/inventory/deleted", label: "삭제재고", planned: true },
      { href: "/gp/inventory/returned", label: "반납재고", planned: true },
      { href: "/gp/stocktake", label: "재고조사" },
      { href: "/gp/inventory/inbound-parties", label: "입고거래처", planned: true },
      { href: "/gp/inventory/arrived-customers", label: "입고고객", only: "R" },
    ],
  },
  {
    label: "판매관리",
    children: [
      { href: "/gp/sales/new", label: "판매 등록" },
      { href: "/gp/sales", label: "판매 내역" },
      { href: "/gp/sales/receivables", label: "미수현황", only: "W", planned: true },
      { href: "/gp/sales/returns", label: "반품하기", only: "R" },
      { href: "/gp/sales/balances", label: "고객잔금", only: "R" },
      { href: "/gp/buybacks", label: "고금 매입", only: "R" },
      { href: "/gp/buybacks/ledger", label: "매입 장부", only: "R" },
      { href: "/gp/buybacks/fund", label: "매입 자금", only: "R" },
    ],
  },
  {
    label: "대여관리",
    only: "W",
    children: [
      { href: "/gp/rentals", label: "대여관리", planned: true },
      { href: "/gp/rentals/status", label: "대여현황", planned: true },
      { href: "/gp/rentals/sum", label: "누적대여", planned: true },
    ],
  },
  {
    label: "거래처",
    children: [{ href: "/gp/suppliers", label: "거래처" }],
  },
  {
    label: "금&현금",
    children: [{ href: "/gp/ledger", label: "금&현금" }],
  },
  {
    label: "매입관리",
    children: [{ href: "/gp/purchases", label: "매입관리", only: "W" }],
  },
  {
    label: "세금관리",
    children: [{ href: "/gp/tax", label: "세금관리", planned: true }],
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
      { href: "/gp/settings/codes", label: "코드표" },
      { href: "/gp/settings", label: "개시 잔액·재질 기준" },
      { href: "/gp/staff", label: "사원" },
      { href: "/gp/perms", label: "권한관리", planned: true },
      { href: "/gp/workplace", label: "근무처·사업자", planned: true },
      { href: "/gp/logins", label: "접속관리", planned: true },
      { href: "/gp/import", label: "초기 재고 이관" },
      { href: "/gp/import/catalog", label: "카다로그 이관" },
    ],
  },
];

/** 매장 화면(평소) 메뉴. 금은마켓 앱 연동 매입이 중심이다. */
const STORE_TREE: TreeGroup[] = [
  {
    label: "금은마켓 앱",
    children: [
      { href: "/dashboard", label: "앱 현황" },
      { href: "/transactions", label: "거래·현장 매입" },
      { href: "/reservations", label: "방문 예약" },
      { href: "/coupons", label: "쿠폰" },
    ],
  },
  {
    label: "본사 도매",
    children: [
      { href: "/wholesale", label: "본사 주문" },
      { href: "/catalog", label: "카탈로그 신청" },
    ],
  },
  {
    label: "기초관리",
    children: [{ href: "/store-info", label: "매장 정보" }],
  },
];

/** 매장 화면의 첫 화면. 로그인 뒤 기본 목적지와 같다. */
export const STORE_HOME = "/dashboard";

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

/**
 * biz-web 공용 셸. 매장 화면과 GP 가 같은 틀을 쓰고 메뉴·머리줄 버튼만 다르다.
 * @param area store = 매장 화면(평소), gp = 골드펜형 매장 업무
 * @param children 본문
 * @returns 상단 띠 + 좌측 트리 + 본문
 */
export function GpShell({ area, children }: { area: "store" | "gp"; children: React.ReactNode }) {
  const { account, logout, token } = useBizSession();
  const pathname = usePathname();
  const router = useRouter();
  const { view: pickedView, setView } = useGpView(account.gpMode);
  // 둘 다인 매장만 주소가 화면을 이긴다. 한쪽 매장은 서버가 막으므로 메뉴를 바꾸지 않는다.
  const view = (setView ? viewOfPath(pathname) : null) ?? pickedView;
  const isGp = area === "gp";
  const tree = isGp ? treeFor(view) : STORE_TREE;
  const home = isGp ? gpHome(view) : STORE_HOME;

  /** 가장 긴 prefix 가 이긴다 — /gp/sales/new 에서 「판매 등록」만 활성(「판매 내역」 오점등 방지). */
  const activeHref = tree.flatMap((g) => g.children)
    .filter((l) => !l.external && !l.planned)
    .filter((l) => pathname === l.href || pathname.startsWith(`${l.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  /** 머리줄 오늘 시세(금 24K·은 원/g). 못 불러오면 칸을 숨긴다(업무는 계속된다). */
  const [spot, setSpot] = useState<{ goldKrwPerGram: number | null; silverKrwPerGram: number | null; asOf: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    void bizApiFetch<{ goldKrwPerGram: number | null; silverKrwPerGram: number | null; asOf: string | null }>("/biz/gp/spot", { token })
      .then((r) => {
        if (alive) setSpot(r);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [token]);

  /** 휴대폰·좁은 화면에서만 쓰는 메뉴 서랍. 넓은 화면은 메뉴가 늘 보인다. */
  const [navOpen, setNavOpen] = useState(false);

  const nav = (
    <nav aria-label={isGp ? "GP 메뉴" : "매장 화면 메뉴"} className="py-3">
      {tree.map((group) => (
        <div key={group.label} className="mb-2">
          <div className="px-5 pt-2 pb-1 text-[11px] font-semibold text-caption select-none">
            {group.label}
          </div>
          {group.children.map((leaf) => {
            const active = !leaf.external && leaf.href === activeHref;
            if (leaf.planned) {
              return (
                <div
                  key={leaf.href}
                  className="mx-2 px-3 h-8 flex items-center rounded-md text-caption cursor-default select-none"
                  title="준비 중"
                >
                  {leaf.label}
                  <span className="ml-1.5 text-[10px] border border-line rounded px-1">준비 중</span>
                </div>
              );
            }
            return (
              <Link
                key={leaf.href}
                href={leaf.href}
                onClick={() => setNavOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`mx-2 px-3 h-8 flex items-center rounded-md transition-colors ${
                  active
                    ? "bg-primary/10 text-primary font-semibold"
                    : "text-body hover:bg-surface hover:text-ink"
                }`}
              >
                {leaf.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="h-dvh flex flex-col bg-ground text-ink text-[13px]">
      <header className="h-[52px] shrink-0 flex items-center gap-3 px-3 sm:px-4 border-b border-line bg-white">
        <button
          type="button"
          onClick={() => setNavOpen((o) => !o)}
          aria-label={navOpen ? "메뉴 닫기" : "메뉴 열기"}
          aria-expanded={navOpen}
          className="lg:hidden w-10 h-10 -ml-1 grid place-items-center rounded-md text-body hover:bg-surface"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            {navOpen ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 6h14M3 10h14M3 14h14" />}
          </svg>
        </button>
        <Link href={home} className="flex items-baseline gap-2 min-w-0">
          <span className="font-bold text-[15px] tracking-tight text-ink truncate">{account.storeName}</span>
          <span className="hidden sm:inline text-[12px] text-caption">{isGp ? "GP" : "매장"}</span>
        </Link>
        {!isGp ? null : setView ? (
          <div className="ml-1 inline-flex rounded-md bg-white border border-line p-0.5" role="tablist" aria-label="화면 고르기">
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
                className={`h-7 px-3 rounded text-[12px] ${
                  view === v ? "bg-primary/10 text-primary font-semibold" : "text-caption hover:text-ink"
                }`}
              >
                {v === "W" ? "도매" : "소매"}
              </button>
            ))}
          </div>
        ) : (
          <span className="ml-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-surface border border-line text-caption">
            {view === "R" ? "소매" : "도매"}
          </span>
        )}
        <div className="ml-auto flex items-center gap-3 sm:gap-4">
          {spot && (spot.goldKrwPerGram || spot.silverKrwPerGram) ? (
            <dl className="hidden md:flex items-center gap-4 m-0 text-[12px] text-caption" aria-label="오늘 국내 시세">
              {spot.goldKrwPerGram ? (
                <div className="flex items-baseline gap-1.5">
                  <dt>금 24K</dt>
                  <dd className="m-0 text-ink font-semibold tabular-nums">{spot.goldKrwPerGram.toLocaleString("ko-KR")}원/g</dd>
                </div>
              ) : null}
              {spot.silverKrwPerGram ? (
                <div className="flex items-baseline gap-1.5">
                  <dt>은</dt>
                  <dd className="m-0 text-ink font-semibold tabular-nums">{spot.silverKrwPerGram.toLocaleString("ko-KR")}원/g</dd>
                </div>
              ) : null}
              {spot.asOf ? <div className="tabular-nums">{spot.asOf.slice(5, 10).replace("-", ".")} 기준</div> : null}
            </dl>
          ) : null}
          {isGp ? (
            <Link
              href={STORE_HOME}
              className="h-8 px-3 inline-flex items-center rounded-md border border-line text-body hover:bg-surface whitespace-nowrap"
            >
              매장 화면
            </Link>
          ) : (
            <Link
              href={gpHome(pickedView)}
              className="h-8 px-3 inline-flex items-center rounded-md bg-primary hover:bg-primary-light text-white font-semibold whitespace-nowrap"
            >
              GP
            </Link>
          )}
          <button
            type="button"
            onClick={logout}
            className="h-8 px-3 inline-flex items-center rounded-md border border-line text-body hover:bg-surface"
          >
            로그아웃
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 relative">
        {/* 골드펜 정보 구조(묶음 순서·이름)는 그대로, 넓은 화면에서는 늘 보인다 */}
        <aside className="hidden lg:block w-56 shrink-0 border-r border-line overflow-y-auto bg-white">{nav}</aside>
        {navOpen ? (
          <div className="lg:hidden absolute inset-0 z-40 flex">
            <aside className="w-[min(18rem,85vw)] h-full overflow-y-auto bg-white border-r border-line shadow-[4px_0_16px_rgb(17_24_39/0.12)]">
              {nav}
            </aside>
            <button
              type="button"
              aria-label="메뉴 닫기"
              onClick={() => setNavOpen(false)}
              className="flex-1 bg-ink/20"
            />
          </div>
        ) : null}

        <main className="gp-main flex-1 min-w-0 flex flex-col overflow-hidden">{children}</main>
      </div>
    </div>
  );
}
