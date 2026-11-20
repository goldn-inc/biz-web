/*
 * 도매 판매 전표 미리 계산 — 서버(back_end gp-wholesale-calc.util.ts)와 같은 식(11-20 4단계). 저장 값은 서버가 다시 셈한다.
 * 출처: margin/src/app/(sn)/gp/saleCalc.ts 를 복사해 매장 규칙 둘(해리 적용 여부는 재질 기준, 은은 미수 순금 0)을 더함.
 */

/** 골드펜 순도%(도매 전표 칸). 24K 는 100 — 금 원장 계수(0.999)와 다른 표. */
export const WHOLESALE_PURITY_PCT: Readonly<Record<string, number | null>> = {
  "24K": 100,
  "22K": 91.6,
  "18K": 75,
  "14K": 58.5,
  "10K": 41.67,
  "999": 99.9,
  "925": 92.5,
  "900": 90,
  UNKNOWN: null,
};

/**
 * 순금 = round_half_up(금중량 × 순도%/100 × 해리, 3). 소수 곱셈 오차를 피해 정수로 셈한다.
 * @param goldGram 금중량(총 − 알)
 * @param purityPct 순도(%)
 * @param haeri 적용해리
 * @returns 순금 g(셋째 자리)
 */
export function pureGramOf(goldGram: number, purityPct: number, haeri: number): number {
  const g = BigInt(Math.round(goldGram * 1000));
  const p = BigInt(Math.round(purityPct * 100));
  const h = BigInt(Math.round(haeri * 100));
  return Number((g * p * h + BigInt(500000)) / BigInt(1000000)) / 1000;
}

/**
 * 돈 = g ÷ 3.75(둘째 자리). 합계는 합계 g 에서 한 번만.
 * @param gram 순금 g
 * @returns 돈
 */
export const donOf = (gram: number): number => Math.round((gram / 3.75) * 100) / 100;

export interface WholesaleHead {
  dealType: "WEIGHT" | "PRICE";
  haeri: number;
  vatRate: number;
  pricePerG: number | null;
}

export interface WholesaleLineCalc {
  goldGram: number | null;
  haeriApplied: number | null;
  pureGram: number;
  duePureGram: number;
  laborKrw: number;
  goldKrw: number | null;
  supplyKrw: number | null;
  vatKrw: number | null;
}

/**
 * 도매 판매 줄 한 줄 미리 계산.
 * @param head 전표 머리(거래형태·해리·부가세·g당 시세)
 * @param l 줄 입력(수량·총중량·알·순도·재질·해리 적용 여부·줄 해리·단가상품·공임 합)
 * @returns 금·순금·미수 순금·공임·금값·공급가·부가세(시세가 없으면 금값 null)
 */
export function wholesaleLineCalc(
  head: WholesaleHead,
  l: {
    qty: number;
    totalGram: number | null;
    stoneGram: number | null;
    purityPct: number | null;
    metal: "GOLD" | "SILVER";
    applyHallmark: boolean;
    haeri: number | null;
    isUnitPriced: boolean;
    labor: number;
  },
): WholesaleLineCalc {
  const gold = l.totalGram == null ? null : Math.round((l.totalGram - (l.stoneGram ?? 0)) * 1000) / 1000;
  const haeri = l.purityPct == null ? null : l.purityPct >= 100 || !l.applyHallmark ? 1 : (l.haeri ?? head.haeri);
  const pure = l.isUnitPriced || l.purityPct == null || gold == null || gold < 0 || haeri == null ? 0 : pureGramOf(gold, l.purityPct, haeri);
  const laborKrw = l.labor * l.qty;
  let goldKrw: number | null = 0;
  if (head.dealType === "PRICE" && !l.isUnitPriced && pure > 0) goldKrw = head.pricePerG == null ? null : Math.round(pure * head.pricePerG);
  const supply = goldKrw == null ? null : laborKrw + goldKrw;
  return {
    goldGram: gold,
    haeriApplied: haeri,
    pureGram: pure,
    duePureGram: head.dealType === "WEIGHT" && !l.isUnitPriced && l.metal === "GOLD" ? pure : 0,
    laborKrw,
    goldKrw,
    supplyKrw: supply,
    vatKrw: supply == null ? null : Math.round((supply * head.vatRate) / 100),
  };
}
