"use client";

/*
 * 도매 주문·수리 보드(골드펜 주문관리·수리관리·출고예정·삭제관리, 11-20 5단계). 줄 단위 격자 + 체크 일괄 + 줄 일(중량·원가, 재고등록,
 * 기성대체, 판매등록). 판매등록은 도매 판매 등록 화면에서 이 줄의 시리얼로 팔면 줄이 출고로 바뀐다(서버가 잇는다).
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { StageBar } from "@/components/gp/frame/StageBar";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { GP_ORDER_STAGE_LABEL, GP_PURITY_CODES, kstToday, krw, type GpOrderLine, type GpOrderStage, type GpSupplierRow } from "@/lib/gp";

const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";
const cell = "h-7 w-full px-1 rounded border border-line bg-white text-[12px]";
const STAGE_CLASS: Record<GpOrderStage, string> = {
  RECEIVED: "bg-slate-100 text-slate-700",
  ORDERED: "bg-primary/5 text-primary",
  ARRIVED: "bg-emerald-50 text-emerald-700",
  DELIVERED: "bg-violet-50 text-violet-700",
  CANCELED: "bg-red-50 text-red-600",
};
type BulkField = "stage" | "receivedOn" | "dueOutOn" | "orderedOn" | "shippedOn" | "partyId" | "makerId";
const BULK_LABEL: Record<BulkField, string> = {
  stage: "단계변경",
  receivedOn: "접수일변경",
  dueOutOn: "출고예정일변경",
  orderedOn: "발주일변경",
  shippedOn: "출고일변경",
  partyId: "거래처변경",
  makerId: "제조사변경",
};
type Props = { view: "all" | "today" | "deleted"; kind?: "ORDER" | "REPAIR"; title: string };
type Action = { type: "weight" | "stock" | "ready"; line: GpOrderLine } | null;

/**
 * 도매 주문·수리 공통 화면 — view(목록·출고예정·삭제관리)와 kind(주문·수리)만 바꿔 쓴다.
 * @param props view·kind·제목
 * @returns 주문 화면
 */
export function WholesaleOrdersBoard({ view, kind, title }: Props) {
  const { token } = useBizSession();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(() => (view === "today" ? kstToday() : ""));
  const [stage, setStage] = useState<"" | GpOrderStage>("");
  const [partyId, setPartyId] = useState("");
  const [makerId, setMakerId] = useState("");
  const [q, setQ] = useState("");
  const [query, setQuery] = useState({ q: "" });
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<{ lines: GpOrderLine[]; total: number; page: number; pageSize: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<GpSupplierRow[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [bulkField, setBulkField] = useState<BulkField>("stage");
  const [bulkValue, setBulkValue] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [action, setAction] = useState<Action>(null);
  const [deleting, setDeleting] = useState<GpOrderLine | null>(null);
  const [deleteReason, setDeleteReason] = useState("");

  useEffect(() => {
    void bizApiFetch<{ suppliers: GpSupplierRow[] }>("/biz/gp/suppliers", { token })
      .then((r) => setSuppliers(r.suppliers.filter((s) => s.isActive)))
      .catch(() => setSuppliers([]));
  }, [token]);

  useEffect(() => {
    let alive = true;
    const qs = new URLSearchParams({ view, page: String(page), pageSize: "100" });
    if (kind) qs.set("kind", kind);
    if (from && view !== "today") qs.set("from", from);
    if (to) qs.set("to", to);
    if (stage) qs.set("stage", stage);
    if (partyId) qs.set("partyId", partyId);
    if (makerId) qs.set("makerId", makerId);
    if (query.q) qs.set("q", query.q);
    void bizApiFetch<{ lines: GpOrderLine[]; total: number; page: number; pageSize: number }>(`/biz/gp/wholesale-orders?${qs.toString()}`, { token })
      .then((r) => {
        if (!alive) return;
        setData(r);
        setLoadError(null);
      })
      .catch((e) => {
        if (alive) setLoadError(e instanceof BizApiError ? e.message : "주문을 불러오지 못했습니다.");
      });
    return () => {
      alive = false;
    };
  }, [token, view, kind, page, from, to, stage, partyId, makerId, query, reload]);

  const rows = data?.lines ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const done = (msg: string) => {
    setFlash(msg);
    setAction(null);
    setReload((n) => n + 1);
  };
  const fail = (e: unknown, msg: string) => setFlash(e instanceof BizApiError ? e.message : msg);

  const applyBulk = () => {
    const lineIds = rows.filter((r) => checked.has(r.lineId)).map((r) => r.lineId);
    if (!lineIds.length) return;
    void bizApiFetch<{ updated: number }>("/biz/gp/wholesale-orders/lines/bulk", { method: "PATCH", token, body: { lineIds, field: bulkField, value: bulkValue || null } })
      .then((r) => {
        setChecked(new Set());
        done(`${r.updated}줄 ${BULK_LABEL[bulkField]}`);
      })
      .catch((e) => fail(e, "일괄 변경에 실패했습니다."));
  };
  const post = (path: string, body: unknown, msg: string) =>
    void bizApiFetch(path, { method: "POST", token, body })
      .then(() => done(msg))
      .catch((e) => fail(e, "처리하지 못했습니다."));

  const parties = suppliers.filter((s) => s.type === "SALES" || s.type === "ETC");
  const makers = suppliers.filter((s) => s.type === "PURCHASE" || s.type === "ETC");
  const isRepair = kind === "REPAIR";
  const columns: Array<GpColumn<GpOrderLine>> = [
    { key: "no", head: "번호", cell: (r) => <span className="tabular-nums">{r.orderNo}-{r.lineNo}</span>, text: (r) => `${r.orderNo}-${r.lineNo}` },
    ...(kind ? [] : [{ key: "kind", head: "구분", align: "c" as const, cell: (r: GpOrderLine) => (r.kind === "REPAIR" ? "수리" : "주문") }]),
    {
      key: "stage",
      head: "단계",
      align: "c",
      cell: (r) => <span className={`px-1.5 py-0.5 rounded font-semibold ${STAGE_CLASS[r.stage]}`}>{GP_ORDER_STAGE_LABEL[r.stage]}</span>,
      text: (r) => GP_ORDER_STAGE_LABEL[r.stage],
    },
    { key: "recv", head: "접수일", group: "날짜", cell: (r) => r.receivedOn },
    { key: "due", head: "출고예정", group: "날짜", cell: (r) => r.dueOutOn ?? "" },
    { key: "ship", head: "출고일", group: "날짜", cell: (r) => r.shippedOn ?? "" },
    { key: "party", head: "거래처", cell: (r) => <span className="font-semibold">{r.partyName}</span>, text: (r) => r.partyName },
    ...(isRepair
      ? []
      : [
          {
            key: "photo",
            head: "사진",
            align: "c" as const,
            cell: (r: GpOrderLine) =>
              r.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- R2 공개 주소
                <img src={r.photoUrl} alt={r.modelName ?? "모델 사진"} loading="lazy" className="w-9 h-9 object-cover rounded border border-line inline-block" />
              ) : (
                ""
              ),
            text: () => "",
          },
        ]),
    { key: "maker", head: "제조사", group: "제조", cell: (r) => r.makerName ?? "" },
    { key: "makerNo", head: "제조No", group: "제조", cell: (r) => r.makerNo ?? "" },
    ...(isRepair
      ? [
          { key: "item", head: "수리 물건", cell: (r: GpOrderLine) => r.itemText ?? "" },
          { key: "sym", head: "증상·요청", cell: (r: GpOrderLine) => <span className="block max-w-[220px] truncate" title={r.symptom ?? ""}>{r.symptom ?? ""}</span>, text: (r: GpOrderLine) => r.symptom ?? "" },
        ]
      : [
          { key: "model", head: kind ? "모델" : "모델·수리 물건", cell: (r: GpOrderLine) => r.modelName ?? r.itemText ?? "" },
          { key: "mat", head: "재질/색상", cell: (r: GpOrderLine) => [r.material, r.color].filter(Boolean).join(" / ") },
          { key: "stone", head: "메/보 스톤", cell: (r: GpOrderLine) => [r.stoneMain, r.stoneSub].filter(Boolean).join(" / ") },
          { key: "size", head: "사이즈", cell: (r: GpOrderLine) => r.size ?? "" },
        ]),
    { key: "qty", head: "수량", align: "r", cell: (r) => r.qty, sum: (rs) => rs.reduce((a, r) => a + r.qty, 0) },
    { key: "w", head: "중량(g)", align: "r", cell: (r) => (r.weightG == null ? "" : r.weightG.toFixed(3)) },
    { key: "cost", head: "원가", align: "r", cell: (r) => (r.costKrw == null ? "" : krw(r.costKrw)), text: (r) => r.costKrw ?? "" },
    {
      key: "stock",
      head: "재고",
      cell: (r) =>
        r.itemSerial ? (
          <Link href={`/gp/inventory/${encodeURIComponent(r.itemSerial)}`} className="text-primary hover:underline tabular-nums">
            {r.itemSerial}
            {r.readyMade ? <span className="ml-1 text-[11px] text-caption">기성</span> : null}
          </Link>
        ) : (
          ""
        ),
      text: (r) => r.itemSerial ?? "",
    },
    { key: "memo", head: "기타 설명", cell: (r) => <span className="block max-w-[180px] truncate" title={r.memo ?? ""}>{view === "deleted" ? `삭제: ${r.deleteReason ?? ""}` : (r.memo ?? "")}</span>, text: (r) => r.memo ?? "" },
    {
      key: "act",
      head: "",
      align: "r",
      cell: (r) => {
        const b = "ml-1 h-7 px-2 rounded-md border border-line hover:bg-surface text-[12px]";
        if (view === "deleted") {
          return (
            <button type="button" onClick={() => post(`/biz/gp/wholesale-orders/${r.orderId}/restore`, {}, `주문 ${r.orderNo} 을(를) 되살렸습니다.`)} className={b}>
              되살리기
            </button>
          );
        }
        const open = r.stage !== "CANCELED" && r.stage !== "DELIVERED";
        return (
          <>
            {open ? (
              <button type="button" onClick={() => setAction({ type: "weight", line: r })} className={b}>
                중량·원가
              </button>
            ) : null}
            {r.kind === "ORDER" && open && !r.gpItemId ? (
              <>
                <button type="button" onClick={() => setAction({ type: "stock", line: r })} className={b}>
                  재고등록
                </button>
                <button type="button" onClick={() => setAction({ type: "ready", line: r })} className={b}>
                  기성대체
                </button>
              </>
            ) : null}
            {r.readyMade && !r.saleLineId ? (
              <button type="button" onClick={() => post(`/biz/gp/wholesale-orders/lines/${r.lineId}/ready-made/cancel`, {}, `${r.orderNo}-${r.lineNo} 기성대체를 취소했습니다.`)} className={b}>
                기성대체취소
              </button>
            ) : null}
            {r.kind === "ORDER" && r.gpItemId && r.itemStatus === "IN_STOCK" ? (
              <Link href={`/gp/sales/new?supplierId=${encodeURIComponent(r.partyId)}&serial=${encodeURIComponent(r.itemSerial ?? "")}`} className={`${b} inline-flex items-center`} title={`도매 판매 등록에서 ${r.partyName} 에게 시리얼 ${r.itemSerial ?? ""} 로 팔면 이 줄이 출고됩니다`}>
                판매등록
              </Link>
            ) : null}
            {r.lineNo === 1 && !r.gpItemId && !r.saleLineId ? (
              <button
                type="button"
                onClick={() => {
                  setDeleteReason("");
                  setDeleting(r);
                }}
                className={`${b} text-red-700`}
              >
                삭제
              </button>
            ) : null}
          </>
        );
      },
      text: () => "",
    },
  ];

  const bulkBar =
    view !== "deleted" && checked.size > 0 ? (
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]">
        <b>체크된 {rows.filter((r) => checked.has(r.lineId)).length}줄</b>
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
            {(isRepair ? (["RECEIVED", "ORDERED", "ARRIVED", "DELIVERED", "CANCELED"] as const) : (["RECEIVED", "ORDERED", "ARRIVED", "CANCELED"] as const)).map((s) => (
              <option key={s} value={s}>
                {GP_ORDER_STAGE_LABEL[s]}
              </option>
            ))}
          </select>
        ) : bulkField === "partyId" || bulkField === "makerId" ? (
          <select aria-label="새 거래처" value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} className={dd}>
            <option value="">{bulkField === "makerId" ? "(비움)" : "고르세요"}</option>
            {(bulkField === "partyId" ? parties : makers).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : (
          <input type="date" aria-label="새 날짜" value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} className={dd} />
        )}
        <button type="button" onClick={applyBulk} className="h-8 px-3 rounded-md bg-primary text-white font-bold hover:bg-primary-light">
          바꾸기
        </button>
        {!isRepair ? <span className="text-caption">출고는 판매등록으로만 바뀝니다.</span> : null}
      </div>
    ) : null;

  return (
    <>
      <GpListPage
        title={title}
        filters={
          <>
            {view === "today" ? (
              <>
                <span className="text-[12px] font-bold text-caption">출고예정 기준일</span>
                <input type="date" aria-label="기준일" value={to} onChange={(e) => { setPage(1); setTo(e.target.value); }} className={dd} />
              </>
            ) : (
              <>
                <span className="text-[12px] font-bold text-caption">접수일</span>
                <input type="date" aria-label="시작일" value={from} onChange={(e) => { setPage(1); setFrom(e.target.value); }} className={dd} />
                <span className="text-caption">~</span>
                <input type="date" aria-label="종료일" value={to} onChange={(e) => { setPage(1); setTo(e.target.value); }} className={dd} />
              </>
            )}
            <select aria-label="거래처" value={partyId} onChange={(e) => { setPage(1); setPartyId(e.target.value); }} className={dd}>
              <option value="">거래처: 전체</option>
              {parties.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select aria-label="제조사" value={makerId} onChange={(e) => { setPage(1); setMakerId(e.target.value); }} className={dd}>
              <option value="">제조사: 전체</option>
              {makers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <div className="ml-auto flex items-center gap-1.5">
              <button type="button" onClick={() => setReload((n) => n + 1)} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
                새로고침
              </button>
              {view === "all" && kind ? (
                <button type="button" onClick={() => setCreating(true)} className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold">
                  {isRepair ? "수리 접수" : "주문 등록"}
                </button>
              ) : null}
            </div>
          </>
        }
        search={
          <>
            {view !== "today" ? (
              <StageBar<GpOrderStage>
                label="단계"
                steps={(["RECEIVED", "ORDERED", "ARRIVED", "DELIVERED"] as const).map((v) => [v, GP_ORDER_STAGE_LABEL[v]])}
                extra={[["CANCELED", GP_ORDER_STAGE_LABEL.CANCELED]]}
                value={stage}
                onChange={(v) => {
                  setPage(1);
                  setStage(v);
                }}
              />
            ) : null}
            <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (setPage(1), setQuery({ q: q.trim() }))} placeholder={isRepair ? "물건 검색" : "모델·제조No 검색"} aria-label="검색" className="h-8 w-48 px-2 rounded-md border border-line bg-white" />
            <button type="button" onClick={() => { setPage(1); setQuery({ q: q.trim() }); }} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
              검색
            </button>
          </>
        }
        total={data?.total ?? null}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.lineId}
        loading={data === null && !loadError}
        error={loadError}
        empty={view === "deleted" ? "삭제한 주문이 없습니다." : view === "today" ? "기준일까지 출고할 줄이 없습니다." : isRepair ? "수리 접수가 없습니다." : "주문이 없습니다. 주문 등록으로 첫 주문을 넣으세요."}
        checked={view !== "deleted" ? checked : undefined}
        onChecked={view !== "deleted" ? setChecked : undefined}
        sumLabel="이 쪽 합계"
        flash={flash}
        below={bulkBar}
        xlsName={title}
        page={page - 1}
        pages={pages}
        onPage={(n) => setPage(n + 1)}
        startNo={data ? (data.page - 1) * data.pageSize + 1 : 1}
      />
      {creating && kind ? (
        <OrderCreate
          token={token}
          kind={kind}
          parties={parties}
          makers={makers}
          onClose={() => setCreating(false)}
          onSaved={(no) => {
            setCreating(false);
            done(`${isRepair ? "수리" : "주문"} ${no} 을(를) 등록했습니다.`);
          }}
        />
      ) : null}
      {action ? <LineAction token={token} action={action} onClose={() => setAction(null)} onDone={done} /> : null}
      {deleting ? (
        <div className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center" onMouseDown={() => setDeleting(null)}>
          <div role="dialog" aria-modal="true" aria-label="주문 삭제" className="w-[400px] bg-white rounded-lg border border-line shadow-xl p-4" onMouseDown={(e) => e.stopPropagation()}>
            <h2 className="font-bold text-[14px] mb-1">주문 {deleting.orderNo} 삭제</h2>
            <p className="text-caption text-[12px] mb-2">주문의 모든 줄이 삭제관리로 옮겨집니다. 되살릴 수 있습니다.</p>
            <input autoFocus aria-label="삭제 사유" value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} placeholder="사유" className="h-8 px-2 rounded-md border border-line w-full" />
            <div className="mt-3 flex justify-end gap-1.5">
              <button type="button" onClick={() => setDeleting(null)} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
                취소
              </button>
              <button
                type="button"
                disabled={!deleteReason.trim()}
                onClick={() => {
                  const d = deleting;
                  setDeleting(null);
                  post(`/biz/gp/wholesale-orders/${d.orderId}/delete`, { reason: deleteReason.trim() }, `주문 ${d.orderNo} 을(를) 삭제했습니다.`);
                }}
                className="h-8 px-4 rounded-md bg-red-600 hover:bg-red-500 text-white font-bold disabled:opacity-50"
              >
                삭제
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

type LineForm = { makerId: string; makerNo: string; modelName: string; material: string; color: string; stoneMain: string; stoneSub: string; size: string; qty: string; itemText: string; symptom: string; memo: string };
const EMPTY: LineForm = { makerId: "", makerNo: "", modelName: "", material: "14K", color: "", stoneMain: "", stoneSub: "", size: "", qty: "1", itemText: "", symptom: "", memo: "" };

/**
 * 주문·수리 등록 창 — 거래처·접수일·출고예정일·급자 + 10줄. 빈 줄은 보내지 않는다.
 * @param props 토큰·종류·거래처 목록·닫기/저장
 * @returns 모달
 */
function OrderCreate({ token, kind, parties, makers, onClose, onSaved }: { token: string; kind: "ORDER" | "REPAIR"; parties: GpSupplierRow[]; makers: GpSupplierRow[]; onClose: () => void; onSaved: (no: number) => void }) {
  const [partyId, setPartyId] = useState("");
  const [receivedOn, setReceivedOn] = useState(kstToday);
  const [dueOutOn, setDueOutOn] = useState("");
  const [grade, setGrade] = useState("");
  const [memo, setMemo] = useState("");
  const [lines, setLines] = useState<LineForm[]>(() => Array.from({ length: 10 }, () => ({ ...EMPTY })));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isRepair = kind === "REPAIR";
  const used = (l: LineForm) => (isRepair ? !!l.itemText.trim() : !!l.modelName.trim());
  const set = (i: number, p: Partial<LineForm>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l)));
  const save = () => {
    const filled = lines.filter(used);
    if (!partyId) return setError("거래처를 고르세요.");
    if (!filled.length) return setError(isRepair ? "수리 물건을 한 줄 이상 쓰세요." : "모델을 한 줄 이상 쓰세요.");
    setSaving(true);
    setError(null);
    const t = (v: string) => v.trim() || undefined;
    void bizApiFetch<GpOrderLine[]>("/biz/gp/wholesale-orders", {
      method: "POST",
      token,
      body: {
        kind,
        partyId,
        receivedOn,
        dueOutOn: dueOutOn || undefined,
        grade: t(grade),
        memo: t(memo),
        lines: filled.map((l) => ({
          makerId: l.makerId || undefined,
          makerNo: t(l.makerNo),
          ...(isRepair
            ? { itemText: t(l.itemText), symptom: t(l.symptom) }
            : { modelName: t(l.modelName), material: l.material || undefined, color: t(l.color), stoneMain: t(l.stoneMain), stoneSub: t(l.stoneSub), size: t(l.size), qty: Number(l.qty) || 1 }),
          memo: t(l.memo),
        })),
      },
    })
      .then((r) => onSaved(r[0]?.orderNo ?? 0))
      .catch((e) => setError(e instanceof BizApiError ? e.message : "등록에 실패했습니다."))
      .finally(() => setSaving(false));
  };
  const th = "px-1 py-1 border border-line bg-surface text-[11px] font-semibold text-caption whitespace-nowrap";
  const td = "px-0.5 py-0.5 border border-line";
  return (
    <div className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={isRepair ? "수리 접수" : "주문 등록"} className="w-[min(1180px,96vw)] max-h-[92vh] overflow-auto bg-white rounded-lg border border-line shadow-xl p-4" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="font-bold text-[15px] mb-2">{isRepair ? "수리 접수" : "주문 등록"}</h2>
        <div className="flex flex-wrap items-center gap-2 mb-2 text-[13px]">
          <select aria-label="거래처" value={partyId} onChange={(e) => setPartyId(e.target.value)} className={dd}>
            <option value="">거래처 고르기 *</option>
            {parties.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1">
            접수일 <input type="date" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} className={dd} />
          </label>
          <label className="flex items-center gap-1">
            출고예정 <input type="date" value={dueOutOn} onChange={(e) => setDueOutOn(e.target.value)} className={dd} />
          </label>
          <input value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="급자" aria-label="급자" className={`${dd} w-20`} />
          <input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="메모" aria-label="메모" className={`${dd} w-60`} />
        </div>
        <table className="border-collapse w-full">
          <thead>
            <tr>
              <th className={th}>No</th>
              <th className={th}>제조사</th>
              <th className={th}>제조No</th>
              {isRepair ? (
                <>
                  <th className={th}>수리 물건 *</th>
                  <th className={th}>증상·요청</th>
                </>
              ) : (
                <>
                  <th className={th}>모델 *</th>
                  <th className={th}>재질</th>
                  <th className={th}>색상</th>
                  <th className={th}>메인 스톤</th>
                  <th className={th}>보조 스톤</th>
                  <th className={th}>사이즈</th>
                  <th className={th}>수량</th>
                </>
              )}
              <th className={th}>기타 설명</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td className={`${td} text-center text-[12px] text-caption`}>{i + 1}</td>
                <td className={td}>
                  <select aria-label={`${i + 1}번 제조사`} value={l.makerId} onChange={(e) => set(i, { makerId: e.target.value })} className={cell}>
                    <option value="">—</option>
                    {makers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td className={td}>
                  <input aria-label={`${i + 1}번 제조No`} value={l.makerNo} onChange={(e) => set(i, { makerNo: e.target.value })} className={cell} />
                </td>
                {isRepair ? (
                  <>
                    <td className={td}>
                      <input aria-label={`${i + 1}번 수리 물건`} value={l.itemText} onChange={(e) => set(i, { itemText: e.target.value })} className={cell} />
                    </td>
                    <td className={td}>
                      <input aria-label={`${i + 1}번 증상`} value={l.symptom} onChange={(e) => set(i, { symptom: e.target.value })} className={cell} />
                    </td>
                  </>
                ) : (
                  <>
                    <td className={td}>
                      <input aria-label={`${i + 1}번 모델`} value={l.modelName} onChange={(e) => set(i, { modelName: e.target.value })} className={cell} />
                    </td>
                    <td className={td}>
                      <select aria-label={`${i + 1}번 재질`} value={l.material} onChange={(e) => set(i, { material: e.target.value })} className={`${cell} min-w-[64px]`}>
                        {GP_PURITY_CODES.filter((p) => p !== "UNKNOWN").map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </td>
                    {(["color", "stoneMain", "stoneSub", "size"] as const).map((k) => (
                      <td key={k} className={td}>
                        <input aria-label={`${i + 1}번 ${k}`} value={l[k]} onChange={(e) => set(i, { [k]: e.target.value })} className={cell} />
                      </td>
                    ))}
                    <td className={td}>
                      <input aria-label={`${i + 1}번 수량`} value={l.qty} onChange={(e) => set(i, { qty: e.target.value.replace(/[^\d]/g, "") })} inputMode="numeric" className={`${cell} w-12 text-right`} />
                    </td>
                  </>
                )}
                <td className={td}>
                  <input aria-label={`${i + 1}번 기타 설명`} value={l.memo} onChange={(e) => set(i, { memo: e.target.value })} className={cell} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {error ? <p role="alert" className="mt-2 mb-0 text-red-600 text-[12px] font-semibold">{error}</p> : null}
        <div className="mt-3 flex justify-end gap-1.5">
          <button type="button" onClick={onClose} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
            닫기
          </button>
          <button type="button" disabled={saving} onClick={save} className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
            {saving ? "저장 중…" : "저장"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * 줄 하나의 일 — 중량·원가 적기 / 재고등록(직접등록) / 기성대체(재고 시리얼).
 * @param props 토큰·일·닫기/끝
 * @returns 모달
 */
function LineAction({ token, action, onClose, onDone }: { token: string; action: NonNullable<Action>; onClose: () => void; onDone: (msg: string) => void }) {
  const l = action.line;
  const [weight, setWeight] = useState(l.weightG != null ? String(l.weightG) : "");
  const [cost, setCost] = useState(l.costKrw != null ? String(l.costKrw) : "");
  const [purity, setPurity] = useState(l.material ?? "14K");
  const [name, setName] = useState(l.modelName ?? "");
  const [serial, setSerial] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = `${l.orderNo}-${l.lineNo}`;
  const run = (path: string, method: "POST" | "PATCH", body: unknown, msg: string) => {
    setBusy(true);
    setError(null);
    void bizApiFetch(path, { method, token, body })
      .then(() => onDone(msg))
      .catch((e) => setError(e instanceof BizApiError ? e.message : "처리하지 못했습니다."))
      .finally(() => setBusy(false));
  };
  const submit = () => {
    if (action.type === "weight") {
      run(`/biz/gp/wholesale-orders/lines/${l.lineId}/weight-cost`, "PATCH", { ...(weight ? { weightG: Number(weight) } : {}), ...(cost ? { costKrw: Number(cost) } : {}) }, `${label} 중량·원가를 적었습니다.`);
    } else if (action.type === "stock") {
      if (!weight) return setError("중량을 넣으세요.");
      run(
        `/biz/gp/wholesale-orders/lines/${l.lineId}/register-stock`,
        "POST",
        { ...(l.gpProductId ? { gpProductId: l.gpProductId } : { newModelName: name.trim(), purityCode: purity }), ...(l.gpProductId ? { purityCode: purity } : {}), weightG: Number(weight), ...(cost ? { acquiredUnitCost: Number(cost) } : {}) },
        `${label} 재고를 등록했습니다(입고).`,
      );
    } else {
      if (!serial.trim()) return setError("재고 시리얼을 넣으세요.");
      run(`/biz/gp/wholesale-orders/lines/${l.lineId}/ready-made`, "POST", { serial: serial.trim() }, `${label} 에 ${serial.trim()} 을(를) 기성대체했습니다.`);
    }
  };
  const title = action.type === "weight" ? "중량및원가등록" : action.type === "stock" ? "재고등록" : "기성대체";
  const f = "h-8 px-2 rounded-md border border-line bg-white w-full";
  return (
    <div className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-[380px] bg-white rounded-lg border border-line shadow-xl p-4 text-[13px]" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="font-bold text-[14px] mb-1">
          {title} — {label}
        </h2>
        <p className="text-caption text-[12px] mb-2">{l.modelName ?? l.itemText ?? ""} · {l.partyName}</p>
        <div className="flex flex-col gap-2">
          {action.type === "ready" ? (
            <label>
              <div className="text-[12px] font-bold text-caption">재고 시리얼(이 매장, 재고 상태)</div>
              <input autoFocus value={serial} onChange={(e) => setSerial(e.target.value)} className={`${f} font-mono`} />
            </label>
          ) : (
            <>
              {action.type === "stock" && !l.gpProductId ? (
                <label>
                  <div className="text-[12px] font-bold text-caption">새 모델 이름</div>
                  <input value={name} onChange={(e) => setName(e.target.value)} className={f} />
                </label>
              ) : null}
              {action.type === "stock" ? (
                <label>
                  <div className="text-[12px] font-bold text-caption">순도</div>
                  <select value={purity} onChange={(e) => setPurity(e.target.value)} className={f}>
                    {GP_PURITY_CODES.filter((p) => p !== "UNKNOWN").map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label>
                <div className="text-[12px] font-bold text-caption">중량(g)</div>
                <input autoFocus value={weight} onChange={(e) => setWeight(e.target.value)} inputMode="decimal" className={`${f} text-right`} />
              </label>
              <label>
                <div className="text-[12px] font-bold text-caption">원가(원)</div>
                <input value={cost} onChange={(e) => setCost(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" className={`${f} text-right`} />
              </label>
            </>
          )}
          {error ? <p role="alert" className="m-0 text-red-600 text-[12px] font-semibold">{error}</p> : null}
          <div className="flex justify-end gap-1.5">
            <button type="button" onClick={onClose} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
              닫기
            </button>
            <button type="button" disabled={busy} onClick={submit} className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
              {busy ? "처리 중…" : "확인"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
