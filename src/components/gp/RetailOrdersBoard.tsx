"use client";

import Link from "next/link";
import { StageBar } from "@/components/gp/frame/StageBar";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { CustomerPicker } from "@/components/gp/CustomerPicker";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_PURITY_CODES,
  GP_RETAIL_STAGE_LABEL,
  type GpCatalogProduct,
  type GpRetailOrderLine,
  type GpRetailStage,
  type GpRetailView,
  type GpSupplierRow,
} from "@/lib/gp";

const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";
const cell = "h-7 px-1.5 rounded border border-line bg-white w-full text-[12px]";

type ListResponse = { lines: GpRetailOrderLine[]; total: number; page: number; pageSize: number };

/** 예정 목록이 보는 날짜 칸(달력·기간 거르개 기준). */
const VIEW_DATE: Record<GpRetailView, { key: keyof GpRetailOrderLine; label: string }> = {
  all: { key: "receivedOn", label: "접수일" },
  deleted: { key: "receivedOn", label: "접수일" },
  "due-order": { key: "dueOrderOn", label: "발주예정일" },
  "due-in": { key: "dueInOn", label: "입고예정일" },
  "due-visit": { key: "visitOn", label: "고객방문일" },
};

const STAGE_CLASS: Record<GpRetailStage, string> = {
  RECEIVED: "bg-slate-100 text-slate-700",
  ORDERED: "bg-primary/5 text-primary",
  ARRIVED: "bg-emerald-50 text-emerald-700",
  DELIVERED: "bg-violet-50 text-violet-700",
  CANCELED: "bg-red-50 text-red-600",
};

type BulkField = "stage" | "receivedOn" | "orderedOn" | "dueInOn" | "visitOn" | "customerId" | "qty" | "supplierId";
const BULK_LABEL: Record<BulkField, string> = {
  stage: "단계",
  receivedOn: "접수일",
  orderedOn: "발주일",
  dueInOn: "입고예정일",
  visitOn: "고객방문일",
  customerId: "고객",
  qty: "수량",
  supplierId: "매입처",
};

/**
 * 오늘(KST) YYYY-MM-DD.
 * @returns 날짜 글자
 */
function kstToday(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}

/**
 * 달의 첫날·마지막 날.
 * @param month YYYY-MM
 * @returns [첫날, 마지막 날]
 */
function monthRange(month: string): [string, string] {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${month}-01`, `${month}-${String(last).padStart(2, "0")}`];
}

type Props = { view: GpRetailView; title: string; kind?: "ORDER" | "REPAIR" };

/**
 * 소매 주문 공통 화면 — 주문 목록·발주예정·입고예정·고객방문예정(입고고객)·삭제주문이 view 만 바꿔 쓴다.
 * 목록은 줄 단위(골드펜 주문관리 격자), 예정 목록은 달력으로도 본다.
 * @param props view(목록 종류)·제목
 * @returns 주문 화면
 */
export function RetailOrdersBoard({ view, title, kind = "ORDER" }: Props) {
  const { token } = useBizSession();
  const dateMeta = VIEW_DATE[view];
  const isDue = view === "due-order" || view === "due-in" || view === "due-visit";

  const [mode, setMode] = useState<"list" | "calendar">("list");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [month, setMonth] = useState(() => kstToday().slice(0, 7));
  const [stage, setStage] = useState<"" | GpRetailStage>("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<ListResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<GpSupplierRow[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [bulkField, setBulkField] = useState<BulkField>("stage");
  const [bulkValue, setBulkValue] = useState("");
  const [bulkCustomer, setBulkCustomer] = useState<{ id: string; name: string } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [stocking, setStocking] = useState<GpRetailOrderLine | null>(null);
  const [deleting, setDeleting] = useState<GpRetailOrderLine | null>(null);
  const [deleteReason, setDeleteReason] = useState("");

  useEffect(() => {
    let cancelled = false;
    void bizApiFetch<{ suppliers: GpSupplierRow[] }>("/biz/gp/suppliers", { token })
      .then((r) => {
        if (!cancelled) setSuppliers(r.suppliers);
      })
      .catch(() => {
        // 매입처 목록이 비어도 주문은 볼 수 있다.
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ view, kind });
    let path = "/biz/gp/orders";
    if (mode === "calendar" && isDue) {
      const [f, t] = monthRange(month);
      params.set("from", f);
      params.set("to", t);
      path = "/biz/gp/orders/calendar";
    } else {
      params.set("page", String(page));
      params.set("pageSize", "100");
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (stage) params.set("stage", stage);
    }
    void bizApiFetch<ListResponse>(`${path}?${params.toString()}`, { token })
      .then((r) => {
        if (!cancelled) {
          setData(r);
          setLoadError(null);
          setChecked(new Set());
        }
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e instanceof BizApiError ? e.message : "주문을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, view, kind, mode, isDue, month, page, from, to, stage, reload]);

  const rows = useMemo(() => data?.lines ?? [], [data]);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  const applyBulk = useCallback(() => {
    if (checked.size === 0) return;
    let value: unknown = bulkValue;
    if (bulkField === "customerId") {
      if (!bulkCustomer) {
        setFlash("바꿀 고객을 고르세요.");
        return;
      }
      value = bulkCustomer.id;
    }
    if (bulkField === "qty") value = Number(bulkValue);
    if ((bulkField === "stage" || bulkField === "receivedOn" || bulkField === "qty") && !bulkValue) {
      setFlash(`${BULK_LABEL[bulkField]} 값을 넣으세요.`);
      return;
    }
    void bizApiFetch<{ updated: number }>("/biz/gp/orders/lines/bulk", {
      method: "PATCH",
      token,
      body: { lineIds: [...checked], [bulkField]: value },
    })
      .then((r) => {
        setFlash(`${r.updated}줄의 ${BULK_LABEL[bulkField]}을(를) 바꿨습니다.`);
        setReload((n) => n + 1);
      })
      .catch((e) => setFlash(e instanceof BizApiError ? e.message : "일괄 변경에 실패했습니다."));
  }, [checked, bulkField, bulkValue, bulkCustomer, token]);

  const restore = useCallback(
    (l: GpRetailOrderLine) => {
      void bizApiFetch(`/biz/gp/orders/${l.orderId}/restore`, { method: "POST", token })
        .then(() => {
          setFlash(`주문 ${l.orderNo} 을(를) 되살렸습니다.`);
          setReload((n) => n + 1);
        })
        .catch((e) => setFlash(e instanceof BizApiError ? e.message : "되살리지 못했습니다."));
    },
    [token],
  );

  const submitDelete = useCallback(() => {
    if (!deleting || !deleteReason.trim()) return;
    void bizApiFetch(`/biz/gp/orders/${deleting.orderId}/delete`, {
      method: "POST",
      token,
      body: { reason: deleteReason.trim() },
    })
      .then(() => {
        setFlash(`주문 ${deleting.orderNo} 을(를) 삭제했습니다. 삭제주문에서 되살릴 수 있습니다.`);
        setDeleting(null);
        setReload((n) => n + 1);
      })
      .catch((e) => setFlash(e instanceof BizApiError ? e.message : "삭제하지 못했습니다."));
  }, [deleting, deleteReason, token]);

  const calendarCells = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const out: Array<string | null> = Array.from({ length: firstDow }, () => null);
    for (let d = 1; d <= last; d += 1) out.push(`${month}-${String(d).padStart(2, "0")}`);
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [month]);

  const calendarMode = mode === "calendar" && isDue;
  const modeToggle = isDue ? (
    <div className="inline-flex rounded-md border border-line overflow-hidden">
      {(["list", "calendar"] as const).map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => setMode(m)}
          className={`h-8 px-3 ${mode === m ? "bg-primary text-white font-bold" : "bg-white hover:bg-surface"}`}
        >
          {m === "list" ? "목록" : "달력"}
        </button>
      ))}
    </div>
  ) : null;
  const headButtons = (
    <div className="ml-auto flex items-center gap-1.5">
      <button type="button" onClick={() => setReload((n) => n + 1)} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
        새로고침
      </button>
      {view === "all" ? (
        <button type="button" onClick={() => setCreating(true)} className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold">
          {kind === "REPAIR" ? "수리 접수" : "주문 등록"}
        </button>
      ) : null}
    </div>
  );
  const bulkBar =
    checked.size > 0 && view !== "deleted" ? (
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]">
        <b>체크된 {checked.size}줄</b>
        <select aria-label="바꿀 칸" value={bulkField} onChange={(e) => { setBulkField(e.target.value as BulkField); setBulkValue(""); }} className={dd}>
          {(Object.keys(BULK_LABEL) as BulkField[]).map((f) => (
            <option key={f} value={f}>
              {BULK_LABEL[f]}
            </option>
          ))}
        </select>
        {bulkField === "stage" ? (
          <select aria-label="새 단계" value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} className={dd}>
            <option value="">고르세요</option>
            {(["RECEIVED", "ORDERED", "ARRIVED", "CANCELED"] as GpRetailStage[]).map((s) => (
              <option key={s} value={s}>
                {GP_RETAIL_STAGE_LABEL[s]}
              </option>
            ))}
          </select>
        ) : bulkField === "supplierId" ? (
          <select aria-label="새 매입처" value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} className={dd}>
            <option value="">(비움)</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : bulkField === "customerId" ? (
          <div className="w-72">
            <CustomerPicker token={token} value={bulkCustomer} onChange={setBulkCustomer} />
          </div>
        ) : bulkField === "qty" ? (
          <input aria-label="새 수량" inputMode="numeric" value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} className="h-8 w-20 px-2 rounded-md border border-line" />
        ) : (
          <input type="date" aria-label="새 날짜" value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} className={dd} />
        )}
        <button type="button" onClick={applyBulk} className="h-8 px-3 rounded-md bg-primary text-white font-bold hover:bg-primary-light">
          바꾸기
        </button>
      </div>
    ) : null;

  const columns: Array<GpColumn<GpRetailOrderLine>> = [
    { key: "no", head: "주문", cell: (r) => <span className="tabular-nums">{r.orderNo}-{r.lineNo}</span>, text: (r) => `${r.orderNo}-${r.lineNo}` },
    {
      key: "stage",
      head: "단계",
      align: "c",
      cell: (r) => <span className={`px-1.5 py-0.5 rounded font-semibold ${STAGE_CLASS[r.stage]}`}>{GP_RETAIL_STAGE_LABEL[r.stage]}</span>,
      text: (r) => GP_RETAIL_STAGE_LABEL[r.stage],
    },
    { key: "recv", head: "접수일", cell: (r) => r.receivedOn },
    { key: "cust", head: "고객", cell: (r) => <span className="font-semibold">{r.customerName ?? "(삭제된 고객)"}</span>, text: (r) => r.customerName ?? "" },
    {
      key: "photo",
      head: "사진",
      align: "c",
      cell: (r) =>
        r.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- R2 공개 주소, next/image 원격 설정 밖
          <img src={r.photoUrl} alt={r.modelName ?? "모델 사진"} loading="lazy" className="w-9 h-9 object-cover rounded border border-line inline-block" />
        ) : (
          <span className="text-caption">—</span>
        ),
      text: () => "",
    },
    { key: "model", head: "모델", cell: (r) => r.modelName ?? "—" },
    { key: "cat", head: "분류", cell: (r) => r.category ?? "—" },
    { key: "mat", head: "재질", cell: (r) => r.material ?? "—" },
    { key: "color", head: "색상", cell: (r) => r.color ?? "—" },
    { key: "qty", head: "수량", align: "r", cell: (r) => r.qty, sum: (rs) => rs.reduce((a, r) => a + r.qty, 0) },
    { key: "stone", head: "메인/보조", group: "스톤", cell: (r) => [r.stoneMain, r.stoneSub].filter(Boolean).join(" / ") || "—" },
    { key: "size", head: "사이즈", cell: (r) => r.size ?? "—" },
    { key: "sup", head: "매입처", cell: (r) => r.supplierName ?? "—" },
    { key: "dueOrder", head: "발주예정", group: "날짜", cell: (r) => r.dueOrderOn ?? "—" },
    { key: "ordered", head: "발주일", group: "날짜", cell: (r) => r.orderedOn ?? "—" },
    { key: "dueIn", head: "입고예정", group: "날짜", cell: (r) => r.dueInOn ?? "—" },
    { key: "arrived", head: "입고일", group: "날짜", cell: (r) => r.arrivedOn ?? "—" },
    { key: "visit", head: "방문일", group: "날짜", cell: (r) => r.visitOn ?? "—" },
    {
      key: "item",
      head: "재고",
      cell: (r) =>
        r.itemSerial ? (
          <Link href={`/gp/inventory/${encodeURIComponent(r.itemSerial)}`} className="text-primary hover:underline tabular-nums">
            {r.itemSerial}
          </Link>
        ) : (
          "—"
        ),
      text: (r) => r.itemSerial ?? "",
    },
    {
      key: "memo",
      head: "비고",
      cell: (r) => (
        <span className="block max-w-[200px] truncate" title={r.memo ?? undefined}>
          {r.memo ?? "—"}
        </span>
      ),
      text: (r) => r.memo ?? "",
    },
    {
      key: "act",
      head: "",
      align: "r",
      cell: (r) =>
        view === "deleted" ? (
          <button type="button" onClick={() => restore(r)} className="h-7 px-2 rounded-md border border-line hover:bg-surface">
            되살리기
          </button>
        ) : (
          <>
            {kind === "ORDER" && !r.gpItemId && r.stage !== "CANCELED" && r.stage !== "DELIVERED" ? (
              <button type="button" onClick={() => setStocking(r)} className="h-7 px-2 rounded-md border border-line hover:bg-surface">
                재고등록
              </button>
            ) : null}
            {r.gpItemId && r.itemStatus === "IN_STOCK" ? (
              <Link href={`/gp/sales/new?kind=CASH&customerId=${encodeURIComponent(r.customerId)}&serial=${encodeURIComponent(r.itemSerial ?? "")}`} className="ml-1 h-7 px-2 inline-flex items-center rounded-md border border-line hover:bg-surface" title="판매 등록 화면에서 이 재고 번호로 판매합니다">
                판매등록
              </Link>
            ) : null}
            {view === "all" && r.lineNo === 1 && !r.gpItemId ? (
              <button
                type="button"
                onClick={() => {
                  setDeleteReason("");
                  setDeleting(r);
                }}
                className="ml-1 h-7 px-2 rounded-md border border-line hover:bg-surface text-red-700"
              >
                주문삭제
              </button>
            ) : null}
          </>
        ),
      text: () => "",
    },
  ];

  return (
    <>
      {calendarMode ? (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-4 pt-3 pb-2 border-b border-line bg-white flex flex-col gap-1.5">
            <h1 className="m-0 text-xl font-bold tracking-tight">{title}</h1>
            <div className="flex flex-wrap items-center gap-1.5">
              {modeToggle}
              <input type="month" aria-label="달" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className={dd} />
              <span className="text-caption text-[12px]">
                {dateMeta.label} 기준 · {data === null ? "불러오는 중…" : `${data.total.toLocaleString()}줄`}
              </span>
              {headButtons}
            </div>
            {flash ? (
              <p role="status" className="m-0 text-[12px] text-primary">
                {flash}
              </p>
            ) : null}
          </div>
          <div className="flex-1 overflow-auto bg-white">
            {loadError ? (
              <div className="p-6 text-center text-red-600">{loadError}</div>
            ) : (
              <div className="p-3">
                <div className="grid grid-cols-7 border-l border-t border-line min-w-[840px]">
                  {["일", "월", "화", "수", "목", "금", "토"].map((w) => (
                    <div key={w} className="px-2 py-1 border-r border-b border-line text-[12px] font-bold bg-surface text-caption">
                      {w}
                    </div>
                  ))}
                  {calendarCells.map((day, i) => {
                    const items = day ? rows.filter((r) => r[dateMeta.key] === day) : [];
                    return (
                      <div key={day ?? `b-${i}`} className={`min-h-[96px] px-1.5 py-1 border-r border-b border-line ${day ? "" : "bg-surface/50"}`}>
                        {day ? <div className="text-[12px] font-bold tabular-nums">{Number(day.slice(8))}</div> : null}
                        <ul className="space-y-0.5">
                          {items.map((r) => (
                            <li key={r.lineId} className={`px-1 rounded text-[11px] truncate ${STAGE_CLASS[r.stage]}`} title={`${r.customerName ?? ""} ${r.modelName ?? ""}`}>
                              {r.customerName ?? "—"} · {r.modelName ?? "—"}
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <GpListPage
          title={title}
          filters={
            <>
              {modeToggle}
              <span className="text-[12px] font-bold text-caption">{dateMeta.label}</span>
              <input type="date" aria-label="시작일" value={from} onChange={(e) => { setPage(1); setFrom(e.target.value); }} className={dd} />
              <span className="text-caption">~</span>
              <input type="date" aria-label="종료일" value={to} onChange={(e) => { setPage(1); setTo(e.target.value); }} className={dd} />
              {headButtons}
            </>
          }
          search={
            view === "all" || view === "deleted" ? (
              <StageBar<GpRetailStage>
                label="주문 단계"
                steps={(["RECEIVED", "ORDERED", "ARRIVED", "DELIVERED"] as const).map((v) => [v, GP_RETAIL_STAGE_LABEL[v]])}
                extra={[["CANCELED", GP_RETAIL_STAGE_LABEL.CANCELED]]}
                value={stage}
                onChange={(v) => {
                  setPage(1);
                  setStage(v);
                }}
              />
            ) : null
          }
          total={data?.total ?? null}
          columns={columns}
          rows={rows}
          rowKey={(r) => r.lineId}
          loading={data === null && !loadError}
          error={loadError}
          empty={view === "all" ? "주문이 없습니다. 주문 등록으로 첫 주문을 넣으세요." : "해당하는 주문 줄이 없습니다."}
          checked={view !== "deleted" ? checked : undefined}
          onChecked={view !== "deleted" ? setChecked : undefined}
          flash={flash}
          sumLabel="이 쪽 합계"
          below={bulkBar}
          page={page - 1}
          pages={totalPages}
          onPage={(n) => setPage(n + 1)}
          startNo={data ? (data.page - 1) * data.pageSize + 1 : 1}
        />
      )}

      {creating ? (
        <OrderCreateModal
          token={token}
          kind={kind}
          suppliers={suppliers}
          onClose={() => setCreating(false)}
          onSaved={(n) => {
            setCreating(false);
            setFlash(`주문 ${n} 을(를) 등록했습니다.`);
            setReload((x) => x + 1);
          }}
        />
      ) : null}
      {stocking ? (
        <RegisterStockModal
          token={token}
          line={stocking}
          onClose={() => setStocking(null)}
          onSaved={(serial) => {
            setStocking(null);
            setFlash(`재고 ${serial} 로 등록했습니다.`);
            setReload((x) => x + 1);
          }}
        />
      ) : null}
      {deleting ? (
        <div className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center" onMouseDown={() => setDeleting(null)}>
          <div role="dialog" aria-modal="true" aria-label="주문 삭제" className="w-[400px] bg-white rounded-lg border border-line shadow-xl p-4" onMouseDown={(e) => e.stopPropagation()}>
            <h2 className="font-bold text-[14px] mb-1">주문 {deleting.orderNo} 삭제</h2>
            <p className="text-caption text-[12px] mb-2">주문의 모든 줄이 삭제주문으로 옮겨집니다. 되살릴 수 있습니다.</p>
            <input autoFocus aria-label="삭제 사유" value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} placeholder="사유 (예: 고객 취소)" className="h-8 px-2 rounded-md border border-line w-full" />
            <div className="mt-3 flex justify-end gap-1.5">
              <button type="button" onClick={() => setDeleting(null)} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
                취소
              </button>
              <button type="button" disabled={!deleteReason.trim()} onClick={submitDelete} className="h-8 px-4 rounded-md bg-red-600 hover:bg-red-500 text-white font-bold disabled:opacity-50">
                삭제
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

type LineForm = {
  modelName: string;
  category: string;
  material: string;
  color: string;
  qty: string;
  stoneMain: string;
  stoneSub: string;
  size: string;
  supplierId: string;
  dueInOn: string;
  visitOn: string;
  memo: string;
};

const EMPTY_LINE: LineForm = {
  modelName: "",
  category: "",
  material: "",
  color: "",
  qty: "1",
  stoneMain: "",
  stoneSub: "",
  size: "",
  supplierId: "",
  dueInOn: "",
  visitOn: "",
  memo: "",
};

/**
 * 주문 등록 창 — 고객을 먼저 고르고 20줄 격자에 모델을 쓴다. 모델이 빈 줄은 보내지 않는다.
 * @param props 토큰·매입처 목록·닫기/저장 콜백
 * @returns 모달
 */
function OrderCreateModal({
  token,
  kind,
  suppliers,
  onClose,
  onSaved,
}: {
  token: string;
  kind: "ORDER" | "REPAIR";
  suppliers: GpSupplierRow[];
  onClose: () => void;
  onSaved: (orderNo: number) => void;
}) {
  const [customer, setCustomer] = useState<{ id: string; name: string } | null>(null);
  const [receivedOn, setReceivedOn] = useState(kstToday);
  const [dueOrderOn, setDueOrderOn] = useState("");
  const [memo, setMemo] = useState("");
  const [lines, setLines] = useState<LineForm[]>(() => Array.from({ length: 20 }, () => ({ ...EMPTY_LINE })));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setLine = (i: number, k: keyof LineForm, v: string) =>
    setLines((prev) => prev.map((l, j) => (j === i ? { ...l, [k]: v } : l)));

  const save = () => {
    if (!customer) {
      setError("고객을 먼저 고르세요.");
      return;
    }
    const filled = lines.filter((l) => l.modelName.trim());
    if (filled.length === 0) {
      setError("모델을 한 줄 이상 쓰세요.");
      return;
    }
    const body = {
      customerId: customer.id,
      kind,
      receivedOn,
      dueOrderOn: dueOrderOn || undefined,
      memo: memo.trim() || undefined,
      lines: filled.map((l) => ({
        modelName: l.modelName.trim(),
        category: l.category.trim() || undefined,
        material: l.material.trim() || undefined,
        color: l.color.trim() || undefined,
        qty: Number(l.qty) || 1,
        stoneMain: l.stoneMain.trim() || undefined,
        stoneSub: l.stoneSub.trim() || undefined,
        size: l.size.trim() || undefined,
        supplierId: l.supplierId || undefined,
        dueInOn: l.dueInOn || undefined,
        visitOn: l.visitOn || undefined,
        memo: l.memo.trim() || undefined,
      })),
    };
    setSaving(true);
    setError(null);
    void bizApiFetch<GpRetailOrderLine[]>("/biz/gp/orders", { method: "POST", token, body })
      .then((r) => onSaved(r[0]?.orderNo ?? 0))
      .catch((e) => setError(e instanceof BizApiError ? e.message : "주문 등록에 실패했습니다."))
      .finally(() => setSaving(false));
  };

  const th = "px-1 py-1 text-left font-bold text-[11px] text-caption whitespace-nowrap";
  return (
    <div className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label="주문 등록" className="w-[1280px] max-w-[96vw] max-h-[94vh] overflow-y-auto bg-white rounded-lg border border-line shadow-xl p-4" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="font-bold text-[14px] mb-3">주문 등록</h2>
        <div className="grid grid-cols-[2fr_1fr_1fr_2fr] gap-3 mb-3">
          <div>
            <div className="text-[12px] font-bold text-caption">고객 *</div>
            <CustomerPicker token={token} value={customer} onChange={setCustomer} />
          </div>
          <label className="block">
            <div className="text-[12px] font-bold text-caption">접수일 *</div>
            <input type="date" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} className="h-8 px-2 rounded-md border border-line w-full" />
          </label>
          <label className="block">
            <div className="text-[12px] font-bold text-caption">발주예정일</div>
            <input type="date" value={dueOrderOn} onChange={(e) => setDueOrderOn(e.target.value)} className="h-8 px-2 rounded-md border border-line w-full" />
          </label>
          <label className="block">
            <div className="text-[12px] font-bold text-caption">메모</div>
            <input value={memo} onChange={(e) => setMemo(e.target.value)} className="h-8 px-2 rounded-md border border-line w-full" />
          </label>
        </div>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={th}>No</th>
              <th className={th}>모델 *</th>
              <th className={th}>분류</th>
              <th className={th}>재질</th>
              <th className={th}>색상</th>
              <th className={th}>수량</th>
              <th className={th}>스톤 메인</th>
              <th className={th}>스톤 보조</th>
              <th className={th}>사이즈</th>
              <th className={th}>매입처</th>
              <th className={th}>입고예정일</th>
              <th className={th}>고객방문일</th>
              <th className={th}>비고</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td className="px-1 text-[11px] text-caption tabular-nums">{i + 1}</td>
                {(["modelName", "category", "material", "color"] as const).map((k) => (
                  <td key={k} className="px-0.5 py-0.5">
                    <input aria-label={`${i + 1}번 ${k}`} value={l[k]} onChange={(e) => setLine(i, k, e.target.value)} className={cell} />
                  </td>
                ))}
                <td className="px-0.5 py-0.5 w-14">
                  <input aria-label={`${i + 1}번 수량`} inputMode="numeric" value={l.qty} onChange={(e) => setLine(i, "qty", e.target.value)} className={cell} />
                </td>
                {(["stoneMain", "stoneSub", "size"] as const).map((k) => (
                  <td key={k} className="px-0.5 py-0.5">
                    <input aria-label={`${i + 1}번 ${k}`} value={l[k]} onChange={(e) => setLine(i, k, e.target.value)} className={cell} />
                  </td>
                ))}
                <td className="px-0.5 py-0.5">
                  <select aria-label={`${i + 1}번 매입처`} value={l.supplierId} onChange={(e) => setLine(i, "supplierId", e.target.value)} className={cell}>
                    <option value="">—</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </td>
                {(["dueInOn", "visitOn"] as const).map((k) => (
                  <td key={k} className="px-0.5 py-0.5">
                    <input type="date" aria-label={`${i + 1}번 ${k}`} value={l[k]} onChange={(e) => setLine(i, k, e.target.value)} className={cell} />
                  </td>
                ))}
                <td className="px-0.5 py-0.5">
                  <input aria-label={`${i + 1}번 비고`} value={l.memo} onChange={(e) => setLine(i, "memo", e.target.value)} className={cell} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {error ? <div className="mt-2 text-red-600 text-[12px]">{error}</div> : null}
        <div className="mt-3 flex justify-end gap-1.5">
          <button type="button" onClick={onClose} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
            취소
          </button>
          <button type="button" disabled={saving} onClick={save} className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
            {saving ? "저장 중…" : "주문 저장"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * 재고등록 창 — 주문 줄을 매장 재고 개체로. 카다로그 모델을 고르거나 새 모델 이름·순도를 쓴다.
 * @param props 토큰·대상 줄·닫기/저장 콜백
 * @returns 모달
 */
function RegisterStockModal({
  token,
  line,
  onClose,
  onSaved,
}: {
  token: string;
  line: GpRetailOrderLine;
  onClose: () => void;
  onSaved: (serial: string) => void;
}) {
  const [products, setProducts] = useState<GpCatalogProduct[]>([]);
  const [productId, setProductId] = useState(line.gpProductId ?? "");
  const [newName, setNewName] = useState(line.modelName ?? "");
  const [metal, setMetal] = useState<"GOLD" | "SILVER">("GOLD");
  const [purity, setPurity] = useState("");
  const [weight, setWeight] = useState("");
  const [cost, setCost] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void bizApiFetch<{ products: GpCatalogProduct[] }>("/biz/gp/products", { token })
      .then((r) => {
        if (!cancelled) setProducts(r.products);
      })
      .catch(() => {
        // 카다로그가 비어도 새 모델로 등록할 수 있다.
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const save = () => {
    const w = Number(weight);
    if (!weight.trim() || !Number.isFinite(w) || w < 0) {
      setError("총중량(g)을 숫자로 넣으세요.");
      return;
    }
    if (!productId && (!newName.trim() || !purity)) {
      setError("카다로그 모델을 고르거나, 새 모델 이름과 순도를 넣으세요.");
      return;
    }
    const body = {
      ...(productId ? { gpProductId: productId } : { newModelName: newName.trim(), newModelMetal: metal }),
      weightG: w,
      purityCode: purity || undefined,
      acquiredUnitCost: cost.trim() ? Number(cost) : undefined,
    };
    setSaving(true);
    setError(null);
    void bizApiFetch<GpRetailOrderLine>(`/biz/gp/orders/lines/${line.lineId}/register-stock`, { method: "POST", token, body })
      .then((r) => onSaved(r.itemSerial ?? ""))
      .catch((e) => setError(e instanceof BizApiError ? e.message : "재고등록에 실패했습니다."))
      .finally(() => setSaving(false));
  };

  const label = "text-[12px] font-bold text-caption";
  const field = "h-8 px-2 rounded-md border border-line bg-white w-full";
  return (
    <div className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label="재고등록" className="w-[480px] bg-white rounded-lg border border-line shadow-xl p-4" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="font-bold text-[14px] mb-1">재고등록</h2>
        <p className="text-caption text-[12px] mb-3">
          주문 {line.orderNo}-{line.lineNo} · {line.customerName ?? ""} · {line.modelName ?? ""}. 등록하면 재고 번호가 붙고 단계가 입고로 바뀝니다.
        </p>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          <label className="col-span-2 block">
            <div className={label}>카다로그 모델</div>
            <select value={productId} onChange={(e) => setProductId(e.target.value)} className={field}>
              <option value="">(카다로그에 없음 — 새 모델)</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.purityCode}
                </option>
              ))}
            </select>
          </label>
          {!productId ? (
            <>
              <label className="block">
                <div className={label}>새 모델 이름 *</div>
                <input value={newName} onChange={(e) => setNewName(e.target.value)} className={field} />
              </label>
              <label className="block">
                <div className={label}>금속</div>
                <select value={metal} onChange={(e) => setMetal(e.target.value as "GOLD" | "SILVER")} className={field}>
                  <option value="GOLD">금</option>
                  <option value="SILVER">은</option>
                </select>
              </label>
            </>
          ) : null}
          <label className="block">
            <div className={label}>순도{productId ? " (비우면 카다로그 값)" : " *"}</div>
            <select value={purity} onChange={(e) => setPurity(e.target.value)} className={field}>
              <option value="">—</option>
              {GP_PURITY_CODES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <div className={label}>총중량 g *</div>
            <input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} className={field} />
          </label>
          <label className="block">
            <div className={label}>매입원가(원)</div>
            <input inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value)} className={field} />
          </label>
        </div>
        {error ? <div className="mt-2 text-red-600 text-[12px]">{error}</div> : null}
        <div className="mt-3 flex justify-end gap-1.5">
          <button type="button" onClick={onClose} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
            취소
          </button>
          <button type="button" disabled={saving} onClick={save} className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
            {saving ? "등록 중…" : "재고등록"}
          </button>
        </div>
      </div>
    </div>
  );
}
