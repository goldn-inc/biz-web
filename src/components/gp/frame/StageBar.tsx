"use client";

/**
 * 단계 표시줄(접수 › 발주 › 입고 › 출고). 흐름 순서대로 이어 그리고, 누르면 그 단계로 거른다.
 * 흐름 밖 단계(취소 등)는 뒤에 떨어뜨려 둔다.
 * @param steps 흐름 순서의 단계 [값, 이름]
 * @param extra 흐름 밖 단계 [값, 이름]
 * @param value 지금 고른 단계("" = 전체)
 * @param onChange 고를 때
 * @param label 화면 읽기용 이름
 * @returns 단계 표시줄
 */
export function StageBar<T extends string>({
  steps,
  extra = [],
  value,
  onChange,
  label,
}: {
  steps: Array<[T, string]>;
  extra?: Array<[T, string]>;
  value: "" | T;
  onChange: (v: "" | T) => void;
  label: string;
}) {
  const btn = (active: boolean) =>
    `h-8 px-3 text-[12px] whitespace-nowrap transition-colors ${
      active ? "bg-primary/10 text-primary font-semibold" : "text-body hover:bg-surface"
    }`;
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap items-center gap-2">
      <div className="inline-flex items-stretch border border-line rounded-md bg-white overflow-hidden">
        <button type="button" aria-pressed={value === ""} onClick={() => onChange("")} className={`${btn(value === "")} border-r border-line`}>
          전체
        </button>
        {steps.map(([v, name], i) => (
          <span key={v} className="inline-flex items-stretch">
            {i > 0 ? (
              <svg aria-hidden="true" width="10" height="32" viewBox="0 0 10 32" className="text-line-strong self-center">
                <path d="M2 6l6 10-6 10" fill="none" stroke="currentColor" strokeWidth="1.2" />
              </svg>
            ) : null}
            <button type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={btn(value === v)}>
              {name}
            </button>
          </span>
        ))}
      </div>
      {extra.map(([v, name]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={`${btn(value === v)} border border-line rounded-md bg-white`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
