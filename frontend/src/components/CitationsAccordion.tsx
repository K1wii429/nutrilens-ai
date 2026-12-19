import { useState } from "react";
import { BookOpen, ChevronDown } from "lucide-react";
import type { CitationItem } from "../types/api";

const CATEGORY_TEXT: Record<string, string> = {
  gb_additive: "GB 2760 添加剂库",
  food_nutrition: "中国食物成分表",
  dietary_guideline: "膳食指南条款",
};

export function CitationsAccordion({
  citations,
  defaultOpen = false,
}: {
  citations: CitationItem[];
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  if (!citations.length) return null;

  return (
    <div className="border-t border-hairline pt-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="tactile-btn flex w-full items-center justify-between rounded-[6px] px-1 py-1 text-left text-[14px] font-semibold text-carbon hover:text-signal"
      >
        <span className="inline-flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-signal" />
          国标与食物库 RAG 检索依据（{citations.length} 条）
        </span>
        <ChevronDown
          className="h-4 w-4 text-slateink"
          style={{
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        />
      </button>

      <div className="collapsible-grid" data-open={open}>
        <div className="collapsible-inner">
          <ul className="mt-3 space-y-2">
            {citations.map((c) => (
              <li
                key={c.doc_id}
                className="rounded-[6px] border border-hairline bg-chassis/70 px-3.5 py-2.5 text-[13px]"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold text-carbon">{c.title}</span>
                  <span className="font-mono text-[11px] text-slateink">
                    {CATEGORY_TEXT[c.category] || c.category} · {c.source}
                  </span>
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-slateink">{c.snippet}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
