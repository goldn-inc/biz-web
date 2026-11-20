"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence } from "motion/react";
import { ChevronRightIcon, PlusIcon, TicketIcon, CalendarIcon, WholesaleIcon, AlertCircleIcon, XIcon } from "@/components/icons";
import { Badge, ScrollDialog } from "@/components/ui";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiFetch } from "@/lib/api";
import { isWholesaleTier, tierLabel } from "@/lib/session";
import { DetailPanel, RegistrationForm } from "@/components/transactions/PurchaseFlow";
import {
  ReservationConfirmDialog,
  ReservationDetailPanel,
  toReservation,
  type ApiReservation,
  type DestructiveAction,
  type Reservation,
  type ReservationStatus,
} from "@/components/reservations/ReservationFlow";
import { CouponApplyWidget } from "@/components/coupons/CouponApplyWidget";

type TxStatus = "IN_PROGRESS" | "COMPLETED" | "CANCELED";

/** GET /biz/transactions 항목(기본 = KST 오늘). */
type ApiTransaction = {
  id: string;
  status: TxStatus;
  customerName: string;
  finalPrice: number | null;
  createdAt: string;
};

type OrderStatus = "REQUESTED" | "CONFIRMED" | "COMPLETED" | "CANCELED";

/** GET /biz/wholesale/orders 항목. */
type ApiOrder = {
  id: string;
  productName: string;
  quantity: number;
  status: OrderStatus;
  createdAt: string;
};

/** GET /biz/wholesale/products 항목(홈 레일용 최소 필드). orderCount 는 구백엔드 미배포 시 없음. */
type ApiProduct = {
  id: string;
  name: string;
  imageUrl: string | null;
  unitPrice: number;
  /**
   * 등급가를 만들지 못한 사유(공임 미설정·순도/중량 미상·시세 수집 실패). 값이 있으면 unitPrice 는
   * 0 이라 그대로 찍으면 '0원'이 확정 가격처럼 보인다 — /wholesale 화면과 같은 판정을 써야 한다.
   */
  priceUnavailableReason?: string | null;
  stock: number;
  orderCount?: number;
};

const RESERVATION_BADGE: Partial<Record<ReservationStatus, { label: string; tone: "green" | "amber" | "slate" | "violet" }>> = {
  PENDING: { label: "대기중", tone: "amber" },
  WAITLISTED: { label: "대기목록", tone: "violet" },
  CONFIRMED: { label: "확정", tone: "green" },
  COMPLETED: { label: "방문완료", tone: "slate" },
};

const ORDER_BADGE: Record<OrderStatus, { label: string; tone: "slate" | "blue" | "green" }> = {
  REQUESTED: { label: "요청됨", tone: "slate" },
  CONFIRMED: { label: "확인됨", tone: "blue" },
  COMPLETED: { label: "완료", tone: "green" },
  CANCELED: { label: "취소", tone: "slate" },
};

const TX_BADGE: Record<TxStatus, { label: string; cls: string }> = {
  IN_PROGRESS: { label: "진행중", cls: "text-primary bg-primary/5 border-primary/25" },
  COMPLETED: { label: "매입", cls: "text-primary bg-primary/5 border-primary/15" },
  CANCELED: { label: "취소", cls: "text-slate-500 bg-slate-50 border-slate-200" },
};

function won(n: number): string {
  return `${n.toLocaleString("ko-KR")}원`;
}

function timeLabel(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export default function DashboardPage() {
  const { account: session, token } = useBizSession();
  const wholesale = isWholesaleTier(session.tier);

  const [reservations, setReservations] = useState<ApiReservation[] | null>(null);
  const [transactions, setTransactions] = useState<ApiTransaction[] | null>(null);
  const [orders, setOrders] = useState<ApiOrder[] | null>(null);
  const [newest, setNewest] = useState<ApiProduct[] | null>(null);
  const [popular, setPopular] = useState<ApiProduct[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 원페이지 매입 — 대시보드 위 모달로 접수(RegistrationForm)→감정·완료(DetailPanel)까지 처리.
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [purchaseTxId, setPurchaseTxId] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  // 예약 바로 처리 — 오늘 예약 행 클릭 시 상세 패널(확정/방문완료/취소/노쇼)을 대시보드에서 연다.
  const [resvSelectedId, setResvSelectedId] = useState<string | null>(null);
  const [resvDialog, setResvDialog] = useState<{
    action: DestructiveAction;
    target: Reservation;
  } | null>(null);
  const [resvError, setResvError] = useState<string | null>(null);

  // 쿠폰 적용 — 조회·검증·거래 적용을 대시보드 모달에서 처리.
  const [couponOpen, setCouponOpen] = useState(false);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    void (async () => {
      try {
        const emptyProducts = { products: [] as ApiProduct[] };
        const [resv, tx, ord, newestRes, popularRes] = await Promise.all([
          bizApiFetch<{ reservations: ApiReservation[] }>("/biz/reservations", { token }),
          bizApiFetch<{ transactions: ApiTransaction[] }>("/biz/transactions", { token }),
          wholesale
            ? bizApiFetch<{ orders: ApiOrder[] }>("/biz/wholesale/orders", { token })
            : Promise.resolve({ orders: [] as ApiOrder[] }),
          wholesale
            ? bizApiFetch<{ products: ApiProduct[] }>("/biz/wholesale/products?sort=newest&limit=5", { token })
            : Promise.resolve(emptyProducts),
          wholesale
            ? bizApiFetch<{ products: ApiProduct[] }>("/biz/wholesale/products?sort=popular&limit=5", { token })
            : Promise.resolve(emptyProducts),
        ]);
        if (!alive) return;
        setReservations(resv.reservations);
        setTransactions(tx.transactions);
        setOrders(ord.orders);
        // 구백엔드는 limit 파라미터를 무시하므로 클라이언트에서도 5개 상한(레일 끝은 더 보러가기 카드).
        setNewest(newestRes.products.slice(0, 5));
        setPopular(popularRes.products.slice(0, 5));
        setError(null);
      } catch {
        if (!alive) return;
        setError("대시보드 데이터를 불러오지 못했습니다. 새로고침 해주세요.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [token, wholesale, reloadCount]);

  // 종결(취소·노쇼) 예약은 오늘 카드에서 제외 — 현장 응대 대상만.
  const todayReservations = (reservations ?? []).filter(
    (r) => r.status !== "CANCELLED" && r.status !== "NO_SHOW",
  );

  const resvSelectedApi = (reservations ?? []).find((r) => r.id === resvSelectedId) ?? null;
  const resvSelected = resvSelectedApi ? toReservation(resvSelectedApi) : null;

  async function applyResvStatus(id: string, status: ReservationStatus) {
    setResvError(null);
    try {
      await bizApiFetch<{ ok: true }>(`/biz/reservations/${id}/status`, {
        method: "PATCH",
        body: { status },
        token,
      });
      setReservations((prev) =>
        prev ? prev.map((r) => (r.id === id ? { ...r, status } : r)) : prev,
      );
      return true;
    } catch (err) {
      setResvError(err instanceof Error ? err.message : "상태를 변경하지 못했습니다.");
      return false;
    }
  }

  async function confirmResvDialog() {
    if (!resvDialog) return;
    const ok = await applyResvStatus(resvDialog.target.id, resvDialog.action);
    setResvDialog(null);
    if (ok) setResvSelectedId(null);
  }
  const activeTx = (transactions ?? []).filter((t) => t.status !== "CANCELED");
  const recentOrders = (orders ?? []).slice(0, 3);

  const resvCounts =
    reservations === null
      ? null
      : {
          pending: todayReservations.filter((r) => r.status === "PENDING" || r.status === "WAITLISTED").length,
          confirmed: todayReservations.filter((r) => r.status === "CONFIRMED").length,
        };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold tracking-tight m-0">앱 현황</h1>
        <Badge tone={wholesale ? "primary" : "slate"}>{tierLabel(session.tier)}</Badge>
        <span className="text-[13px] text-caption">오늘 · KST</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <button
            onClick={() => setPurchaseOpen(true)}
            className="h-9 px-4 rounded-md bg-primary hover:bg-primary-light text-white text-[13px] font-semibold inline-flex items-center gap-1.5"
          >
            <PlusIcon className="w-4 h-4" />
            현장 매입 등록
          </button>
          <button
            onClick={() => setCouponOpen(true)}
            className="h-9 px-4 rounded-md bg-white border border-line hover:bg-surface text-body text-[13px] font-medium inline-flex items-center gap-1.5"
          >
            <TicketIcon className="w-4 h-4" />
            쿠폰 적용
          </button>
          <Link
            href="/reservations"
            className="h-9 px-4 rounded-md bg-white border border-line hover:bg-surface text-body text-[13px] font-medium inline-flex items-center gap-1.5"
          >
            <CalendarIcon className="w-4 h-4" />
            예약 확인
          </Link>
          {wholesale && (
            <Link
              href="/wholesale"
              className="h-9 px-4 rounded-md bg-white border border-line hover:bg-surface text-body text-[13px] font-medium inline-flex items-center gap-1.5"
            >
              <WholesaleIcon className="w-4 h-4" />
              도매 주문
            </Link>
          )}
        </div>
      </div>

      {error ? (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-md px-4 py-3 flex gap-2 items-center text-sm text-danger">
          <AlertCircleIcon className="w-4 h-4 shrink-0" />
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Panel
          title="오늘의 예약"
          href="/reservations"
          meta={
            resvCounts === null ? null : (
              <>
                대기 <b className="text-warn tabular-nums">{resvCounts.pending}</b> · 확정{" "}
                <b className="text-ok tabular-nums">{resvCounts.confirmed}</b>
              </>
            )
          }
        >
          {reservations === null ? (
            <LoadingRows />
          ) : todayReservations.length === 0 ? (
            <EmptyState title="오늘 예약이 없습니다" desc="고객이 앱에서 예약하면 여기에 바로 보입니다." />
          ) : (
            <ul className="m-0 p-0 list-none">
              {todayReservations.map((r) => {
                const badge = RESERVATION_BADGE[r.status] ?? { label: r.status, tone: "slate" as const };
                return (
                  <li key={r.id} className="border-t border-line first:border-t-0">
                    <button
                      onClick={() => setResvSelectedId(r.id)}
                      className="grid grid-cols-[56px_1fr_auto] items-center gap-3 px-4 py-2.5 w-full text-left hover:bg-primary/5"
                    >
                      <span className="text-[13px] font-semibold tabular-nums">{r.visitSlot ?? "—"}</span>
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium truncate">{r.customerName}</span>
                        <span className="block text-xs text-caption truncate">{r.purpose ?? "방문 예약"}</span>
                      </span>
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          title="오늘의 거래"
          href="/transactions"
          meta={transactions === null ? null : <>처리 <b className="tabular-nums">{activeTx.length}</b>건</>}
        >
          {transactions === null ? (
            <LoadingRows />
          ) : activeTx.length === 0 ? (
            <EmptyState title="오늘 거래가 없습니다" desc="현장 매입 등록으로 첫 거래를 시작하세요." />
          ) : (
            <ul className="m-0 p-0 list-none">
              {activeTx.slice(0, 7).map((t) => (
                <li key={t.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 px-4 py-2.5 border-t border-line first:border-t-0">
                  <span className={`text-xs font-semibold rounded px-2 py-0.5 border ${TX_BADGE[t.status].cls}`}>
                    {TX_BADGE[t.status].label}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium truncate">{t.customerName}</span>
                    <span className="block text-xs text-caption">오늘 {timeLabel(t.createdAt)}</span>
                  </span>
                  <span className="text-[13px] font-semibold tabular-nums">
                    {t.finalPrice !== null ? won(t.finalPrice) : "진행 중"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {wholesale && (
          <Panel title="최근 도매 주문" href="/wholesale" meta={<>도매 전용</>}>
            {orders === null ? (
              <LoadingRows />
            ) : recentOrders.length === 0 ? (
              <EmptyState title="도매 주문이 없습니다" desc="본사 주문에서 카탈로그를 확인해 보세요." />
            ) : (
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-left text-[12px] text-caption">
                    <th className="px-4 py-2 font-medium border-b border-line whitespace-nowrap">주문일</th>
                    <th className="px-2 py-2 font-medium border-b border-line">상품</th>
                    <th className="px-2 py-2 font-medium border-b border-line text-right whitespace-nowrap">수량</th>
                    <th className="px-4 py-2 font-medium border-b border-line text-right whitespace-nowrap">상태</th>
                  </tr>
                </thead>
                <tbody>
                  {recentOrders.map((o) => (
                    <tr key={o.id} className="border-b border-line last:border-b-0">
                      <td className="px-4 py-2 tabular-nums whitespace-nowrap text-caption">
                        {new Date(o.createdAt).toLocaleDateString("ko-KR", { month: "2-digit", day: "2-digit" })}
                      </td>
                      <td className="px-2 py-2 max-w-0 w-full truncate">{o.productName}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{o.quantity}</td>
                      <td className="px-4 py-2 text-right">
                        <Badge tone={ORDER_BADGE[o.status].tone}>{ORDER_BADGE[o.status].label}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        )}

        {/* 신상품·잘 팔리는 제품 — 도매 주문으로 이어지는 바로가기 */}
        {wholesale && <ProductTabsCard newest={newest} popular={popular} />}
      </div>

      {/* 원페이지 매입 모달 — 접수 완료 시 이어서 감정·완료(DetailPanel)까지 대시보드에서 처리 */}
      <AnimatePresence>
      {purchaseOpen && (
        <ScrollDialog
          key="purchase"
          label="현장 매입 등록"
          className="w-full max-w-5xl bg-surface rounded-md shadow-[0_8px_24px_rgb(17_24_39/0.18)] p-5 md:p-7 flex flex-col gap-5 relative"
        >
              {/* 닫기는 RegistrationForm 헤더의 cancelLabel("닫기") 버튼 하나만 사용 — X 중복 제거 */}
              <RegistrationForm
                token={token}
                reservationId={null}
                initialPhone={null}
                cancelLabel="닫기"
                onCancel={() => setPurchaseOpen(false)}
                onCreated={(id) => {
                  setPurchaseOpen(false);
                  setPurchaseTxId(id);
                  setReloadCount((n) => n + 1);
                }}
              />
        </ScrollDialog>
      )}
      </AnimatePresence>

      <AnimatePresence>
      {purchaseTxId && (
        <DetailPanel
          key="purchase-tx"
          token={token}
          id={purchaseTxId}
          onClose={() => setPurchaseTxId(null)}
          onChanged={() => setReloadCount((n) => n + 1)}
        />
      )}
      </AnimatePresence>

      {/* 예약 바로 처리 — 오늘 예약 행 클릭 시 */}
      <AnimatePresence>
      {resvSelected && (
        <ReservationDetailPanel
          key="resv-detail"
          reservation={resvSelected}
          onClose={() => {
            setResvSelectedId(null);
            setResvError(null);
          }}
          onConfirm={() => {
            void applyResvStatus(resvSelected.id, "CONFIRMED").then((ok) => {
              if (ok) setResvSelectedId(null);
            });
          }}
          onComplete={() => {
            void applyResvStatus(resvSelected.id, "COMPLETED").then((ok) => {
              if (ok) setResvSelectedId(null);
            });
          }}
          onNoShow={() => setResvDialog({ action: "NO_SHOW", target: resvSelected })}
          onCancel={() => setResvDialog({ action: "CANCELLED", target: resvSelected })}
        />
      )}
      </AnimatePresence>
      {resvError && resvSelected && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-red-50 border border-red-200 rounded-md px-4 py-3 text-sm text-red-700 font-medium shadow-lg">
          {resvError}
        </div>
      )}
      <AnimatePresence>
      {resvDialog && (
        <ReservationConfirmDialog
          key="resv-confirm"
          action={resvDialog.action}
          target={resvDialog.target}
          onClose={() => setResvDialog(null)}
          onConfirm={() => void confirmResvDialog()}
        />
      )}
      </AnimatePresence>

      {/* 쿠폰 적용 모달 — 조회·검증·거래 적용 */}
      <AnimatePresence>
      {couponOpen && (
        <ScrollDialog
          key="coupon"
          label="쿠폰 적용"
          className="w-full max-w-3xl bg-surface rounded-md shadow-[0_8px_24px_rgb(17_24_39/0.18)] p-6 md:p-9 flex flex-col gap-6 relative"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold m-0">쿠폰 적용</h2>
            <button
              aria-label="닫기"
              onClick={() => setCouponOpen(false)}
              className="w-10 h-10 rounded-md bg-white border border-line hover:bg-slate-100 grid place-items-center text-body"
            >
              <XIcon className="w-[18px] h-[18px]" />
            </button>
          </div>
          <CouponApplyWidget token={token} onApplied={() => setReloadCount((n) => n + 1)} />
        </ScrollDialog>
      )}
      </AnimatePresence>
    </>
  );
}

/**
 * 앱 현황의 한 칸: 머리줄(제목·숫자·전체보기)과 줄 목록. 둥근 카드 대신 칸 선으로 나눈 판.
 * @param title 칸 제목
 * @param href 전체보기 주소
 * @param meta 머리줄 오른쪽 숫자(불러오기 전 null)
 * @param children 줄 목록
 * @returns 칸
 */
function Panel({
  title,
  href,
  meta,
  children,
}: {
  title: string;
  href: string;
  meta: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-white border border-line rounded-md flex flex-col min-w-0">
      <div className="h-11 px-4 flex items-center gap-3 border-b border-line bg-surface rounded-t-md">
        <h2 className="text-[14px] font-semibold m-0">{title}</h2>
        {meta ? <span className="text-[12px] text-caption">{meta}</span> : null}
        <Link
          href={href}
          className="ml-auto inline-flex items-center gap-0.5 text-primary text-[12px] font-medium px-2 py-1 rounded hover:bg-primary/5"
        >
          전체보기
          <ChevronRightIcon className="w-3.5 h-3.5" />
        </Link>
      </div>
      <div className="flex-1">{children}</div>
    </section>
  );
}

/** 신상품 · 잘 팔리는 제품 탭 카드 — 각 5개 가로 레일, 카드 클릭 시 도매 카탈로그로 이동. */
function ProductTabsCard({
  newest,
  popular,
}: {
  newest: ApiProduct[] | null;
  popular: ApiProduct[] | null;
}) {
  const [tab, setTab] = useState<"newest" | "popular">("newest");
  const railRef = useRef<HTMLDivElement | null>(null);
  const products = tab === "newest" ? newest : popular;
  const showOrderCount = tab === "popular";
  const emptyDesc =
    tab === "newest"
      ? "새로 등록된 상품이 없습니다."
      : "발주 데이터가 쌓이면 인기 상품이 표시됩니다.";

  /** 탭 전환 시 레일을 처음으로 되돌린다. */
  function handleTabChange(next: "newest" | "popular") {
    setTab(next);
    railRef.current?.scrollTo({ left: 0 });
  }

  return (
    <section className="bg-white border border-line rounded-md flex flex-col min-w-0">
      <div className="h-11 px-3 flex items-center justify-between gap-3 border-b border-line bg-surface rounded-t-md">
        <div className="flex bg-white border border-line rounded-md p-0.5 gap-0.5" role="tablist" aria-label="상품 고르기">
          <button
            onClick={() => handleTabChange("newest")}
            role="tab"
            aria-selected={tab === "newest"}
            className={`h-7 px-3 rounded text-[12px] transition ${
              tab === "newest" ? "bg-primary/10 text-primary font-semibold" : "text-caption hover:text-body"
            }`}
          >
            신상품
          </button>
          <button
            onClick={() => handleTabChange("popular")}
            role="tab"
            aria-selected={tab === "popular"}
            className={`h-7 px-3 rounded text-[12px] transition ${
              tab === "popular" ? "bg-primary/10 text-primary font-semibold" : "text-caption hover:text-body"
            }`}
          >
            잘 팔리는 제품
          </button>
        </div>
        <Link
          href="/wholesale"
          className="inline-flex items-center gap-0.5 text-primary text-[12px] font-medium px-2 py-1 rounded hover:bg-primary/5 shrink-0"
        >
          전체보기
          <ChevronRightIcon className="w-3.5 h-3.5" />
        </Link>
      </div>
      {products === null ? (
        <LoadingRows />
      ) : products.length === 0 ? (
        <EmptyState title="상품이 없습니다" desc={emptyDesc} />
      ) : (
        <div className="relative p-4">
          <div
            ref={railRef}
            className="flex gap-3 overflow-x-auto pb-2"
          >
          {products.map((p) => (
            <Link
              key={p.id}
              href="/wholesale"
              className="w-[148px] shrink-0 flex flex-col gap-2 group"
            >
              <div className="relative w-full aspect-[4/3] rounded-md bg-surface grid place-items-center text-caption overflow-hidden border border-line">
                {p.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- 외부(R2) 이미지, 크기 미고정
                  <img src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
                ) : (
                  <WholesaleIcon className="w-8 h-8" />
                )}
                {showOrderCount && (p.orderCount ?? 0) > 0 ? (
                  <span className="absolute top-2 right-2 text-[11px] font-semibold text-white bg-primary rounded px-1.5 py-0.5">
                    발주 {p.orderCount}
                  </span>
                ) : null}
              </div>
              <div className="text-sm font-semibold truncate group-hover:text-primary">{p.name}</div>
              <div className="flex items-center justify-between -mt-1">
                {p.priceUnavailableReason ? (
                  <span className="text-[12px] font-bold text-caption" title={p.priceUnavailableReason}>
                    가격 산출 불가
                  </span>
                ) : (
                  <span className="text-sm font-bold tabular-nums">{won(p.unitPrice)}</span>
                )}
                <span className="text-[11px] font-semibold text-caption">
                  {p.stock > 0 ? `재고 ${p.stock}` : "발주 가능"}
                </span>
              </div>
            </Link>
          ))}
          {/* 레일 끝 — 더 보러가기 카드 */}
          <Link
            href="/wholesale"
            className="w-[148px] shrink-0 aspect-[4/3] self-start rounded-md border border-line bg-surface hover:border-primary-light flex flex-col items-center justify-center gap-2 group"
          >
            <span className="w-9 h-9 rounded-full bg-primary/5 grid place-items-center text-primary">
              <ChevronRightIcon className="w-4 h-4" />
            </span>
            <span className="text-xs font-bold text-body group-hover:text-primary">더 보러가기</span>
          </Link>
          </div>

        </div>
      )}
    </section>
  );
}

/** 로딩 자리 — 줄 3개. */
function LoadingRows() {
  return (
    <div className="flex flex-col gap-2 p-4" aria-busy="true" aria-label="불러오는 중">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-9 rounded bg-slate-100 animate-pulse" />
      ))}
    </div>
  );
}

function EmptyState({ title, desc }: { title: string; desc: string }) {
  return (
    <p className="m-0 px-4 py-5 text-[13px] text-caption">
      <span className="text-body font-medium">{title}</span> · {desc}
    </p>
  );
}
