"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { CustomerPicker } from "@/components/gp/CustomerPicker";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_ASSAY_LABEL,
  GP_BUYBACK_PURITIES,
  GP_CATEGORY_LABEL,
  GP_ID_DOC_LABEL,
  ageOn,
  buybackCalcPrice,
  krw,
  kstToday,
  type GpAssayMethod,
  type GpBuybackRow,
  type GpBuybackSpot,
  type GpCategory,
  type GpCustomerRow,
  type GpIdDocType,
  type GpMetalType,
  type GpStaffRow,
} from "@/lib/gp";

type LineDraft = {
  key: string;
  itemName: string;
  category: GpCategory;
  metal: GpMetalType;
  purityCode: string;
  weightG: string;
  netWeightG: string;
  assayMethod: GpAssayMethod;
  deductPct: string;
  spot: string;
  buyPrice: string;
  memo: string;
};

const CATEGORIES: GpCategory[] = ["RING", "NECKLACE", "BRACELET", "EARRING", "PENDANT", "ANKLET", "GOLD_BAR", "ETC"];

/** 손님에게 알리는 수집·이용 고지(추정 문구 — 처리방침 확정 때 같이 고친다). */
const NOTICE =
  "매입 장부 작성과 도난품 확인을 위해 판 분의 이름·생년월일·연락처·주소·신분증 종류와 번호 일부를 받습니다. 장부 보관 기간이 지나면 가립니다.";

/** 입력 시세가 공시와 이만큼(%) 넘게 다르면 경고하고 메모를 받는다(서버와 같은 값). */
const SPOT_DEVIATION_PCT = 10;

/** 1돈 = 3.75g. 중량 칸에 "2돈"처럼 쓰면 g 로 바꾼다. */
const DON_G = 3.75;

/**
 * "2돈"·"1.5 돈" 같은 입력을 g 문자열로 바꾼다.
 * @param v 중량 칸 값
 * @returns 바꾼 값(돈 표기가 아니면 그대로)
 */
function donToGram(v: string): string {
  const m = /^\s*(\d+(?:\.\d+)?)\s*돈\s*$/.exec(v);
  return m ? String(Math.round(Number(m[1]) * DON_G * 1000) / 1000) : v;
}

/**
 * 빈 품목 줄.
 * @param spot 지금 매입 시세
 * @returns 새 줄
 */
function blankLine(spot: GpBuybackSpot | null): LineDraft {
  return {
    key: crypto.randomUUID(),
    itemName: "",
    category: "RING",
    metal: "GOLD",
    purityCode: "18K",
    weightG: "",
    netWeightG: "",
    assayMethod: "STAMP",
    deductPct: "0",
    spot: spot?.goldKrwPerGram ? String(spot.goldKrwPerGram) : "",
    buyPrice: "",
    memo: "",
  };
}

/**
 * 줄 하나의 계산값과 실제 매입가.
 * @param l 줄
 * @param factors 순도 계수
 * @returns 계산값(없으면 null)·매입가(직접 넣지 않았으면 계산값)
 */
function priceOf(l: LineDraft, factors: Record<string, number>): { calc: number | null; buy: number | null } {
  const net = Number(l.netWeightG || l.weightG);
  const calc = buybackCalcPrice(net, factors[l.purityCode], Number(l.spot), Number(l.deductPct || 0));
  const buy = l.buyPrice.trim() ? Number(l.buyPrice) : calc;
  return { calc, buy: buy !== null && Number.isFinite(buy) ? buy : null };
}

/**
 * 고금 매입 등록 화면(주소 쿼리를 읽으려고 Suspense 로 감싼다).
 * @returns 고금 매입 등록 화면
 */
export default function GpBuybackNewPage() {
  return (
    <Suspense fallback={null}>
      <GpBuybackNewInner />
    </Suspense>
  );
}

/**
 * 고금 매입 등록 — 판 사람·신분 확인·품목 줄·지급. 저장하면 줄마다 재고에 들어가고 현금분은 시재에서 나간다.
 * 주소의 customerId(고객 카드의 매입 등록)로 고객을 미리 고른다.
 * @returns 고금 매입 등록 화면
 */
function GpBuybackNewInner() {
  const { token } = useBizSession();
  const router = useRouter();
  const presetCustomerId = useSearchParams().get("customerId");
  const presetDone = useRef(false);
  const [confirming, setConfirming] = useState(false);
  // 이체는 매입 자금 잔액까지만(서버도 막는다). 못 불러오면 null — 서버 판정에 맡긴다.
  const [fund, setFund] = useState<number | null>(null);
  const [spot, setSpot] = useState<GpBuybackSpot | null>(null);
  const [staff, setStaff] = useState<GpStaffRow[]>([]);
  const [boughtOn, setBoughtOn] = useState(() => kstToday());
  const [customer, setCustomer] = useState<{ id: string; name: string } | null>(null);
  const [useCustomerContact, setUseCustomerContact] = useState(false);
  const [sellerName, setSellerName] = useState("");
  const [birth, setBirth] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [idDocType, setIdDocType] = useState<GpIdDocType>("DRIVER_LICENSE");
  const [idDocTail, setIdDocTail] = useState("");
  const [idDocIssuedOn, setIdDocIssuedOn] = useState("");
  const [staffId, setStaffId] = useState("");
  const [noticeAck, setNoticeAck] = useState(false);
  const [suspicious, setSuspicious] = useState(false);
  const [suspiciousMemo, setSuspiciousMemo] = useState("");
  const [lines, setLines] = useState<LineDraft[]>(() => [blankLine(null)]);
  const [cash, setCash] = useState("");
  const [transfer, setTransfer] = useState("");
  const [exchange, setExchange] = useState("");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const requestId = useRef<string>(crypto.randomUUID());
  // 서버와 같은 범위(오늘부터 30일 전까지) — 미래 날짜로 만 나이 검사를 비키지 못하게.
  const [maxBoughtOn] = useState(() => kstToday());
  const [minBoughtOn] = useState(() => new Date(Date.now() + 9 * 3600_000 - 30 * 86_400_000).toISOString().slice(0, 10));

  useEffect(() => {
    let cancelled = false;
    void bizApiFetch<GpBuybackSpot>("/biz/gp/buybacks/spot", { token })
      .then((s) => {
        if (cancelled) return;
        setSpot(s);
        setLines((ls) =>
          ls.map((l) =>
            l.spot ? l : { ...l, spot: String((l.metal === "GOLD" ? s.goldKrwPerGram : s.silverKrwPerGram) ?? "") },
          ),
        );
      })
      .catch(() => {
        // 시세가 없어도 사람이 넣고 저장할 수 있다.
      });
    void bizApiFetch<{ balance: number }>("/biz/gp/buybacks/fund", { token })
      .then((r) => {
        if (!cancelled) setFund(r.balance);
      })
      .catch(() => {
        // 잔액 표시만 빠진다.
      });
    void bizApiFetch<{ staff: GpStaffRow[] }>("/biz/gp/staff", { token })
      .then((r) => {
        if (!cancelled) setStaff(r.staff.filter((s) => s.isActive));
      })
      .catch(() => {
        if (!cancelled) setError("매장 직원을 불러오지 못했습니다. 신분 확인 직원이 있어야 저장됩니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (!presetCustomerId || presetDone.current) return;
    presetDone.current = true;
    void bizApiFetch<GpCustomerRow>(`/biz/gp/customers/${encodeURIComponent(presetCustomerId)}`, { token })
      .then((row) => {
        setCustomer({ id: row.id, name: row.name });
        setSellerName(row.name);
        if (row.birthday && !row.birthdayLunar) setBirth(row.birthday);
      })
      .catch(() => {
        // 못 찾으면 직원이 직접 고른다.
      });
  }, [presetCustomerId, token]);

  const pickCustomer = (c: { id: string; name: string } | null) => {
    setCustomer(c);
    setUseCustomerContact(false);
    if (!c) return;
    setSellerName(c.name);
    void bizApiFetch<GpCustomerRow>(`/biz/gp/customers/${c.id}`, { token })
      .then((row) => {
        if (row.birthday && !row.birthdayLunar) setBirth(row.birthday);
      })
      .catch(() => {
        // 생일은 손으로 넣으면 된다.
      });
  };

  const priced = useMemo(() => lines.map((l) => priceOf(l, spot?.factors ?? {})), [lines, spot]);
  const total = priced.reduce((acc, p) => acc + (p.buy ?? 0), 0);
  const exchangeAmt = customer ? Number(exchange) || 0 : 0;
  const paid = (Number(cash) || 0) + (Number(transfer) || 0) + exchangeAmt;
  const minor = /^\d{4}-\d{2}-\d{2}$/.test(birth) && ageOn(birth, boughtOn) < 19;
  // 공시와 크게 다른 시세(원/돈을 원/g 칸에 넣은 실수 등)는 % 로 표시한다.
  const spotOff = lines.map((l) => {
    const live = l.metal === "GOLD" ? spot?.goldKrwPerGram : spot?.silverKrwPerGram;
    const v = Number(l.spot);
    if (!live || !v) return null;
    const pct = ((v - live) / live) * 100;
    return Math.abs(pct) > SPOT_DEVIATION_PCT ? Math.round(pct) : null;
  });
  const goldNet = lines.reduce((acc, l) => acc + (l.metal === "GOLD" ? Number(l.netWeightG || l.weightG) || 0 : 0), 0);
  const silverNet = lines.reduce((acc, l) => acc + (l.metal === "SILVER" ? Number(l.netWeightG || l.weightG) || 0 : 0), 0);

  const setLine = (key: string, patch: Partial<LineDraft>) =>
    setLines((ls) =>
      ls.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        if (patch.metal && patch.metal !== l.metal) {
          next.purityCode = GP_BUYBACK_PURITIES[patch.metal][patch.metal === "GOLD" ? 2 : 1];
          const s = patch.metal === "GOLD" ? spot?.goldKrwPerGram : spot?.silverKrwPerGram;
          next.spot = s ? String(s) : "";
        }
        return next;
      }),
    );

  /** 입력 검사 뒤 요약 확인 단계로 넘긴다. 저장은 확인 단계에서만. */
  const review = () => {
    setError(null);
    if (!sellerName.trim()) return setError("판 사람 이름을 넣으세요.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birth)) return setError("판 사람 생년월일을 넣으세요(만 나이 확인).");
    if (!staffId) return setError("신분을 확인한 직원을 고르세요.");
    if (!noticeAck) return setError("수집·이용 고지를 손님에게 알렸는지 체크하세요.");
    if (minor) return setError("만 19세 미만 손님에게서는 매입할 수 없습니다.");
    for (const [i, l] of lines.entries()) {
      const p = priced[i];
      if (!l.itemName.trim()) return setError(`${i + 1}번 줄 품목 이름을 넣으세요.`);
      if (p.calc === null) return setError(`${i + 1}번 줄 중량·시세를 넣으세요.`);
      if (p.buy === null || p.buy < 0) return setError(`${i + 1}번 줄 매입가가 올바르지 않습니다.`);
      if (p.buy !== p.calc && !l.memo.trim()) return setError(`${i + 1}번 줄 매입가가 계산값과 다르면 메모를 적으세요.`);
      if (spotOff[i] !== null && !l.memo.trim()) {
        return setError(`${i + 1}번 줄 시세가 공시와 ${spotOff[i]}% 다릅니다. 돈 단위 가격이 아닌지 보고, 맞으면 메모에 이유를 적으세요.`);
      }
    }
    if (paid !== total) return setError(`지급 합계(${krw(paid)})가 매입 총액(${krw(total)})과 같아야 합니다.`);
    if (fund !== null && (Number(transfer) || 0) > fund) {
      return setError(`이체(${krw(Number(transfer) || 0)})가 매입 자금 잔액(${krw(fund)})보다 많습니다. 매입 자금을 먼저 넣거나 현금으로 나누세요.`);
    }
    setConfirming(true);
  };

  const save = () => {
    setError(null);

    const body = {
      clientRequestId: requestId.current,
      boughtOn,
      customerId: customer?.id,
      sellerName: sellerName.trim(),
      sellerBirthDate: birth,
      useCustomerContact: customer ? useCustomerContact : undefined,
      sellerPhone: useCustomerContact ? undefined : phone.trim() || undefined,
      sellerAddress: useCustomerContact ? undefined : address.trim() || undefined,
      idDocType,
      idDocTail: idDocType === "RESIDENT_CARD" ? undefined : idDocTail.trim() || undefined,
      idDocIssuedOn: idDocIssuedOn || undefined,
      idCheckedStaffId: staffId,
      noticeAck: true,
      suspiciousFlag: suspicious || undefined,
      suspiciousMemo: suspicious ? suspiciousMemo.trim() || undefined : undefined,
      lines: lines.map((l, i) => ({
        itemName: l.itemName.trim(),
        category: l.category,
        metal: l.metal,
        purityCode: l.purityCode,
        weightG: Number(l.weightG),
        netWeightG: l.netWeightG ? Number(l.netWeightG) : undefined,
        assayMethod: l.assayMethod,
        spotKrwPerGram: Number(l.spot),
        deductPct: Number(l.deductPct || 0),
        buyPrice: priced[i].buy,
        memo: l.memo.trim() || undefined,
      })),
      cashAmount: Number(cash) || 0,
      transferAmount: Number(transfer) || 0,
      exchangeAmount: exchangeAmt || undefined,
      memo: memo.trim() || undefined,
    };
    setSaving(true);
    void bizApiFetch<GpBuybackRow>("/biz/gp/buybacks", {
      method: "POST",
      token,
      idempotencyKey: requestId.current,
      body,
    })
      .then((r) => router.replace(`/gp/buybacks/${r.id}`))
      .catch((e) => {
        setError(
          e instanceof BizApiError
            ? e.message
            : "저장하지 못했습니다. 다시 누르기 전에 고금 매입 목록에 이미 저장됐는지 먼저 보세요.",
        );
        setSaving(false);
        setConfirming(false);
      });
  };

  const box = "rounded-md border border-line bg-white p-3";
  const label = "text-[12px] font-semibold text-caption";
  const input = "h-8 px-2 rounded border border-line bg-white";
  const th = "px-1.5 py-1 text-left font-bold text-[11px] text-caption whitespace-nowrap";

  return (
    <div className="flex-1 overflow-auto bg-ground">
      <div className="max-w-[1180px] mx-auto p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight m-0">고금 매입 등록</h1>
          <span className="text-caption text-[12px]">
            매입 시세(손님이 팔 때 값) 금 {krw(spot?.goldKrwPerGram ?? null)}/g · 은 {krw(spot?.silverKrwPerGram ?? null)}/g
            {spot?.asOf ? ` · ${spot.asOf.slice(0, 10)} 기준` : ""}
          </span>
          <label className="ml-auto flex items-center gap-1">
            <span className={label}>매입일</span>
            <input type="date" value={boughtOn} min={minBoughtOn} max={maxBoughtOn} onChange={(e) => setBoughtOn(e.target.value)} className={input} />
          </label>
        </div>

        <section className={box}>
          <h2 className="-mx-3 -mt-3 mb-3 px-3 h-10 flex items-center border-b border-line bg-surface rounded-t-md font-semibold text-[13px]">판 사람</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-2">
            <div className="flex flex-col gap-1">
              <span className={label}>고객 연결(선택, 없으면 1회성 손님)</span>
              <CustomerPicker token={token} value={customer} onChange={pickCustomer} />
            </div>
            <label className="flex flex-col gap-1">
              <span className={label}>이름</span>
              <input value={sellerName} onChange={(e) => setSellerName(e.target.value)} className={input} />
            </label>
            <label className="flex flex-col gap-1">
              <span className={label}>생년월일</span>
              <input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} className={input} />
            </label>
          </div>
          {customer ? (
            <label className="mt-2 flex items-center gap-1.5 cursor-pointer w-fit">
              <input
                type="checkbox"
                checked={useCustomerContact}
                onChange={(e) => setUseCustomerContact(e.target.checked)}
                className="accent-primary"
              />
              <span className="font-semibold">고객 정보의 연락처·주소 그대로 쓰기</span>
            </label>
          ) : null}
          {!useCustomerContact ? (
            <div className="mt-2 grid grid-cols-[minmax(180px,240px)_1fr] gap-2">
              <label className="flex flex-col gap-1">
                <span className={label}>연락처</span>
                <input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="010-0000-0000" className={input} />
              </label>
              <label className="flex flex-col gap-1">
                <span className={label}>주소</span>
                <input value={address} onChange={(e) => setAddress(e.target.value)} className={input} />
              </label>
            </div>
          ) : null}
          {minor ? (
            <div role="alert" className="mt-2 p-2 rounded-md border border-red-300 bg-red-50 text-red-700">
              <div className="font-bold">만 19세 미만 손님입니다. 보호자가 함께 와도 매입할 수 없습니다.</div>
            </div>
          ) : null}
        </section>

        <section className={box}>
          <h2 className="-mx-3 -mt-3 mb-3 px-3 h-10 flex items-center border-b border-line bg-surface rounded-t-md font-semibold text-[13px]">신분 확인</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2">
            <label className="flex flex-col gap-1">
              <span className={label}>신분증</span>
              <select value={idDocType} onChange={(e) => setIdDocType(e.target.value as GpIdDocType)} className={input}>
                {(Object.keys(GP_ID_DOC_LABEL) as GpIdDocType[]).map((k) => (
                  <option key={k} value={k}>
                    {GP_ID_DOC_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            {idDocType === "RESIDENT_CARD" ? (
              <label className="flex flex-col gap-1">
                <span className={label}>발급일(주민등록증은 번호를 받지 않음)</span>
                <input type="date" value={idDocIssuedOn} onChange={(e) => setIdDocIssuedOn(e.target.value)} className={input} />
              </label>
            ) : (
              <label className="flex flex-col gap-1">
                <span className={label}>번호 뒤 4자리 이하</span>
                <input maxLength={4} value={idDocTail} onChange={(e) => setIdDocTail(e.target.value.replace(/[^0-9A-Za-z]/g, ""))} className={input} />
              </label>
            )}
            <label className="flex flex-col gap-1">
              <span className={label}>확인한 직원</span>
              <select value={staffId} onChange={(e) => setStaffId(e.target.value)} className={input}>
                <option value="">고르세요</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.position ? ` (${s.position})` : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-2 flex items-start gap-1.5 cursor-pointer">
            <input type="checkbox" checked={noticeAck} onChange={(e) => setNoticeAck(e.target.checked)} className="accent-primary mt-0.5" />
            <span>
              <span className="font-semibold">손님에게 아래 내용을 알렸습니다.</span>
              <span className="block text-caption text-[12px]">{NOTICE}</span>
            </span>
          </label>
          <label className="mt-2 flex items-center gap-1.5 cursor-pointer w-fit">
            <input type="checkbox" checked={suspicious} onChange={(e) => setSuspicious(e.target.checked)} className="accent-primary" />
            <span className="font-semibold">도난품 의심 메모 남기기</span>
          </label>
          {suspicious ? (
            <input value={suspiciousMemo} onChange={(e) => setSuspiciousMemo(e.target.value)} placeholder="의심 이유" className={`${input} mt-1 w-full`} />
          ) : null}
        </section>

        <section className={box}>
          <div className="-mx-3 -mt-3 mb-3 px-3 min-h-10 py-1.5 flex flex-wrap items-center gap-2 border-b border-line bg-surface rounded-t-md">
            <h2 className="font-semibold text-[13px]">품목</h2>
            <span className="text-caption text-[12px]">줄 하나가 재고 하나로 들어갑니다. 계산값 = 알 뺀 중량 × 순도 계수 × 시세 × (1 − 공제율)</span>
            <button type="button" onClick={() => setLines((ls) => [...ls, blankLine(spot)])} className="ml-auto h-7 px-3 rounded-md border border-line hover:bg-surface">
              줄 더하기
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[1080px]">
              <thead>
                <tr className="border-b border-line">
                  <th className={th}>품목</th>
                  <th className={th}>분류</th>
                  <th className={th}>재질</th>
                  <th className={th}>순도</th>
                  <th className={th} title="2돈처럼 쓰면 g로 바꿉니다(1돈 = 3.75g)">총중량(g)</th>
                  <th className={th}>알 뺀 중량</th>
                  <th className={th}>검사</th>
                  <th className={th}>시세(원/g)</th>
                  <th className={th}>공제(%)</th>
                  <th className={`${th} text-right`}>계산값</th>
                  <th className={th}>매입가</th>
                  <th className={th}>메모</th>
                  <th className={th}></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => {
                  const p = priced[i];
                  const differs = p.buy !== null && p.calc !== null && p.buy !== p.calc;
                  const cell = "h-7 px-1.5 rounded border border-line bg-white text-[12px]";
                  return (
                    <tr key={l.key} className="border-b border-line/60">
                      <td className="p-1"><input aria-label="품목" value={l.itemName} onChange={(e) => setLine(l.key, { itemName: e.target.value })} placeholder="예: 18K 반지" className={`${cell} w-36`} /></td>
                      <td className="p-1">
                        <select aria-label="분류" value={l.category} onChange={(e) => setLine(l.key, { category: e.target.value as GpCategory })} className={cell}>
                          {CATEGORIES.map((c) => <option key={c} value={c}>{GP_CATEGORY_LABEL[c]}</option>)}
                        </select>
                      </td>
                      <td className="p-1">
                        <select aria-label="재질" value={l.metal} onChange={(e) => setLine(l.key, { metal: e.target.value as GpMetalType })} className={cell}>
                          <option value="GOLD">금</option>
                          <option value="SILVER">은</option>
                        </select>
                      </td>
                      <td className="p-1">
                        <select aria-label="순도" value={l.purityCode} onChange={(e) => setLine(l.key, { purityCode: e.target.value })} className={cell}>
                          {GP_BUYBACK_PURITIES[l.metal].map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </td>
                      <td className="p-1"><input aria-label="총중량" inputMode="decimal" value={l.weightG} onChange={(e) => setLine(l.key, { weightG: e.target.value })} onBlur={(e) => setLine(l.key, { weightG: donToGram(e.target.value) })} placeholder="g 또는 2돈" className={`${cell} w-20 text-right tabular-nums`} /></td>
                      <td className="p-1"><input aria-label="알 뺀 중량" inputMode="decimal" value={l.netWeightG} onChange={(e) => setLine(l.key, { netWeightG: e.target.value })} onBlur={(e) => setLine(l.key, { netWeightG: donToGram(e.target.value) })} placeholder={l.weightG || "같음"} className={`${cell} w-20 text-right tabular-nums`} /></td>
                      <td className="p-1">
                        <select aria-label="검사 방법" value={l.assayMethod} onChange={(e) => setLine(l.key, { assayMethod: e.target.value as GpAssayMethod })} className={cell}>
                          {(Object.keys(GP_ASSAY_LABEL) as GpAssayMethod[]).map((k) => <option key={k} value={k}>{GP_ASSAY_LABEL[k]}</option>)}
                        </select>
                      </td>
                      <td className="p-1"><input aria-label="시세" inputMode="numeric" value={l.spot} onChange={(e) => setLine(l.key, { spot: e.target.value })} title={spotOff[i] !== null ? `공시와 ${spotOff[i]}% 다름` : undefined} className={`${cell} w-24 text-right tabular-nums ${spotOff[i] !== null ? "border-red-500 bg-red-50" : ""}`} /></td>
                      <td className="p-1"><input aria-label="공제율" inputMode="decimal" value={l.deductPct} onChange={(e) => setLine(l.key, { deductPct: e.target.value })} className={`${cell} w-14 text-right tabular-nums`} /></td>
                      <td className="p-1 text-right tabular-nums whitespace-nowrap">{krw(p.calc)}</td>
                      <td className="p-1"><input aria-label="매입가" inputMode="numeric" value={l.buyPrice} onChange={(e) => setLine(l.key, { buyPrice: e.target.value })} placeholder={p.calc !== null ? String(p.calc) : ""} className={`${cell} w-28 text-right tabular-nums ${differs ? "border-amber-500" : ""}`} /></td>
                      <td className="p-1"><input aria-label="줄 메모" value={l.memo} onChange={(e) => setLine(l.key, { memo: e.target.value })} placeholder={differs || spotOff[i] !== null ? "이유 필수" : ""} className={`${cell} w-32`} /></td>
                      <td className="p-1">
                        {lines.length > 1 ? (
                          <button type="button" aria-label="줄 빼기" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="h-7 px-2 rounded border border-line hover:bg-surface text-[11px] whitespace-nowrap">
                            빼기
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {spotOff.some((x) => x !== null) ? (
            <p className="mt-1 text-red-700 text-[12px] font-semibold">
              시세가 공시와 {SPOT_DEVIATION_PCT}% 넘게 다른 줄이 있습니다({spotOff.map((x, i) => (x !== null ? `${i + 1}번 ${x > 0 ? "+" : ""}${x}%` : null)).filter(Boolean).join(", ")}). 시세 칸은 원/g 입니다. 돈당 가격이면 3.75로 나누세요.
            </p>
          ) : null}
        </section>

        <section className={box}>
          <div className="-mx-3 -mt-3 px-3 min-h-10 py-1.5 flex flex-wrap items-center gap-3 border-b border-line bg-surface rounded-t-md">
            <h2 className="font-semibold text-[13px]">지급</h2>
            <span className="tabular-nums">
              매입 총액 <b>{krw(total)}</b>
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1">
              <span className={label}>현금</span>
              <input inputMode="numeric" value={cash} onChange={(e) => setCash(e.target.value)} placeholder="0" className={`${input} w-32 text-right tabular-nums`} />
            </label>
            <label className="flex items-center gap-1">
              <span className={label}>이체</span>
              <input inputMode="numeric" value={transfer} onChange={(e) => setTransfer(e.target.value)} placeholder="0" className={`${input} w-32 text-right tabular-nums ${fund !== null && (Number(transfer) || 0) > fund ? "border-red-500 bg-red-50" : ""}`} />
              {fund !== null ? (
                <a href="/gp/buybacks/fund" target="_blank" rel="noreferrer" className={`text-[11px] tabular-nums whitespace-nowrap hover:underline ${(Number(transfer) || 0) > fund ? "text-red-600 font-bold" : "text-caption"}`}>
                  자금 {krw(fund)}
                </a>
              ) : null}
            </label>
            <label className="flex items-center gap-1" title={customer ? undefined : "고객을 고른 매입만 교환할 수 있습니다."}>
              <span className={label}>교환</span>
              <input
                inputMode="numeric"
                disabled={!customer}
                value={customer ? exchange : ""}
                onChange={(e) => setExchange(e.target.value)}
                placeholder={customer ? "0" : "고객 필요"}
                className={`${input} w-32 text-right tabular-nums disabled:bg-surface`}
              />
            </label>
            <button type="button" onClick={() => { setCash(String(total)); setTransfer(""); setExchange(""); }} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
              전액 현금
            </button>
            <span className={`tabular-nums text-[12px] ${paid === total ? "text-caption" : "text-red-600 font-bold"}`}>
              지급 합계 {krw(paid)}
            </span>
          </div>
          <p className="mt-1 text-caption text-[12px]">
            현금은 시재에서 바로 나갑니다. 이체는 시재에 적지 않습니다. 교환은 손님에게 주지 않고 그 손님의 미리 받은 돈으로 넘겨,
            다음 판매 잔금에서 빠집니다(판매 화면 고금 칸에 또 적지 않습니다).
          </p>
          <input aria-label="전표 메모" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="전표 메모(선택)" className={`${input} mt-2 w-full`} />
        </section>

        {error ? <div role="alert" className="text-danger font-semibold">{error}</div> : null}
        {confirming ? (
          <section role="alertdialog" aria-label="저장 전 확인" className="rounded-md border-2 border-primary bg-white p-3">
            <h2 className="font-semibold text-[13px]">저장하면 바로 재고에 들어가고 현금이 시재에서 나갑니다. 손님과 함께 확인하세요.</h2>
            <dl className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2 tabular-nums">
              <div><dt className={label}>판 사람</dt><dd className="font-bold">{sellerName.trim()}</dd></div>
              <div><dt className={label}>매입 총액</dt><dd className="font-bold text-[15px]">{krw(total)}</dd></div>
              <div><dt className={label}>현금</dt><dd className="font-bold">{krw(Number(cash) || 0)}</dd></div>
              <div><dt className={label}>이체</dt><dd className="font-bold">{krw(Number(transfer) || 0)}</dd></div>
              <div><dt className={label}>교환</dt><dd className="font-bold">{krw(exchangeAmt)}</dd></div>
              <div><dt className={label}>순중량</dt><dd className="font-bold">{goldNet ? `금 ${goldNet.toFixed(2)}g` : ""}{goldNet && silverNet ? " · " : ""}{silverNet ? `은 ${silverNet.toFixed(2)}g` : ""}</dd></div>
              <div><dt className={label}>줄 수</dt><dd className="font-bold">{lines.length}줄</dd></div>
              {boughtOn !== maxBoughtOn ? <div><dt className={label}>매입일</dt><dd className="font-bold text-red-700">{boughtOn}(지난 날짜, 시재도 그날로 들어감)</dd></div> : null}
            </dl>
          </section>
        ) : null}
        <div className="flex justify-end gap-2">
          {confirming ? (
            <>
              <button type="button" disabled={saving} onClick={() => setConfirming(false)} className="h-9 px-4 rounded-md border border-line bg-white hover:bg-surface">
                고치기
              </button>
              <button type="button" disabled={saving} onClick={save} className="h-9 px-6 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
                {saving ? "저장 중…" : "확인하고 저장"}
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => router.push("/gp/buybacks")} className="h-9 px-4 rounded-md border border-line bg-white hover:bg-surface">
                목록으로
              </button>
              <button type="button" onClick={review} className="h-9 px-6 rounded-md bg-primary hover:bg-primary-light text-white font-bold">
                매입 저장
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
