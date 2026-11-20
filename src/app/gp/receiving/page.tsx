"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { DirectRegisterModal } from "@/components/gp/DirectRegisterModal";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { gram, kstDate, type GpProductLite, type GpSupplier } from "@/lib/gp";

type PendingItem = { serial: string; weightG: number | null };
type PendingLine = {
  productId: string;
  productName: string;
  orderedQty: number;
  deliveredCount: number;
  pendingItems: PendingItem[];
};
type PendingOrder = { id: string; status: string; createdAt: string; lines: PendingLine[] };
type PendingResponse = {
  summary: { ordersInProgress: number; ordersShipping: number; pendingItemCount: number };
  orders: PendingOrder[];
};
type ScanResult = {
  ok: true;
  serial: string;
  productName: string;
  weightG: number | null;
  pureGram: number | null;
  orderCompleted: boolean;
};

type ScanLog = { serial: string; ok: boolean; message: string };
/** 목록 한 줄 = 도착 대기 개체 하나. 주문 첫 줄에만 「전체 수령」. */
type PendingRow = { order: PendingOrder; line: PendingLine; item: PendingItem; firstOfOrder: boolean };

/**
 * GP 발주·입고(§5.2) — 화면의 주인공은 스캐너다. 스캔 입력이 포커스 상주하고,
 * 스캔 성공 시 해당 개체 행이 즉시 입고완료로 바뀐다. 골드펜에는 없는 화면(이기는 자리).
 */
export default function GpReceivingPage() {
  const { token } = useBizSession();

  const [reloadCount, setReloadCount] = useState(0);
  const [result, setResult] = useState<{ key: number; data?: PendingResponse; error?: string } | null>(
    null,
  );
  const loading = result?.key !== reloadCount;
  const data = !loading ? result?.data : undefined;

  const [scanValue, setScanValue] = useState("");
  const [scanBusy, setScanBusy] = useState(false);
  const [logs, setLogs] = useState<ScanLog[]>([]);
  /** 이번 세션에서 입고 완료된 시리얼 — 목록 재조회 전에도 행을 즉시 완료 표시. */
  const [doneSerials, setDoneSerials] = useState<Set<string>>(new Set());
  const [receiveAllBusy, setReceiveAllBusy] = useState<string | null>(null);

  const [directOpen, setDirectOpen] = useState(false);
  // null = 조회 실패. 빈 배열(=진짜 0건)과 섞으면 모델이 있는 매장에 「기존 모델」을 잠근다.
  const [products, setProducts] = useState<GpProductLite[] | null>([]);
  const [suppliers, setSuppliers] = useState<GpSupplier[] | null>([]);

  const scanRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await bizApiFetch<PendingResponse>("/biz/gp/receiving/pending", { token });
        if (!cancelled) setResult({ key: reloadCount, data: res });
      } catch (error) {
        if (!cancelled) {
          setResult({
            key: reloadCount,
            error:
              error instanceof BizApiError ? error.message : "도착 대기를 불러오지 못했습니다.",
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadCount, token]);

  const loadFormData = useCallback(() => {
    void bizApiFetch<{ suppliers: GpSupplier[] }>("/biz/gp/suppliers", { token })
      .then((r) => setSuppliers(r.suppliers))
      .catch(() => setSuppliers(null));
    void bizApiFetch<{ products: GpProductLite[] }>("/biz/gp/products", { token })
      .then((r) => setProducts(r.products))
      .catch(() => setProducts(null));
  }, [token]);
  useEffect(loadFormData, [loadFormData]);

  /** 스캔 입력 포커스 상주 — 모달이 없을 때 항상 스캐너가 주인공. */
  useEffect(() => {
    if (!directOpen) scanRef.current?.focus();
  }, [directOpen, loading]);

  const pushLog = useCallback((log: ScanLog) => {
    setLogs((prev) => [log, ...prev].slice(0, 8));
  }, []);

  const scan = useCallback(
    async (serialRaw: string) => {
      const serial = serialRaw.trim();
      if (!serial || scanBusy) return;
      setScanBusy(true);
      try {
        const res = await bizApiFetch<ScanResult>("/biz/gp/receiving/scan", {
          method: "POST",
          token,
          body: { serial },
        });
        setDoneSerials((prev) => new Set(prev).add(res.serial));
        pushLog({
          serial: res.serial,
          ok: true,
          message: `${res.productName} · ${gram(res.weightG)}g 입고${res.orderCompleted ? " (주문 완료)" : ""}`,
        });
        setReloadCount((n) => n + 1);
      } catch (error) {
        pushLog({
          serial,
          ok: false,
          message: error instanceof BizApiError ? error.message : "스캔 입고에 실패했습니다.",
        });
      } finally {
        setScanValue("");
        setScanBusy(false);
        scanRef.current?.focus();
      }
    },
    [scanBusy, token, pushLog],
  );

  const receiveAll = useCallback(
    async (orderId: string) => {
      setReceiveAllBusy(orderId);
      try {
        const res = await bizApiFetch<{
          received: ScanResult[];
          failed: { serial: string; error: string }[];
        }>("/biz/gp/receiving/receive-all", {
          method: "POST",
          token,
          body: { wholesaleOrderId: orderId },
        });
        setDoneSerials((prev) => {
          const next = new Set(prev);
          res.received.forEach((r) => next.add(r.serial));
          return next;
        });
        pushLog({
          serial: "일괄",
          ok: res.failed.length === 0,
          message: `${res.received.length}건 입고${res.failed.length ? ` · 실패 ${res.failed.length}건` : ""}`,
        });
        setReloadCount((n) => n + 1);
      } catch (error) {
        pushLog({
          serial: "일괄",
          ok: false,
          message: error instanceof BizApiError ? error.message : "일괄 수령에 실패했습니다.",
        });
      } finally {
        setReceiveAllBusy(null);
      }
    },
    [token, pushLog],
  );

  const summary = data?.summary;
  const rows: PendingRow[] = (data?.orders ?? []).flatMap((order) =>
    order.lines.flatMap((line) =>
      line.pendingItems.map((item, i) => ({ order, line, item, firstOfOrder: line === order.lines[0] && i === 0 })),
    ),
  );
  const columns: Array<GpColumn<PendingRow>> = [
    {
      key: "order",
      head: "주문",
      cell: (r) =>
        r.firstOfOrder ? (
          <span className="flex items-center gap-2">
            <b>{r.order.id.slice(0, 8)}</b>
            <button
              type="button"
              onClick={() => void receiveAll(r.order.id)}
              disabled={receiveAllBusy !== null}
              className="h-6 px-2 rounded-md bg-primary hover:bg-primary-light text-white font-bold text-[11px] disabled:opacity-50"
            >
              {receiveAllBusy === r.order.id ? "수령 중…" : "전체 수령"}
            </button>
          </span>
        ) : (
          <span className="text-caption">〃</span>
        ),
      text: (r) => r.order.id.slice(0, 8),
    },
    { key: "on", head: "발주일", cell: (r) => kstDate(r.order.createdAt) },
    { key: "model", head: "모델", cell: (r) => <span className="font-semibold">{r.line.productName}</span>, text: (r) => r.line.productName },
    {
      key: "count",
      head: "입고/주문",
      align: "r",
      cell: (r) => `${r.line.deliveredCount + r.line.pendingItems.filter((i) => doneSerials.has(i.serial)).length}/${r.line.orderedQty}`,
    },
    { key: "serial", head: "시리얼", cell: (r) => <span className="font-mono text-[12px]">{r.item.serial}</span>, text: (r) => r.item.serial },
    { key: "weight", head: "중량(g)", align: "r", cell: (r) => gram(r.item.weightG), sum: (rs) => gram(rs.reduce((a, r) => a + (r.item.weightG ?? 0), 0)) },
    {
      key: "state",
      head: "상태",
      align: "c",
      cell: (r) =>
        doneSerials.has(r.item.serial) ? <b className="text-emerald-700">입고완료</b> : <span className="text-caption">도착 대기</span>,
    },
  ];

  return (
    <>
      <GpListPage
        title="발주·입고"
        filters={
          <>
            <span className="text-[12px]">
              발주중 <b className="tabular-nums">{summary?.ordersInProgress ?? "—"}</b>
            </span>
            <span className="text-[12px]">
              배송중 주문 <b className="tabular-nums">{summary?.ordersShipping ?? "—"}</b>
            </span>
            <span className="text-[12px]">
              도착 대기 개체 <b className="tabular-nums text-primary">{summary?.pendingItemCount ?? "—"}</b>
            </span>
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setReloadCount((n) => n + 1)}
                className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface"
              >
                새로고침
              </button>
              <button
                type="button"
                onClick={() => setDirectOpen(true)}
                className="h-8 px-3 rounded-md border border-primary text-primary font-bold hover:bg-primary/5"
              >
                직접 입고(비도매)
              </button>
              <Link
                href="/wholesale"
                className="h-8 px-3 inline-flex items-center rounded-md bg-primary hover:bg-primary-light text-white font-bold"
              >
                도매 발주 바로가기 ↗
              </Link>
            </div>
          </>
        }
        search={
          <>
            {/* 스캔 입력 — 상주 포커스 */}
            <input
              ref={scanRef}
              value={scanValue}
              onChange={(e) => setScanValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void scan(scanValue);
              }}
              placeholder="라벨 스캔 또는 시리얼 입력 후 Enter (GP-…)"
              aria-label="라벨 스캔"
              className="h-10 w-96 px-3 rounded-md border-2 border-primary/60 focus:border-primary bg-white font-mono text-[14px]"
              disabled={scanBusy}
            />
            <button
              type="button"
              onClick={() => void scan(scanValue)}
              disabled={scanBusy || !scanValue.trim()}
              className="h-10 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50"
            >
              {scanBusy ? "입고 중…" : "입고"}
            </button>
            {logs.length > 0 ? (
              <ul className="basis-full m-0 p-0 list-none flex flex-col gap-0.5 text-[12px]">
                {logs.map((log, i) => (
                  <li key={i} className={log.ok ? "text-emerald-700" : "text-red-600"}>
                    <span className="font-mono">{log.serial}</span> — {log.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        }
        total={data ? rows.length : null}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.item.serial}
        rowClass={(r) => (doneSerials.has(r.item.serial) ? "bg-emerald-50" : "")}
        loading={!data && !(result?.error && !loading)}
        error={result?.error && !loading ? result.error : null}
        empty="도착 대기 개체가 없습니다. 본사가 출고 스캔(SHIPPED)하면 여기 자동으로 나타납니다."
        xlsName="도착대기"
      />

      {directOpen ? (
        <DirectRegisterModal
          token={token}
          products={products}
          suppliers={suppliers}
          onClose={() => setDirectOpen(false)}
          onRegistered={(item) => {
            setDirectOpen(false);
            pushLog({ serial: item.serial, ok: true, message: `${item.productName} 직접 입고` });
            loadFormData();
          }}
        />
      ) : null}
    </>
  );
}
