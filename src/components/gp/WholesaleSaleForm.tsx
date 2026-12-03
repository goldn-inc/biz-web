"use client";

/*
 * 도매 판매 등록 창(골드펜 판매 등록 24줄 전표, 11-20 4단계·D18). 줄 계산은 lib/wholesaleCalc(서버와 같은 식)로 미리 보이고
 * 저장 값은 서버가 다시 셈한다. 같이 받은 결제·DC 는 거래처 결제 줄로 들어가고 금&현금 시재에는 자동으로 안 들어간다.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_PURITY_CODES,
  gram,
  krw,
  kstToday,
  type GpItemDetail,
  type GpMaterialStandard,
  type GpReceivableRow,
  type GpSale,
  type GpSpotNotice,
  type GpSupplierRow,
} from "@/lib/gp";
import { donOf, WHOLESALE_PURITY_PCT, wholesaleLineCalc } from "@/lib/wholesaleCalc";

const LINES = 24;
const cell = "h-7 w-full px-1 rounded border border-line bg-white text-[12px]";
const num = `${cell} text-right tabular-nums`;
const th = "px-1 py-1 border border-line bg-surface text-[11px] font-semibold text-caption whitespace-nowrap";
const td = "px-0.5 py-0.5 border border-line";
const tdNum = "px-1 py-0.5 border border-line text-right tabular-nums text-[12px] whitespace-nowrap";

type Line = {
  serial: string;
  item: GpItemDetail | null;
  lookup: "idle" | "busy" | "miss";
  freeName: string;
  freeMetal: "GOLD" | "SILVER";
  purityCode: string;
  qty: string;
  totalGram: string;
  stoneGram: string;
  haeri: string;
  unit: boolean;
  laborBase: string;
  laborExtra: string;
  laborCenter: string;
  laborSub: string;
  /** 기본·추가 공임을 공임등급으로 채운 값이면 true — 사람이 고치면 false 가 되어 등급을 바꿔도 덮지 않는다. */
  laborAuto: boolean;
};
type Pay = { kind: "PAYMENT" | "DC"; pureGram: string; krw: string; memo: string };

const EMPTY_LINE: Line = {
  serial: "",
  item: null,
  lookup: "idle",
  freeName: "",
  freeMetal: "GOLD",
  purityCode: "14K",
  qty: "1",
  totalGram: "",
  stoneGram: "",
  haeri: "",
  unit: false,
  laborBase: "",
  laborExtra: "",
  laborCenter: "",
  laborSub: "",
  laborAuto: false,
};
const EMPTY_PAY: Pay = { kind: "PAYMENT", pureGram: "", krw: "", memo: "" };
const n = (v: string): number | null => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const filled = (l: Line) => !!l.item || !!l.freeName.trim();

/**
 * 도매 판매 전표 — 머리(거래처·거래일·거래형태·해리·부가세·공임등급·앞뒷시세) + 24줄 + 결제 4줄 + 합계·이 판매 뒤 미수.
 * @param props token, 저장 뒤 콜백, 주소로 넘어온 거래처·시리얼(도매 주문 줄의 「판매등록」)
 * @returns 도매 판매 등록 화면
 */
export function WholesaleSaleForm({
  token,
  onSaved,
  presetSupplierId,
  presetSerial,
}: {
  token: string;
  onSaved?: (sale: GpSale) => void;
  presetSupplierId?: string | null;
  presetSerial?: string | null;
}) {
  const [suppliers, setSuppliers] = useState<GpSupplierRow[]>([]);
  const [standards, setStandards] = useState<GpMaterialStandard[]>([]);
  const [latest, setLatest] = useState<GpSpotNotice | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [supplierId, setSupplierId] = useState("");
  const [tradedOn, setTradedOn] = useState(kstToday);
  const [dealType, setDealType] = useState<"WEIGHT" | "PRICE">("WEIGHT");
  const [haeri, setHaeri] = useState("1.10");
  const [vatRate, setVatRate] = useState("0");
  const [laborGrade, setLaborGrade] = useState("");
  const [priceSide, setPriceSide] = useState<"FRONT" | "BACK">("FRONT");
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [memo, setMemo] = useState("");
  const [lines, setLines] = useState<Line[]>(() => Array.from({ length: LINES }, () => ({ ...EMPTY_LINE })));
  const [pays, setPays] = useState<Pay[]>(() => Array.from({ length: 4 }, () => ({ ...EMPTY_PAY })));
  const [due, setDue] = useState<GpReceivableRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<GpSale | null>(null);
  const submitKey = useRef<string>(crypto.randomUUID());
  // 주소로 넘어온 거래처·시리얼은 거래처 목록을 받은 뒤 한 번만 채운다. 최신 핸들러를 쓰려고 ref 에 담는다.
  const applyPreset = useRef<(list: GpSupplierRow[]) => void>(() => undefined);
  const presetDone = useRef(false);
  // 마지막으로 고른 공임등급 — 등급을 연달아 바꿀 때 늦게 온 옛 등급 응답을 버린다.
  const gradeRef = useRef("");

  useEffect(() => {
    let alive = true;
    void Promise.all([
      bizApiFetch<{ suppliers: GpSupplierRow[] }>("/biz/gp/suppliers", { token }),
      bizApiFetch<{ standards: GpMaterialStandard[] }>("/biz/gp/materials", { token }),
      bizApiFetch<{ notice: GpSpotNotice | null }>("/biz/gp/spot-notices/latest", { token }),
    ])
      .then(([s, m, l]) => {
        if (!alive) return;
        const list = s.suppliers.filter((x) => x.isActive && x.type !== "REFERRER");
        setSuppliers(list);
        if (!presetDone.current) {
          presetDone.current = true;
          applyPreset.current(list);
        }
        setStandards(m.standards);
        setLatest(l.notice);
        if (l.notice) {
          setFront(String(l.notice.frontKrwPerGram));
          setBack(l.notice.backKrwPerGram ? String(l.notice.backKrwPerGram) : "");
        }
      })
      .catch((e) => {
        if (alive) setLoadError(e instanceof BizApiError ? e.message : "거래처·재질 기준을 불러오지 못했습니다.");
      });
    return () => {
      alive = false;
    };
  }, [token]);

  /**
   * 거래처를 고르면 그 거래처의 기본값(거래형태·해리·부가세·공임등급)과 지금 미수를 가져온다.
   * @param id 거래처 id
   * @param list 거래처 목록(목록을 막 받은 때는 상태가 아직 비어 있어 넘겨준다)
   * @returns 고른 뒤의 공임등급
   */
  const pickSupplier = (id: string, list: GpSupplierRow[] = suppliers): string => {
    setSupplierId(id);
    setDue(null);
    const s = list.find((x) => x.id === id);
    let grade = laborGrade;
    if (s) {
      if (s.dealType) setDealType(s.dealType);
      if (s.hallmarkFactor) setHaeri(s.hallmarkFactor.toFixed(2));
      if (s.vatRate != null) setVatRate(String(s.vatRate));
      grade = s.laborGrade ? String(s.laborGrade) : "";
      changeGrade(grade);
    }
    if (id) {
      void bizApiFetch<{ rows: GpReceivableRow[] }>("/biz/gp/receivables?all=true", { token })
        .then((r) => setDue(r.rows.find((x) => x.supplierId === id) ?? null))
        .catch(() => setDue(null));
    }
    return grade;
  };

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  /**
   * 줄 i 의 시리얼로 재고 개체를 찾아 줄을 채우고, 공임등급이 있으면 공임도 채운다.
   * @param i 줄 번호
   * @param serialArg 넣을 시리얼(없으면 줄에 적힌 값)
   * @param gradeArg 쓸 공임등급(없으면 지금 값 — 거래처를 막 고른 때는 상태가 아직 옛 값이라 넘겨준다)
   */
  const lookupSerial = (i: number, serialArg?: string, gradeArg?: string) => {
    const serial = (serialArg ?? lines[i].serial).trim();
    const grade = gradeArg ?? laborGrade;
    if (!serial) {
      setLine(i, { item: null, lookup: "idle" });
      return;
    }
    setLine(i, { ...(serialArg !== undefined ? { serial } : {}), lookup: "busy" });
    void bizApiFetch<GpItemDetail>(`/biz/gp/items/${encodeURIComponent(serial)}`, { token })
      .then((it) => {
        if (it.status !== "IN_STOCK") {
          setLine(i, { item: null, lookup: "miss" });
          setError(`${serial} 은 재고 상태가 아닙니다.`);
          return;
        }
        setLine(i, { item: it, lookup: "idle", qty: "1", totalGram: it.weightG != null ? String(it.weightG) : "", purityCode: it.purityCode, freeMetal: it.metalType });
        if (grade) fillLabor(i, it.serial, grade);
      })
      .catch(() => setLine(i, { item: null, lookup: "miss" }));
  };

  /**
   * 줄 i 의 기본·추가 공임을 공임등급 값으로 채운다. 비어 있거나 전에 자동으로 채운 칸만 — 사람이 넣은 값은 두고,
   * 응답이 오기 전에 줄의 개체가 바뀌었으면 버린다.
   * @param i 줄 번호
   * @param serial 개체 시리얼
   * @param grade 공임등급(빈 값이면 자동으로 채운 값을 지운다)
   */
  const fillLabor = (i: number, serial: string, grade: string) => {
    const apply = (base: string, extra: string) =>
      setLines((ls) =>
        ls.map((l, k) => {
          if (k !== i || l.item?.serial !== serial) return l;
          if (!l.laborAuto && (l.laborBase !== "" || l.laborExtra !== "")) return l;
          return { ...l, laborBase: base, laborExtra: extra, laborAuto: base !== "" || extra !== "" };
        }),
      );
    if (!grade) {
      apply("", "");
      return;
    }
    void bizApiFetch<{ laborBase: number | null; laborExtra: number | null }>(
      `/biz/gp/sales/wholesale/labor?serial=${encodeURIComponent(serial)}&grade=${grade}`,
      { token },
    )
      .then((r) => gradeRef.current === grade && apply(r.laborBase != null ? String(r.laborBase) : "", r.laborExtra != null ? String(r.laborExtra) : ""))
      .catch(() => undefined);
  };

  /** 공임등급을 바꾸면 개체 줄의 자동 공임도 그 등급으로 다시 채운다. */
  const changeGrade = (grade: string) => {
    gradeRef.current = grade;
    setLaborGrade(grade);
    lines.forEach((l, i) => {
      if (l.item) fillLabor(i, l.item.serial, grade);
    });
  };

  useEffect(() => {
    applyPreset.current = (list) => {
      const grade = presetSupplierId && list.some((x) => x.id === presetSupplierId) ? pickSupplier(presetSupplierId, list) : laborGrade;
      if (presetSerial) lookupSerial(0, presetSerial, grade);
    };
  });

  const head = {
    dealType,
    haeri: Number(haeri) || 1,
    vatRate: Number(vatRate) || 0,
    pricePerG: dealType === "PRICE" ? n(priceSide === "FRONT" ? front : back) : null,
  };
  // 재질 기준을 못 받았을 때의 기본값은 서버(defaultMaterialStandard)와 같게 — 14K·18K 만 해리 적용.
  const applyOf = useCallback((code: string) => standards.find((s) => s.purityCode === code)?.applyHallmark ?? ["14K", "18K"].includes(code), [standards]);
  const calcs = lines.map((l) => {
    if (!filled(l)) return null;
    const code = l.item ? l.item.purityCode : l.purityCode;
    const metal = l.item ? l.item.metalType : l.freeMetal;
    return wholesaleLineCalc(head, {
      qty: Number(l.qty) || 1,
      totalGram: n(l.totalGram),
      stoneGram: n(l.stoneGram),
      purityPct: WHOLESALE_PURITY_PCT[code] ?? null,
      metal,
      applyHallmark: applyOf(code),
      haeri: n(l.haeri),
      isUnitPriced: l.unit,
      labor: (n(l.laborBase) ?? 0) + (n(l.laborExtra) ?? 0) + (n(l.laborCenter) ?? 0) + (n(l.laborSub) ?? 0),
    });
  });
  const sum = useMemo(() => {
    let pure = 0;
    let duePure = 0;
    let labor = 0;
    let goldKrw = 0;
    let supply = 0;
    let vat = 0;
    let unknown = false;
    for (const c of calcs) {
      if (!c) continue;
      pure += c.pureGram;
      duePure += c.duePureGram;
      labor += c.laborKrw;
      if (c.goldKrw == null || c.supplyKrw == null || c.vatKrw == null) unknown = true;
      else {
        goldKrw += c.goldKrw;
        supply += c.supplyKrw;
        vat += c.vatKrw;
      }
    }
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    return { pure: r3(pure), duePure: r3(duePure), labor, goldKrw, supply, vat, total: supply + vat, unknown };
  }, [calcs]);
  const paid = pays.reduce((a, p) => ({ pure: a.pure + (n(p.pureGram) ?? 0), krw: a.krw + (n(p.krw) ?? 0) }), { pure: 0, krw: 0 });
  const afterPure = Math.round(((due?.duePureGram ?? 0) + sum.duePure - paid.pure) * 1000) / 1000;
  const afterKrw = (due?.dueKrw ?? 0) + sum.total - paid.krw;
  const lineCount = lines.filter(filled).length;
  /** 서버가 거절할 줄(은 시세 거래, 총중량 없는 줄)을 저장 전에 알린다. */
  const lineProblem = lines
    .map((l, i) => {
      if (!filled(l) || l.unit) return null;
      const metal = l.item ? l.item.metalType : l.freeMetal;
      if (dealType === "PRICE" && metal === "SILVER") return `${i + 1}번 줄: 은은 시세 거래에서 단가상품으로 적으세요.`;
      if (n(l.totalGram) == null) return `${i + 1}번 줄: 총중량을 넣거나 단가상품으로 적으세요.`;
      return null;
    })
    .find((x) => x !== null);
  const ready = !!supplierId && lineCount > 0 && !sum.unknown && !lineProblem && standards.length > 0 && !busy && lines.every((l) => l.lookup !== "busy");

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const body = {
        supplierId,
        tradedOn,
        dealType,
        haeri: Number(haeri),
        vatRate: Number(vatRate) || 0,
        ...(laborGrade ? { laborGrade: Number(laborGrade) } : {}),
        ...(dealType === "PRICE" ? { priceSide } : {}),
        ...(n(front) ? { frontPricePerG: Number(front) } : {}),
        ...(n(back) ? { backPricePerG: Number(back) } : {}),
        ...(memo.trim() ? { memo: memo.trim() } : {}),
        lines: lines.filter(filled).map((l) => {
          const labor = {
            ...(n(l.laborBase) ? { laborBase: Number(l.laborBase) } : {}),
            ...(n(l.laborExtra) ? { laborExtra: Number(l.laborExtra) } : {}),
            ...(n(l.laborCenter) ? { laborCenter: Number(l.laborCenter) } : {}),
            ...(n(l.laborSub) ? { laborSub: Number(l.laborSub) } : {}),
          };
          const common = {
            ...(n(l.totalGram) != null ? { totalGram: Number(l.totalGram) } : {}),
            ...(n(l.stoneGram) != null ? { stoneGram: Number(l.stoneGram) } : {}),
            ...(n(l.haeri) != null ? { haeri: Number(l.haeri) } : {}),
            ...(l.unit ? { isUnitPriced: true } : {}),
            ...labor,
          };
          return l.item
            ? { gpItemId: l.item.id, ...common }
            : { freeName: l.freeName.trim(), freeMetal: l.freeMetal, purityCode: l.purityCode, qty: Number(l.qty) || 1, ...common };
        }),
        payments: pays
          .filter((p) => (n(p.pureGram) ?? 0) > 0 || (n(p.krw) ?? 0) > 0)
          .map((p) => ({ kind: p.kind, ...(n(p.pureGram) ? { pureGram: Number(p.pureGram) } : {}), ...(n(p.krw) ? { krw: Number(p.krw) } : {}), ...(p.memo.trim() ? { memo: p.memo.trim() } : {}) })),
      };
      const sale = await bizApiFetch<GpSale>("/biz/gp/sales/wholesale", { method: "POST", token, body, idempotencyKey: submitKey.current });
      setSaved(sale);
      onSaved?.(sale);
      submitKey.current = crypto.randomUUID();
      setLines(Array.from({ length: LINES }, () => ({ ...EMPTY_LINE })));
      setPays(Array.from({ length: 4 }, () => ({ ...EMPTY_PAY })));
      setMemo("");
      pickSupplier(supplierId);
    } catch (e) {
      setError(e instanceof BizApiError ? e.message : "판매를 저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const field = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";
  const label = "text-[12px] font-bold text-caption";

  return (
    <div className="flex-1 overflow-auto bg-white">
      <div className="px-4 pt-3 pb-3 border-b border-line flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="m-0 text-xl font-bold tracking-tight">도매 판매 등록</h1>
          {saved ? (
            <span role="status" className="text-emerald-700 text-[12px] font-semibold">
              판매 #{saved.saleNo} 저장됨 · {krw(saved.totalAmount)}
            </span>
          ) : null}
          <Link href="/gp/sales/receivables" className="ml-auto text-[12px] text-primary hover:underline">
            미수현황 →
          </Link>
        </div>
        {loadError ? <p role="alert" className="m-0 text-red-600 text-[12px]">{loadError}</p> : null}
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-x-3 gap-y-2">
          <label className="flex flex-col gap-0.5">
            <span className={label}>거래처 *</span>
            <select value={supplierId} onChange={(e) => pickSupplier(e.target.value)} className={field} aria-label="거래처">
              <option value="">고르세요</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-0.5">
            <span className={label}>거래일</span>
            <input type="date" value={tradedOn} onChange={(e) => setTradedOn(e.target.value)} className={field} />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className={label}>거래형태</span>
            <select value={dealType} onChange={(e) => setDealType(e.target.value as "WEIGHT" | "PRICE")} className={field}>
              <option value="WEIGHT">중량 거래(순금은 금으로)</option>
              <option value="PRICE">시세 거래(금값을 돈으로)</option>
            </select>
          </label>
          <label className="flex flex-col gap-0.5">
            <span className={label}>적용해리</span>
            <input value={haeri} onChange={(e) => setHaeri(e.target.value)} inputMode="decimal" className={`${field} text-right`} />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className={label}>부가세(%)</span>
            <input value={vatRate} onChange={(e) => setVatRate(e.target.value)} inputMode="decimal" className={`${field} text-right`} />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className={label}>공임등급</span>
            <select value={laborGrade} onChange={(e) => changeGrade(e.target.value)} className={field}>
              <option value="">—</option>
              {[1, 2, 3, 4].map((g) => (
                <option key={g} value={g}>
                  {g}등급
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-0.5">
            <span className={label}>앞시세(g, VAT 별도)</span>
            <input value={front} onChange={(e) => setFront(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" className={`${field} text-right`} />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className={label}>뒷시세(g)</span>
            <input value={back} onChange={(e) => setBack(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" className={`${field} text-right`} />
          </label>
          {dealType === "PRICE" ? (
            <label className="flex flex-col gap-0.5">
              <span className={label}>금값에 쓸 시세</span>
              <select value={priceSide} onChange={(e) => setPriceSide(e.target.value as "FRONT" | "BACK")} className={field}>
                <option value="FRONT">앞시세</option>
                <option value="BACK">뒷시세</option>
              </select>
            </label>
          ) : null}
          <label className="flex flex-col gap-0.5 md:col-span-2">
            <span className={label}>메모</span>
            <input value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={500} className={field} />
          </label>
        </div>
        <p className="m-0 text-[11px] text-caption">
          {latest ? `시세 기본값은 시세관리 ${latest.notedOn} 줄. ` : "시세관리에 적은 시세가 없어 앞·뒷시세가 비어 있습니다. "}
          순금 = (총중량 − 알) × 순도 × 해리, 24K·은은 해리 1.00. 중량 거래의 순금은 금으로 갚을 미수가 됩니다.
        </p>
      </div>

      <div className="p-3 overflow-x-auto">
        <table className="border-collapse min-w-[1500px] w-full">
          <thead>
            <tr>
              <th className={th} rowSpan={2}>No</th>
              <th className={th} rowSpan={2}>시리얼</th>
              <th className={th} rowSpan={2}>모델·품명</th>
              <th className={th} rowSpan={2}>재질</th>
              <th className={th} rowSpan={2}>순도</th>
              <th className={th} rowSpan={2}>수량</th>
              <th className={th} colSpan={3}>중량(g)</th>
              <th className={th} rowSpan={2}>해리</th>
              <th className={th} rowSpan={2}>단가</th>
              <th className={th} colSpan={4}>공임(원, 개당)</th>
              <th className={th} rowSpan={2}>순금(g)</th>
              <th className={th} rowSpan={2}>금값</th>
              <th className={th} rowSpan={2}>공급가</th>
              <th className={th} rowSpan={2}>부가세</th>
              <th className={th} rowSpan={2}>합계</th>
            </tr>
            <tr>
              <th className={th}>총</th>
              <th className={th}>알</th>
              <th className={th}>금</th>
              <th className={th}>기본</th>
              <th className={th}>추가</th>
              <th className={th}>중심</th>
              <th className={th}>보조</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const c = calcs[i];
              const item = l.item;
              return (
                <tr key={i} className={item ? "bg-primary/5" : ""}>
                  <td className={`${tdNum} text-caption`}>{i + 1}</td>
                  <td className={td}>
                    <input
                      value={l.serial}
                      onChange={(e) => setLine(i, { serial: e.target.value, item: null, lookup: "idle" })}
                      onBlur={() => lookupSerial(i)}
                      onKeyDown={(e) => e.key === "Enter" && lookupSerial(i)}
                      placeholder="시리얼"
                      aria-label={`${i + 1}번 시리얼`}
                      className={`${cell} font-mono w-32 ${l.lookup === "miss" ? "border-red-400" : ""}`}
                    />
                  </td>
                  <td className={td}>
                    {item ? (
                      <span className="px-1 text-[12px] font-semibold whitespace-nowrap">{item.productName}</span>
                    ) : (
                      <input value={l.freeName} onChange={(e) => setLine(i, { freeName: e.target.value })} placeholder="품명(비개체)" aria-label={`${i + 1}번 품명`} className={`${cell} w-40`} />
                    )}
                  </td>
                  <td className={td}>
                    <select disabled={!!item} value={item ? item.metalType : l.freeMetal} onChange={(e) => setLine(i, { freeMetal: e.target.value as "GOLD" | "SILVER" })} aria-label={`${i + 1}번 재질`} className={`${cell} min-w-[52px]`}>
                      <option value="GOLD">금</option>
                      <option value="SILVER">은</option>
                    </select>
                  </td>
                  <td className={td}>
                    <select disabled={!!item} value={item ? item.purityCode : l.purityCode} onChange={(e) => setLine(i, { purityCode: e.target.value })} aria-label={`${i + 1}번 순도`} className={`${cell} min-w-[64px]`}>
                      {GP_PURITY_CODES.filter((p) => p !== "UNKNOWN").map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={td}>
                    <input disabled={!!item} value={item ? "1" : l.qty} onChange={(e) => setLine(i, { qty: e.target.value.replace(/[^\d]/g, "") })} inputMode="numeric" aria-label={`${i + 1}번 수량`} className={`${num} w-12`} />
                  </td>
                  <td className={td}>
                    <input value={l.totalGram} onChange={(e) => setLine(i, { totalGram: e.target.value })} inputMode="decimal" aria-label={`${i + 1}번 총중량`} className={`${num} w-16`} />
                  </td>
                  <td className={td}>
                    <input value={l.stoneGram} onChange={(e) => setLine(i, { stoneGram: e.target.value })} inputMode="decimal" aria-label={`${i + 1}번 알중량`} className={`${num} w-14`} />
                  </td>
                  <td className={tdNum}>{c?.goldGram != null ? gram(c.goldGram) : ""}</td>
                  <td className={td}>
                    <input value={l.haeri} onChange={(e) => setLine(i, { haeri: e.target.value })} placeholder={c?.haeriApplied != null ? c.haeriApplied.toFixed(2) : ""} inputMode="decimal" aria-label={`${i + 1}번 해리`} className={`${num} w-14`} />
                  </td>
                  <td className={`${td} text-center`}>
                    <input type="checkbox" checked={l.unit} onChange={(e) => setLine(i, { unit: e.target.checked })} aria-label={`${i + 1}번 단가상품`} className="accent-primary" />
                  </td>
                  {(["laborBase", "laborExtra", "laborCenter", "laborSub"] as const).map((k) => (
                    <td key={k} className={td}>
                      <input value={l[k]} onChange={(e) => setLine(i, { [k]: e.target.value.replace(/[^\d]/g, ""), ...(k === "laborBase" || k === "laborExtra" ? { laborAuto: false } : {}) })} inputMode="numeric" aria-label={`${i + 1}번 공임 ${k}`} className={`${num} w-20`} />
                    </td>
                  ))}
                  <td className={tdNum}>
                    {c ? (
                      <span className={c.duePureGram > 0 ? "font-semibold" : "text-caption"} title={c.duePureGram > 0 ? "미수 순금" : "미수 순금 0(시세 거래·단가상품·은)"}>
                        {gram(c.pureGram)}
                      </span>
                    ) : null}
                  </td>
                  <td className={tdNum}>{c ? (c.goldKrw == null ? "시세 필요" : c.goldKrw.toLocaleString("ko-KR")) : ""}</td>
                  <td className={tdNum}>{c?.supplyKrw != null ? c.supplyKrw.toLocaleString("ko-KR") : ""}</td>
                  <td className={tdNum}>{c?.vatKrw != null ? c.vatKrw.toLocaleString("ko-KR") : ""}</td>
                  <td className={`${tdNum} font-semibold`}>{c?.supplyKrw != null && c.vatKrw != null ? (c.supplyKrw + c.vatKrw).toLocaleString("ko-KR") : ""}</td>
                </tr>
              );
            })}
            <tr className="bg-warn/10 font-semibold">
              <td className={`${tdNum}`} colSpan={15}>
                합계 {lineCount}줄
              </td>
              <td className={tdNum}>{gram(sum.pure)}</td>
              <td className={tdNum}>{sum.goldKrw.toLocaleString("ko-KR")}</td>
              <td className={tdNum}>{sum.supply.toLocaleString("ko-KR")}</td>
              <td className={tdNum}>{sum.vat.toLocaleString("ko-KR")}</td>
              <td className={tdNum}>{sum.total.toLocaleString("ko-KR")}</td>
            </tr>
          </tbody>
        </table>

        <div className="mt-4 grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-4">
          <section>
            <h2 className="m-0 mb-1 text-[14px] font-bold">같이 받은 결제·DC</h2>
            <p className="m-0 mb-2 text-[11px] text-caption">거래처 결제 줄로 들어갑니다. 금&현금 시재에는 자동으로 들어가지 않으니 시재는 따로 적으세요.</p>
            <table className="border-collapse">
              <thead>
                <tr>
                  {["구분", "금(순금 g)", "돈(원)", "메모"].map((h) => (
                    <th key={h} className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pays.map((p, i) => (
                  <tr key={i}>
                    <td className={td}>
                      <select value={p.kind} onChange={(e) => setPays((ps) => ps.map((x, k) => (k === i ? { ...x, kind: e.target.value as "PAYMENT" | "DC" } : x)))} aria-label={`결제 ${i + 1} 구분`} className={cell}>
                        <option value="PAYMENT">결제</option>
                        <option value="DC">DC</option>
                      </select>
                    </td>
                    <td className={td}>
                      <input value={p.pureGram} onChange={(e) => setPays((ps) => ps.map((x, k) => (k === i ? { ...x, pureGram: e.target.value } : x)))} inputMode="decimal" aria-label={`결제 ${i + 1} 금`} className={`${num} w-24`} />
                    </td>
                    <td className={td}>
                      <input value={p.krw} onChange={(e) => setPays((ps) => ps.map((x, k) => (k === i ? { ...x, krw: e.target.value.replace(/[^\d]/g, "") } : x)))} inputMode="numeric" aria-label={`결제 ${i + 1} 돈`} className={`${num} w-32`} />
                    </td>
                    <td className={td}>
                      <input value={p.memo} onChange={(e) => setPays((ps) => ps.map((x, k) => (k === i ? { ...x, memo: e.target.value } : x)))} aria-label={`결제 ${i + 1} 메모`} className={`${cell} w-48`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <aside className="rounded-lg border border-line p-3 text-[13px] flex flex-col gap-1.5">
            <div className="flex justify-between">
              <span className="text-caption">이전 미수</span>
              <span className="tabular-nums">{supplierId ? `${gram(due?.duePureGram ?? 0)}g · ${krw(due?.dueKrw ?? 0)}` : "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-caption">이 판매(미수 순금·금액)</span>
              <span className="tabular-nums">
                {gram(sum.duePure)}g · {krw(sum.total)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-caption">받은 결제·DC</span>
              <span className="tabular-nums">
                −{gram(paid.pure)}g · −{krw(paid.krw)}
              </span>
            </div>
            <div className="flex justify-between font-bold border-t border-line pt-1.5">
              <span>이 판매 뒤 미수</span>
              <span className="tabular-nums">
                {gram(afterPure)}g({donOf(afterPure)}돈) · {krw(afterKrw)}
              </span>
            </div>
            {error ? (
              <p role="alert" className="m-0 text-red-600 text-[12px] font-semibold">
                {error}
              </p>
            ) : null}
            {sum.unknown ? <p className="m-0 text-amber-700 text-[12px]">시세 거래는 금값에 쓸 시세가 필요합니다.</p> : null}
            {lineProblem ? <p className="m-0 text-amber-700 text-[12px]">{lineProblem}</p> : null}
            <button type="button" disabled={!ready} onClick={() => void submit()} className="mt-1 h-9 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
              {busy ? "저장 중…" : "도매 판매 저장"}
            </button>
          </aside>
        </div>
      </div>
    </div>
  );
}
