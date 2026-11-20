"use client";

import { useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { krw, kstDateTime, kstToday, type GpSpotNotice } from "@/lib/gp";

type ListResponse = {
  notices: GpSpotNotice[];
  reference: { goldKrwPerGram: number | null; silverKrwPerGram: number | null; asOf: string | null };
  latest: GpSpotNotice | null;
};

const DON = 3.75;
const field = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";
const monthAgo = (): string => new Date(Date.now() + 9 * 3600_000 - 30 * 86_400_000).toISOString().slice(0, 10);
const toDon = (g: number | null) => (g == null ? "" : krw(Math.round(g * DON)));
const digits = (v: string) => v.replace(/[^\d]/g, "");

/**
 * 시세관리(골드펜, 11-20 3단계) — 매장이 적은 금 g당 앞시세(VAT 별도)·뒷시세. 돈당은 ×3.75.
 * 국내 공시가는 참고값으로 위에 보인다. 오늘까지 가장 늦게 적은 줄이 도매 판매 등록의 앞·뒷시세 기본값이 된다(4단계).
 * @returns 시세관리 화면
 */
export default function GpSpotPage() {
  const { token } = useBizSession();
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(kstToday);
  const [range, setRange] = useState({ from: monthAgo(), to: kstToday() });
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ notedOn: kstToday(), front: "", back: "", memo: "" });
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void bizApiFetch<ListResponse>(`/biz/gp/spot-notices?from=${range.from}&to=${range.to}`, { token })
      .then((r) => {
        if (!alive) return;
        setData(r);
        setError(null);
      })
      .catch((e) => {
        if (alive) setError(e instanceof BizApiError ? e.message : "시세를 불러오지 못했습니다.");
      });
    return () => {
      alive = false;
    };
  }, [token, range, tick]);

  const save = async () => {
    const front = Number(form.front);
    const back = form.back ? Number(form.back) : null;
    if (!front) {
      setSaveError("앞시세(g당)를 넣으세요.");
      return;
    }
    setBusy(true);
    setFlash(null);
    setSaveError(null);
    try {
      await bizApiFetch("/biz/gp/spot-notices", {
        method: "POST",
        token,
        body: { notedOn: form.notedOn, frontKrwPerGram: front, ...(back ? { backKrwPerGram: back } : {}), ...(form.memo.trim() ? { memo: form.memo.trim() } : {}) },
      });
      setFlash(`${form.notedOn} 시세를 적었습니다.`);
      setForm({ ...form, front: "", back: "", memo: "" });
      setTick((t) => t + 1);
    } catch (e) {
      setSaveError(e instanceof BizApiError ? e.message : "적지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (n: GpSpotNotice) => {
    setBusy(true);
    setFlash(null);
    setSaveError(null);
    try {
      await bizApiFetch(`/biz/gp/spot-notices/${n.id}`, { method: "DELETE", token });
      setFlash(`${n.notedOn} 줄을 지웠습니다.`);
      setTick((t) => t + 1);
    } catch (e) {
      setSaveError(e instanceof BizApiError ? e.message : "지우지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const columns: Array<GpColumn<GpSpotNotice>> = [
    { key: "on", head: "작성일", align: "c", cell: (n) => <b>{n.notedOn}</b>, text: (n) => n.notedOn },
    { key: "at", head: "적은 시각", align: "c", cell: (n) => <span className="text-caption">{kstDateTime(n.createdAt)}</span>, text: (n) => kstDateTime(n.createdAt) },
    { key: "who", head: "작성자", align: "c", cell: (n) => n.writerName },
    { key: "fg", head: "G당", group: "앞시세(VAT 별도)", align: "r", cell: (n) => krw(n.frontKrwPerGram), text: (n) => n.frontKrwPerGram },
    { key: "fd", head: "돈당", group: "앞시세(VAT 별도)", align: "r", cell: (n) => toDon(n.frontKrwPerGram), text: (n) => Math.round(n.frontKrwPerGram * DON) },
    { key: "bg", head: "G당", group: "뒷시세", align: "r", cell: (n) => (n.backKrwPerGram == null ? "" : krw(n.backKrwPerGram)), text: (n) => n.backKrwPerGram },
    { key: "bd", head: "돈당", group: "뒷시세", align: "r", cell: (n) => toDon(n.backKrwPerGram), text: (n) => (n.backKrwPerGram == null ? "" : Math.round(n.backKrwPerGram * DON)) },
    { key: "memo", head: "메모", cell: (n) => n.memo ?? "" },
    {
      key: "del",
      head: "",
      align: "c",
      cell: (n) => (
        <button
          type="button"
          disabled={busy}
          onClick={() => void remove(n)}
          aria-label={`${n.notedOn} 시세 줄 지우기`}
          className="h-7 px-2 rounded-md border border-line text-[12px] text-red-700 hover:bg-red-50 disabled:opacity-40"
        >
          지우기
        </button>
      ),
      text: () => "",
    },
  ];

  const ref = data?.reference;
  const latest = data?.latest;

  return (
    <GpListPage
      title="시세관리"
      filters={
        <>
          <span className="text-[12px] text-caption">
            국내 공시가(참고) 금 24K{" "}
            <b className="text-ink tabular-nums">{ref?.goldKrwPerGram ? `${krw(ref.goldKrwPerGram)}/g · ${toDon(ref.goldKrwPerGram)}/돈` : "—"}</b>
            {ref?.asOf ? ` · ${ref.asOf} 기준` : ""}
          </span>
          <span className="text-[12px] text-caption">
            판매 기본값{" "}
            <b className="text-ink tabular-nums">
              {latest ? `${latest.notedOn} 앞 ${krw(latest.frontKrwPerGram)}${latest.backKrwPerGram ? ` · 뒤 ${krw(latest.backKrwPerGram)}` : ""}` : "아직 없음"}
            </b>
          </span>
          <span className="ml-auto flex items-center gap-1.5">
            <span className="text-[12px] font-bold text-caption">작성일</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="작성일 시작" className={field} />
            <span className="text-caption">~</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="작성일 끝" className={field} />
            <button type="button" onClick={() => setRange({ from, to })} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
              검색
            </button>
          </span>
        </>
      }
      search={
        <>
          <b className="text-[13px]">시세 적기</b>
          <input type="date" value={form.notedOn} onChange={(e) => setForm({ ...form, notedOn: e.target.value })} aria-label="작성일" className={field} />
          <input
            value={form.front}
            onChange={(e) => setForm({ ...form, front: digits(e.target.value) })}
            inputMode="numeric"
            placeholder="앞시세 g당(VAT 별도)"
            aria-label="앞시세 g당"
            className={`${field} w-44 text-right tabular-nums`}
          />
          <span className="text-[12px] text-caption tabular-nums w-28">{form.front ? `돈당 ${toDon(Number(form.front))}` : ""}</span>
          <input
            value={form.back}
            onChange={(e) => setForm({ ...form, back: digits(e.target.value) })}
            inputMode="numeric"
            placeholder="뒷시세 g당(선택)"
            aria-label="뒷시세 g당"
            className={`${field} w-40 text-right tabular-nums`}
          />
          <span className="text-[12px] text-caption tabular-nums w-28">{form.back ? `돈당 ${toDon(Number(form.back))}` : ""}</span>
          <input value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })} placeholder="메모(선택)" aria-label="메모" maxLength={200} className={`${field} w-48`} />
          <button type="button" disabled={busy} onClick={() => void save()} className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
            적기
          </button>
          {saveError ? (
            <span role="alert" className="text-[12px] text-red-600 font-semibold">
              {saveError}
            </span>
          ) : null}
        </>
      }
      total={data ? data.notices.length : null}
      columns={columns}
      rows={data?.notices ?? []}
      rowKey={(n) => n.id}
      loading={data === null && !error}
      error={error}
      empty="이 기간에 적은 시세가 없습니다. 위 「시세 적기」로 오늘 시세를 넣으세요."
      flash={flash}
      xlsName="시세관리"
    />
  );
}
