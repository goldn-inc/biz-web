"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { bizApiFetch, BizApiError } from "@/lib/api";

type CodeRow = { id: string; code: string; label: string | null; sort: number; isActive: boolean; extra: Record<string, unknown> };
type CodeKind = { kind: string; label: string; group: string; hint: string; rows: CodeRow[] };

const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";
const field = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";

/**
 * 기초관리 코드표(11-20) — 골드펜 코드표 13종(해리·상품분류·색상·세트·급자·매대·스톤 종류·스톤 모양·지출계정·수입계정·통장·부서·문자구분).
 * 재질은 개시 잔액·재질 기준 화면이 정본이라 여기서 링크만 건다. 지우지 않고 숨긴다(지난 전표가 코드 글자를 가리킨다).
 * @returns 코드표 화면
 */
export default function GpCodesPage() {
  const { token } = useBizSession();
  const [kinds, setKinds] = useState<CodeKind[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState("COLOR");
  const [showHidden, setShowHidden] = useState(false);
  const [reload, setReload] = useState(0);
  const [form, setForm] = useState({ code: "", label: "", days: "" });
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  /** 저장·입력 오류 — 표를 가리지 않고 위에 한 줄로(불러오기 오류만 표를 대신한다). */
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void bizApiFetch<{ kinds: CodeKind[] }>(`/biz/gp/codes${showHidden ? "?all=true" : ""}`, { token })
      .then((r) => {
        if (!alive) return;
        setKinds(r.kinds);
        setError(null);
      })
      .catch((e) => {
        if (alive) setError(e instanceof BizApiError ? e.message : "코드표를 불러오지 못했습니다.");
      });
    return () => {
      alive = false;
    };
  }, [token, showHidden, reload]);

  const cur = kinds?.find((k) => k.kind === kind) ?? null;

  const save = async (body: Record<string, unknown>, msg: string) => {
    setBusy(true);
    setFlash(null);
    setSaveError(null);
    try {
      await bizApiFetch(`/biz/gp/codes/${kind}`, { method: "PUT", body, token });
      setFlash(msg);
      setReload((n) => n + 1);
    } catch (e) {
      setSaveError(e instanceof BizApiError ? e.message : "저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const add = () => {
    const code = form.code.trim();
    if (!code) {
      setSaveError("코드를 넣으세요.");
      return;
    }
    void save(
      {
        code,
        ...(form.label.trim() ? { label: form.label.trim() } : {}),
        ...(kind === "GRADE" && form.days.trim() ? { extra: { daysBefore: Number(form.days) } } : {}),
      },
      `${code} 을(를) 저장했습니다.`,
    ).then(() => setForm({ code: "", label: "", days: "" }));
  };

  const columns: Array<GpColumn<CodeRow>> = [
    { key: "code", head: "코드", cell: (r) => <b>{r.code}</b> },
    { key: "label", head: "이름", cell: (r) => r.label ?? "" },
    ...(kind === "GRADE"
      ? [{ key: "days", head: "출고 며칠 전", align: "r" as const, cell: (r: CodeRow) => String(r.extra.daysBefore ?? "") }]
      : []),
    { key: "sort", head: "순서", align: "r", cell: (r) => r.sort },
    {
      key: "active",
      head: "상태",
      align: "c",
      cell: (r) => (
        <button
          type="button"
          disabled={busy}
          onClick={() => void save({ code: r.code, isActive: !r.isActive }, `${r.code} 을(를) ${r.isActive ? "숨겼" : "다시 보이게 했"}습니다.`)}
          className={`h-7 px-2 rounded-md border text-[12px] ${r.isActive ? "border-ok/40 text-ok" : "border-line text-caption"}`}
          aria-label={`${r.code} ${r.isActive ? "숨기기" : "보이기"}`}
        >
          {r.isActive ? "사용" : "숨김"}
        </button>
      ),
    },
  ];

  return (
    <GpListPage
      title="코드표"
      filters={
        <>
          <select value={kind} onChange={(e) => setKind(e.target.value)} className={dd} aria-label="코드 종류">
            {(kinds ?? []).map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.group} · {k.label}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1.5 text-[13px] select-none">
            <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} className="accent-primary" />
            숨긴 코드도
          </label>
          <Link href="/gp/settings" className="ml-auto text-[12px] text-primary hover:underline">
            재질은 재질 기준 화면에서 →
          </Link>
        </>
      }
      search={
        <>
          <input
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
            placeholder={cur?.hint ? `코드 (예: ${cur.hint})` : "코드"}
            aria-label="새 코드"
            className={`${field} w-48`}
          />
          <input
            value={form.label}
            onChange={(e) => setForm({ ...form, label: e.target.value })}
            placeholder="이름(선택)"
            aria-label="새 코드 이름"
            className={`${field} w-48`}
          />
          {kind === "GRADE" ? (
            <input
              value={form.days}
              onChange={(e) => setForm({ ...form, days: e.target.value })}
              placeholder="출고 며칠 전"
              inputMode="numeric"
              aria-label="출고 며칠 전"
              className={`${field} w-28 text-right`}
            />
          ) : null}
          <button type="button" disabled={busy} onClick={add} className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
            추가
          </button>
        </>
      }
      total={cur?.rows.length ?? null}
      xlsName={cur ? `코드표_${cur.label}` : undefined}
      columns={columns}
      rows={cur?.rows ?? []}
      rowKey={(r) => r.id}
      rowClass={(r) => (r.isActive ? "" : "text-caption")}
      loading={kinds === null && !error}
      error={error}
      empty={cur ? `${cur.label} 코드가 없습니다. 위에서 추가하세요.` : undefined}
      flash={saveError ? <span className="text-danger">{saveError}</span> : flash}
    />
  );
}
