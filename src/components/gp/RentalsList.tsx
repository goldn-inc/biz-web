"use client";

/*
 * 대여관리·누적대여(골드펜, 11-20 6단계). 대여관리 = 지금 빌려 간 줄(체크 반납, 대여 등록), 누적대여 = 기간 안의 모든 대여 줄.
 * 아래 재질별 총수량·중량·순금 표. 금 원장은 건드리지 않는다(대여 중 개체는 장부상 자산 그대로).
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { gram, krw, kstToday, type GpRentalLine, type GpSupplierRow } from "@/lib/gp";

const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";
const monthAgo = (): string => new Date(Date.now() + 9 * 3600_000 - 30 * 86_400_000).toISOString().slice(0, 10);
type Resp = { lines: GpRentalLine[]; total: number; page: number; pageSize: number; byPurity: Array<{ purityCode: string; count: number; weightG: number; pureGram: number }> };

/**
 * 대여 줄 목록 — view OPEN(대여관리) 또는 ALL(누적대여, 기간 필수).
 * @param props view
 * @returns 대여 화면
 */
export function RentalsList({ view }: { view: "OPEN" | "ALL" }) {
  const { token } = useBizSession();
  const [suppliers, setSuppliers] = useState<GpSupplierRow[]>([]);
  const [partyId, setPartyId] = useState("");
  const [from, setFrom] = useState(() => (view === "ALL" ? monthAgo() : ""));
  const [to, setTo] = useState(() => (view === "ALL" ? kstToday() : ""));
  const [range, setRange] = useState({ from: view === "ALL" ? monthAgo() : "", to: view === "ALL" ? kstToday() : "" });
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [flash, setFlash] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [form, setForm] = useState({ partyId: "", rentedOn: kstToday(), serials: "", memo: "" });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    void bizApiFetch<{ suppliers: GpSupplierRow[] }>("/biz/gp/suppliers", { token })
      .then((r) => setSuppliers(r.suppliers.filter((s) => s.isActive)))
      .catch(() => setSuppliers([]));
  }, [token]);

  useEffect(() => {
    let alive = true;
    const qs = new URLSearchParams({ view, page: String(page), pageSize: "100" });
    if (range.from) qs.set("from", range.from);
    if (range.to) qs.set("to", range.to);
    if (partyId) qs.set("partyId", partyId);
    void bizApiFetch<Resp>(`/biz/gp/rentals?${qs.toString()}`, { token })
      .then((r) => {
        if (!alive) return;
        setData(r);
        setError(null);
      })
      .catch((e) => {
        if (alive) setError(e instanceof BizApiError ? e.message : "대여를 불러오지 못했습니다.");
      });
    return () => {
      alive = false;
    };
  }, [token, view, page, range, partyId, tick]);

  const rows = data?.lines ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const parties = suppliers.filter((s) => s.type !== "REFERRER");

  const giveBack = () => {
    const lineIds = rows.filter((r) => checked.has(r.lineId) && !r.returnedOn).map((r) => r.lineId);
    if (!lineIds.length) return;
    setBusy(true);
    void bizApiFetch<{ returned: number }>("/biz/gp/rentals/return", { method: "POST", token, body: { lineIds } })
      .then((r) => {
        setFlash(`${r.returned}개 반납했습니다.`);
        setChecked(new Set());
        setTick((t) => t + 1);
      })
      .catch((e) => setFlash(e instanceof BizApiError ? e.message : "반납하지 못했습니다."))
      .finally(() => setBusy(false));
  };

  const rent = () => {
    const serials = form.serials.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
    if (!form.partyId) return setFormError("거래처를 고르세요.");
    if (!serials.length) return setFormError("시리얼을 넣으세요(줄바꿈·쉼표로 여러 개).");
    setBusy(true);
    setFormError(null);
    void bizApiFetch<{ rentalNo: number }>("/biz/gp/rentals", { method: "POST", token, body: { partyId: form.partyId, rentedOn: form.rentedOn, serials, ...(form.memo.trim() ? { memo: form.memo.trim() } : {}) } })
      .then((r) => {
        setFlash(`대여 ${r.rentalNo} (${serials.length}개)를 등록했습니다.`);
        setOpening(false);
        setForm({ ...form, serials: "", memo: "" });
        setTick((t) => t + 1);
      })
      .catch((e) => setFormError(e instanceof BizApiError ? e.message : "대여를 등록하지 못했습니다."))
      .finally(() => setBusy(false));
  };

  const g = (v: number | null) => (v == null ? "" : gram(v));
  const columns: Array<GpColumn<GpRentalLine>> = [
    { key: "on", head: "대여일", align: "c", cell: (r) => r.rentedOn },
    { key: "no", head: "거래NO", align: "c", cell: (r) => `${r.rentalNo}-${r.lineNo}` },
    { key: "party", head: "거래처", cell: (r) => <span className="font-semibold">{r.partyName}</span>, text: (r) => r.partyName },
    {
      key: "serial",
      head: "시리얼",
      cell: (r) => (
        <Link href={`/gp/inventory/${encodeURIComponent(r.serial)}`} className="font-mono text-[12px] text-primary hover:underline">
          {r.serial}
        </Link>
      ),
      text: (r) => r.serial,
    },
    { key: "model", head: "모델", cell: (r) => r.modelName },
    { key: "mat", head: "재질", align: "c", cell: (r) => `${r.metalType === "SILVER" ? "은" : "금"} ${r.purityCode}` },
    { key: "qty", head: "수량", align: "r", cell: () => 1, text: () => 1, sum: (rs) => rs.length },
    { key: "w", head: "총중량", group: "중량(g)", align: "r", cell: (r) => g(r.weightG), text: (r) => r.weightG, sum: (rs) => gram(rs.reduce((a, r) => a + (r.weightG ?? 0), 0)) },
    { key: "p", head: "순금", group: "중량(g)", align: "r", cell: (r) => g(r.pureGram), text: (r) => r.pureGram, sum: (rs) => gram(rs.reduce((a, r) => a + (r.pureGram ?? 0), 0)) },
    { key: "labor", head: "공임", align: "r", cell: (r) => (r.laborKrw == null ? "" : krw(r.laborKrw)), text: (r) => r.laborKrw, sum: (rs) => krw(rs.reduce((a, r) => a + (r.laborKrw ?? 0), 0)) },
    ...(view === "ALL" ? [{ key: "ret", head: "반납일", align: "c" as const, cell: (r: GpRentalLine) => r.returnedOn ?? <span className="text-amber-700">대여 중</span>, text: (r: GpRentalLine) => r.returnedOn ?? "대여 중" }] : []),
    { key: "memo", head: "비고", cell: (r) => r.memo ?? "" },
  ];

  const byPurity = data?.byPurity ?? [];
  const below = (
    <>
      {view === "OPEN" && checked.size > 0 ? (
        <div className="mt-2 flex items-center gap-2 text-[12px]">
          <b>체크된 {rows.filter((r) => checked.has(r.lineId)).length}개</b>
          <button type="button" disabled={busy} onClick={giveBack} className="h-8 px-3 rounded-md bg-primary text-white font-bold hover:bg-primary-light disabled:opacity-50">
            반납
          </button>
        </div>
      ) : null}
      {byPurity.length ? (
        <table className="mt-3 border-collapse text-[13px]">
          <thead>
            <tr>
              {["재질", "총수량", "실질중량(g)", "순금환산(g)"].map((h) => (
                <th key={h} className="px-3 py-1.5 border border-line bg-surface text-[12px] text-caption font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {byPurity.map((b) => (
              <tr key={b.purityCode}>
                <td className="px-3 py-1.5 border border-line text-center">{b.purityCode}</td>
                <td className="px-3 py-1.5 border border-line text-right tabular-nums">{b.count}</td>
                <td className="px-3 py-1.5 border border-line text-right tabular-nums">{gram(b.weightG)}</td>
                <td className="px-3 py-1.5 border border-line text-right tabular-nums">{gram(b.pureGram)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </>
  );

  return (
    <>
      <GpListPage
        title={view === "OPEN" ? "대여관리" : "누적대여"}
        filters={
          <>
            <select aria-label="거래처" value={partyId} onChange={(e) => { setPage(1); setPartyId(e.target.value); }} className={dd}>
              <option value="">거래처: 전체</option>
              {parties.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <span className="text-[12px] font-bold text-caption">대여일</span>
            <input type="date" aria-label="대여일 시작" value={from} onChange={(e) => setFrom(e.target.value)} className={dd} />
            <span className="text-caption">~</span>
            <input type="date" aria-label="대여일 끝" value={to} onChange={(e) => setTo(e.target.value)} className={dd} />
            <button type="button" onClick={() => { setPage(1); setRange({ from, to }); }} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
              검색
            </button>
            <div className="ml-auto flex items-center gap-1.5">
              <button type="button" onClick={() => setTick((t) => t + 1)} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
                새로고침
              </button>
              {view === "OPEN" ? (
                <button type="button" onClick={() => setOpening(true)} className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold">
                  대여 등록
                </button>
              ) : null}
            </div>
          </>
        }
        search={<span className="text-[11px] text-caption">{view === "OPEN" ? "지금 빌려 간 개체입니다. 체크해서 반납하면 재고로 돌아옵니다." : "기간 안에 빌려 간 모든 개체(반납한 것 포함). 기간은 1년까지."}</span>}
        total={data?.total ?? null}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.lineId}
        loading={data === null && !error}
        error={error}
        empty={view === "OPEN" ? "지금 빌려 간 개체가 없습니다." : "이 기간에 대여가 없습니다."}
        checked={view === "OPEN" ? checked : undefined}
        onChecked={view === "OPEN" ? setChecked : undefined}
        sumLabel={pages > 1 ? "이 쪽 합계" : "합계"}
        flash={flash}
        below={below}
        xlsName={view === "OPEN" ? "대여관리" : "누적대여"}
        page={page - 1}
        pages={pages}
        onPage={(n) => setPage(n + 1)}
        startNo={data ? (data.page - 1) * data.pageSize + 1 : 1}
      />
      {opening ? (
        <div className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center" onMouseDown={() => setOpening(false)}>
          <div role="dialog" aria-modal="true" aria-label="대여 등록" className="w-[420px] bg-white rounded-lg border border-line shadow-xl p-4 text-[13px]" onMouseDown={(e) => e.stopPropagation()}>
            <h2 className="font-bold text-[14px] mb-2">대여 등록</h2>
            <div className="flex flex-col gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-bold text-caption">거래처 *</span>
              <select aria-label="빌려 가는 거래처" value={form.partyId} onChange={(e) => setForm({ ...form, partyId: e.target.value })} className={dd}>
                <option value="">거래처 고르기 *</option>
                {parties.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-bold text-caption">대여일</span>
                <input type="date" aria-label="대여일" value={form.rentedOn} onChange={(e) => setForm({ ...form, rentedOn: e.target.value })} className={dd} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-bold text-caption">재고 시리얼 *</span>
              <textarea
                aria-label="시리얼"
                value={form.serials}
                onChange={(e) => setForm({ ...form, serials: e.target.value })}
                rows={5}
                placeholder="줄바꿈이나 쉼표로 여러 개(최대 50)"
                className="px-2 py-1.5 rounded-md border border-line font-mono text-[12px]"
              />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-bold text-caption">메모</span>
                <input aria-label="메모" value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })} className={dd} />
              </label>
              {formError ? <p role="alert" className="m-0 text-red-600 text-[12px] font-semibold">{formError}</p> : null}
              <div className="flex justify-end gap-1.5">
                <button type="button" onClick={() => setOpening(false)} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
                  닫기
                </button>
                <button type="button" disabled={busy} onClick={rent} className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
                  {busy ? "등록 중…" : "등록"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
