"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_ASSAY_LABEL,
  GP_CATEGORY_LABEL,
  GP_ID_DOC_LABEL,
  GP_METAL_LABEL,
  GP_STATUS_LABEL,
  gram,
  krw,
  kstDateTime,
  type GpBuybackReveal,
  type GpBuybackRow,
} from "@/lib/gp";

/** 전표 인쇄 때 이 영역만 종이에 나오게 — 셸(메뉴)은 숨긴다. */
const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  .buyback-slip, .buyback-slip * { visibility: visible !important; }
  .buyback-slip { position: absolute; left: 0; top: 0; width: 100%; padding: 12mm; }
  @page { size: A4; margin: 0; }
}`;

/**
 * 고금 매입 전표 한 장 — 줄·지급·신분 확인, 원문 보기(열람 기록), 메모, 취소, 전표 인쇄(서명 칸).
 * @returns 매입 전표 화면
 */
export default function GpBuybackDetailPage() {
  const { token, account } = useBizSession();
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [row, setRow] = useState<GpBuybackRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [revealed, setRevealed] = useState<GpBuybackReveal | null>(null);
  const [askReveal, setAskReveal] = useState(false);
  const [revealReason, setRevealReason] = useState("");
  const [memo, setMemo] = useState("");
  const [taxMemo, setTaxMemo] = useState("");
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void bizApiFetch<GpBuybackRow>(`/biz/gp/buybacks/${id}`, { token })
      .then((r) => {
        if (cancelled) return;
        setRow(r);
        setMemo(r.memo ?? "");
        setTaxMemo(r.taxMemo ?? "");
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof BizApiError ? e.message : "전표를 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, id, reload]);

  const reveal = () => {
    if (!revealReason.trim()) {
      setError("원문을 보는 사유를 적으세요(열람 기록에 남습니다).");
      return;
    }
    setBusy(true);
    setError(null);
    void bizApiFetch<GpBuybackReveal>(`/biz/gp/buybacks/${id}/reveal`, {
      method: "POST",
      token,
      body: { reason: revealReason.trim() },
    })
      .then((r) => {
        setRevealed(r);
        setAskReveal(false);
      })
      .catch((e) => setError(e instanceof BizApiError ? e.message : "원문을 불러오지 못했습니다."))
      .finally(() => setBusy(false));
  };

  const saveMemo = () => {
    setBusy(true);
    void bizApiFetch<GpBuybackRow>(`/biz/gp/buybacks/${id}/memo`, { method: "PATCH", token, body: { memo, taxMemo } })
      .then(() => {
        setNotice("메모를 저장했습니다.");
        setReload((n) => n + 1);
      })
      .catch((e) => setError(e instanceof BizApiError ? e.message : "메모를 저장하지 못했습니다."))
      .finally(() => setBusy(false));
  };

  const doVoid = () => {
    if (!voidReason.trim()) {
      setError("취소 사유를 적으세요.");
      return;
    }
    setBusy(true);
    setError(null);
    void bizApiFetch<GpBuybackRow>(`/biz/gp/buybacks/${id}/void`, { method: "POST", token, body: { reason: voidReason.trim() } })
      .then(() => {
        setVoidOpen(false);
        setNotice("전표를 취소했습니다. 물건은 재고에서 빠지고 현금은 시재로 되돌아갔습니다.");
        setReload((n) => n + 1);
      })
      .catch((e) => setError(e instanceof BizApiError ? e.message : "취소하지 못했습니다."))
      .finally(() => setBusy(false));
  };

  if (error && !row) return <div className="p-6 text-center text-red-600">{error}</div>;
  if (!row) return <div className="p-6 text-center text-caption">불러오는 중…</div>;

  const lines = row.lines ?? [];
  const canVoid = row.status === "COMPLETED" && lines.every((l) => l.itemStatus === "IN_STOCK");
  const box = "rounded-md border border-line bg-white p-3";
  const th = "px-1.5 py-1 text-left font-bold text-[11px] text-caption whitespace-nowrap";
  const td = "px-1.5 py-1 whitespace-nowrap text-[12px]";
  const dt = "text-caption text-[12px]";

  return (
    <div className="flex-1 overflow-auto bg-surface">
      <style>{PRINT_CSS}</style>
      <div className="max-w-[1180px] mx-auto p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/gp/buybacks" className="text-primary text-[12px] hover:underline">
            ← 고금 매입
          </Link>
          <h1 className="text-[15px] font-extrabold">고금 매입 #{row.buybackNo}</h1>
          <span className={`text-[12px] font-bold ${row.status === "VOIDED" ? "text-red-600" : "text-caption"}`}>
            {row.status === "VOIDED" ? `취소됨: ${row.voidReason ?? ""}` : "완료"}
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            {row.customerId && row.status === "COMPLETED" ? (
              <>
                <Link href={`/gp/customers/${row.customerId}`} className="h-8 px-3 inline-flex items-center rounded-md border border-line bg-white hover:bg-surface">
                  고객 카드
                </Link>
                <Link
                  href={`/gp/sales/new?customerId=${row.customerId}`}
                  className="h-8 px-3 inline-flex items-center rounded-md bg-primary hover:bg-primary-light text-white font-bold"
                >
                  이 손님 판매 등록
                </Link>
              </>
            ) : null}
            <button type="button" onClick={() => window.print()} className="h-8 px-3 rounded-md border border-line bg-white hover:bg-surface">
              전표 인쇄
            </button>
            {row.status === "COMPLETED" ? (
              <button
                type="button"
                disabled={!canVoid}
                title={canVoid ? undefined : "팔렸거나 재고에 없는 물건이 있어 취소할 수 없습니다."}
                onClick={() => setVoidOpen((v) => !v)}
                className="h-8 px-3 rounded-md border border-red-300 text-red-700 bg-white hover:bg-red-50 disabled:opacity-40"
              >
                전표 취소
              </button>
            ) : null}
          </div>
        </div>
        {notice ? <div className="text-primary font-semibold">{notice}</div> : null}
        {error ? <div className="text-red-600 font-semibold">{error}</div> : null}

        {voidOpen ? (
          <div className="p-3 rounded-md border border-red-300 bg-red-50">
            <div className="font-bold text-red-700 mb-1">전표를 취소합니다</div>
            <p className="text-[12px] mb-2">
              물건 {lines.length}개가 재고에서 빠지고(무효), 금 시재가 되돌아갑니다.
              {row.cashAmount > 0 ? ` 현금 ${krw(row.cashAmount)}이 시재로 돌아온 것으로 적힙니다.` : ""}
              {row.exchangeAmount > 0
                ? ` 교환으로 넘긴 ${krw(row.exchangeAmount)}도 무효가 되어, 그 사이 판매가 있었다면 손님 잔금이 그만큼 늘어납니다(이미 돈으로 내줬다면 취소되지 않습니다).`
                : ""}{" "}
              되돌릴 수 없습니다.
            </p>
            <div className="flex items-center gap-1.5">
              <input value={voidReason} onChange={(e) => setVoidReason(e.target.value)} placeholder="취소 사유" className="h-8 flex-1 px-2 rounded-md border border-line bg-white" />
              <button type="button" disabled={busy} onClick={doVoid} className="h-8 px-4 rounded-md bg-red-600 text-white font-bold disabled:opacity-50">
                취소 확정
              </button>
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] gap-3">
          <section className={box}>
            <div className="flex items-center mb-2">
              <h2 className="font-extrabold text-[13px]">판 사람</h2>
              {!row.piiMaskedAt && !revealed && !askReveal ? (
                <button type="button" onClick={() => setAskReveal(true)} className="ml-auto h-7 px-2 rounded border border-line hover:bg-surface text-[12px]">
                  원문 보기(열람 기록)
                </button>
              ) : null}
            </div>
            {askReveal && !revealed ? (
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <input
                  aria-label="원문 보기 사유"
                  list="reveal-reasons"
                  value={revealReason}
                  onChange={(e) => setRevealReason(e.target.value)}
                  placeholder="사유(열람 기록에 남음)"
                  maxLength={200}
                  className="h-7 px-2 rounded border border-line bg-white text-[12px] flex-1 min-w-[180px]"
                />
                <datalist id="reveal-reasons">
                  <option value="손님 문의 응대" />
                  <option value="경찰·수사기관 조회" />
                  <option value="장부 대조" />
                  <option value="도난품 확인" />
                </datalist>
                <button type="button" disabled={busy} onClick={reveal} className="h-7 px-2 rounded bg-primary text-white text-[12px] font-bold disabled:opacity-50">
                  보기
                </button>
                <button type="button" onClick={() => setAskReveal(false)} className="h-7 px-2 rounded border border-line text-[12px]">
                  닫기
                </button>
              </div>
            ) : null}
            {row.piiMaskedAt ? <div className="text-caption text-[12px] mb-1">보관 기간이 지나 판 사람 정보를 가렸습니다.</div> : null}
            <dl className="grid grid-cols-[100px_1fr] gap-y-1">
              <dt className={dt}>이름</dt>
              <dd className="font-semibold">
                {row.sellerName}
                {row.minorFlag ? <span className="ml-1 text-red-600 text-[12px]">미성년 (보호자 확인: {row.guardianNote})</span> : null}
              </dd>
              <dt className={dt}>생년월일</dt>
              <dd className="tabular-nums">{row.sellerBirthDate ?? "—"}</dd>
              <dt className={dt}>연락처</dt>
              <dd className="tabular-nums">{revealed ? (revealed.phone ?? "—") : (row.sellerPhoneMasked ?? "—")}</dd>
              <dt className={dt}>주소</dt>
              <dd>{revealed ? (revealed.address ?? "—") : row.hasAddress ? "있음(원문 보기)" : "—"}</dd>
              <dt className={dt}>신분증</dt>
              <dd>
                {GP_ID_DOC_LABEL[row.idDocType]}
                {row.idDocIssuedOn ? ` · 발급 ${row.idDocIssuedOn}` : ""}
                {revealed?.idDocTail ? ` · 번호 끝 ${revealed.idDocTail}` : row.hasIdDocTail && !revealed ? " · 번호 일부 있음" : ""}
              </dd>
              <dt className={dt}>확인 직원</dt>
              <dd>{row.idCheckedStaffName ?? "—"}</dd>
              <dt className={dt}>고지</dt>
              <dd className="tabular-nums">{kstDateTime(row.noticeAckAt)}</dd>
              {row.suspiciousFlag ? (
                <>
                  <dt className={dt}>의심 메모</dt>
                  <dd className="text-amber-700">{row.suspiciousMemo ?? "있음"}</dd>
                </>
              ) : null}
            </dl>
          </section>

          <section className={box}>
            <h2 className="font-extrabold text-[13px] mb-2">지급</h2>
            <dl className="grid grid-cols-[100px_1fr] gap-y-1 tabular-nums">
              <dt className={dt}>매입일</dt>
              <dd>{row.boughtOn} ({kstDateTime(row.boughtAt)} 저장)</dd>
              <dt className={dt}>매입 총액</dt>
              <dd className="font-extrabold">{krw(row.totalAmount)}</dd>
              <dt className={dt}>현금</dt>
              <dd>{krw(row.cashAmount)}</dd>
              <dt className={dt}>이체</dt>
              <dd>{krw(row.transferAmount)}</dd>
              {row.exchangeAmount > 0 ? (
                <>
                  <dt className={dt}>교환</dt>
                  <dd>{krw(row.exchangeAmount)}</dd>
                </>
              ) : null}
            </dl>
            <div className="mt-2 flex flex-col gap-1">
              <input aria-label="메모" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="메모" className="h-8 px-2 rounded-md border border-line" />
              <input aria-label="세금 메모" value={taxMemo} onChange={(e) => setTaxMemo(e.target.value)} placeholder="세금 처리 메모" className="h-8 px-2 rounded-md border border-line" />
              <button type="button" disabled={busy} onClick={saveMemo} className="self-end h-7 px-3 rounded-md border border-line hover:bg-surface text-[12px]">
                메모 저장
              </button>
            </div>
          </section>
        </div>

        <section className={box}>
          <h2 className="font-extrabold text-[13px] mb-2">품목 {lines.length}줄</h2>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[980px]">
              <thead>
                <tr className="border-b border-line">
                  <th className={th}>줄</th>
                  <th className={th}>품목</th>
                  <th className={th}>재질·순도</th>
                  <th className={`${th} text-right`}>총중량</th>
                  <th className={`${th} text-right`}>알 뺀 중량</th>
                  <th className={th}>검사</th>
                  <th className={`${th} text-right`}>시세</th>
                  <th className={`${th} text-right`}>공제</th>
                  <th className={`${th} text-right`}>계산값</th>
                  <th className={`${th} text-right`}>매입가</th>
                  <th className={th}>재고</th>
                  <th className={th}>메모</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.lineNo} className="border-b border-line/60">
                    <td className={`${td} tabular-nums`}>{l.lineNo}</td>
                    <td className={td}>
                      {l.itemName} <span className="text-caption">({GP_CATEGORY_LABEL[l.category] ?? l.category})</span>
                    </td>
                    <td className={td}>
                      {GP_METAL_LABEL[l.metal]} {l.purityCode}
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{gram(l.weightG)}</td>
                    <td className={`${td} text-right tabular-nums`}>{gram(l.netWeightG)}</td>
                    <td className={td}>{GP_ASSAY_LABEL[l.assayMethod]}</td>
                    <td className={`${td} text-right tabular-nums`}>
                      {l.spotKrwPerGram.toLocaleString()}
                      {l.spotSource === "MANUAL" ? <span className="ml-0.5 text-caption">(입력)</span> : null}
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{l.deductPct}%</td>
                    <td className={`${td} text-right tabular-nums`}>{krw(l.calcPrice)}</td>
                    <td className={`${td} text-right tabular-nums font-bold`}>{krw(l.buyPrice)}</td>
                    <td className={td}>
                      <span className="tabular-nums">{l.serial ?? "—"}</span>
                      {l.itemStatus ? <span className="ml-1 text-caption">{GP_STATUS_LABEL[l.itemStatus]}</span> : null}
                    </td>
                    <td className={`${td} max-w-[160px] truncate`} title={l.memo ?? undefined}>{l.memo ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* 인쇄 전용 — 화면에는 보이지 않는다. 손님 서명용 종이. */}
      <div className="buyback-slip hidden print:block text-black bg-white text-[11pt]">
        <h1 className="text-[16pt] font-bold text-center mb-1">
          고금 매입 확인서{row.status === "VOIDED" ? " (취소된 전표)" : ""}
        </h1>
        <p className="text-center mb-3">
          {account.storeName} · 전표 #{row.buybackNo} · {row.boughtOn}
        </p>
        <table className="w-full border-collapse mb-3">
          <tbody>
            <tr>
              <td className="border border-black px-2 py-1 w-[25%]">판 분</td>
              <td className="border border-black px-2 py-1">{row.sellerName}{row.sellerBirthDate ? ` (${row.sellerBirthDate.slice(0, 4)}년생)` : ""}</td>
            </tr>
            <tr>
              <td className="border border-black px-2 py-1">신분 확인</td>
              <td className="border border-black px-2 py-1">
                {GP_ID_DOC_LABEL[row.idDocType]} · 확인 {row.idCheckedStaffName ?? ""}
              </td>
            </tr>
          </tbody>
        </table>
        <table className="w-full border-collapse mb-3">
          <thead>
            <tr>
              {["품목", "재질·순도", "중량(g)", "시세(원/g)", "공제", "매입가"].map((h) => (
                <th key={h} className="border border-black px-2 py-1 text-left">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.lineNo}>
                <td className="border border-black px-2 py-1">{l.itemName}</td>
                <td className="border border-black px-2 py-1">
                  {GP_METAL_LABEL[l.metal]} {l.purityCode}
                </td>
                <td className="border border-black px-2 py-1 text-right">
                  {gram(l.netWeightG)}
                  {l.netWeightG !== l.weightG ? ` (총 ${gram(l.weightG)})` : ""}
                </td>
                <td className="border border-black px-2 py-1 text-right">{l.spotKrwPerGram.toLocaleString()}</td>
                <td className="border border-black px-2 py-1 text-right">{l.deductPct}%</td>
                <td className="border border-black px-2 py-1 text-right">{krw(l.buyPrice)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mb-1">
          매입 총액 <b>{krw(row.totalAmount)}</b> (현금 {krw(row.cashAmount)} · 이체 {krw(row.transferAmount)}
          {row.exchangeAmount > 0 ? ` · 교환 ${krw(row.exchangeAmount)}` : ""})
        </p>
        <p className="text-[9pt] mb-6">
          위 물품을 정당한 소유자로서 매장에 판매하였음을 확인합니다. 매입 장부 작성과 도난품 확인을 위해 판 분의 이름·생년월일·연락처·주소·신분증
          정보를 받으며, 장부 보관 기간이 지나면 가립니다.
        </p>
        <p className="text-right">판 분 서명 ______________________</p>
      </div>
    </div>
  );
}
