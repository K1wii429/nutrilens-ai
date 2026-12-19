import { ChangeEvent, DragEvent, useEffect, useRef, useState } from "react";
import { Plus, Upload, X } from "lucide-react";

export interface StagedPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

const MAX_IMAGES = 6;

/**
 * 光学对焦取景台（借鉴 DawnUI AF Scanner 交互隐喻）：
 * - 支持最多 6 张照片多选/拖拽与底片接触表切换；
 * - 分析中自动激活光学对焦框搜寻、信号朱橙扫描线与三阶段管线进度条。
 */
export function OpticalViewfinder({
  mode,
  photos,
  historyThumbUrl,
  analyzing,
  onAddFiles,
  onRemovePhoto,
  onClearAll,
}: {
  mode: "meal" | "label";
  photos: StagedPhoto[];
  historyThumbUrl: string;
  analyzing: boolean;
  onAddFiles: (files: FileList | null) => void;
  onRemovePhoto: (id: string) => void;
  onClearAll: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [stageStep, setStageStep] = useState(0);

  useEffect(() => {
    if (activeIndex >= photos.length && photos.length > 0) {
      setActiveIndex(photos.length - 1);
    }
  }, [photos.length, activeIndex]);

  useEffect(() => {
    if (!analyzing) {
      setStageStep(0);
      return;
    }
    setStageStep(1);
    const t1 = window.setTimeout(() => setStageStep(2), 2600);
    const t2 = window.setTimeout(() => setStageStep(3), 5800);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [analyzing]);

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    onAddFiles(e.target.files);
    e.target.value = "";
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    onAddFiles(e.dataTransfer.files);
  }

  const activePhoto = photos[activeIndex] || null;
  const stageImg = activePhoto?.previewUrl || historyThumbUrl || "";

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleChange}
        className="hidden"
      />

      {/* 主光学取景视窗 */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={`relative overflow-hidden rounded-[14px] border transition-colors duration-150 ${
          dragOver
            ? "border-signal bg-signal-soft/55"
            : "border-white/85 bg-white/55 optical-grid-bg"
        }`}
      >
        {/* 顶部光学刻度条 */}
        <div className="flex items-center justify-between border-b border-hairline/70 bg-white/75 px-4 py-2 font-mono text-[12px] text-slateink backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                analyzing ? "bg-signal" : stageImg ? "bg-lamp-safe" : "bg-[#9aa1ae]"
              }`}
            />
            <span>
              {analyzing
                ? "AF LOCK · 光学解析中"
                : mode === "meal"
                  ? "OPTICAL MEAL DECK"
                  : "GB28050 LABEL DECK"}
            </span>
          </div>
          <span className="tabular-nums">
            {photos.length > 0
              ? `FRAME ${String(activeIndex + 1).padStart(2, "0")} / ${String(photos.length).padStart(2, "0")}`
              : "MAX 06 FRAMES"}
          </span>
        </div>

        {/* 取景画幅区 */}
        <div className="relative flex min-h-[250px] sm:min-h-[290px] items-center justify-center p-4">
          {/* 四个徕卡风格取景角标 */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-3 h-4 w-4 border-l-2 border-t-2 border-carbon/45"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-3 h-4 w-4 border-r-2 border-t-2 border-carbon/45"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 border-b-2 border-l-2 border-carbon/45"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-3 right-3 h-4 w-4 border-b-2 border-r-2 border-carbon/45"
          />

          {stageImg ? (
            <div className="relative flex max-h-[290px] w-full items-center justify-center">
              <img
                src={stageImg}
                alt="取景待分析图片"
                className="max-h-[270px] max-w-full rounded-[4px] object-contain shadow-sm"
              />

              {/* AF Scanner 对焦扫描动效层（仅分析中激活） */}
              {analyzing && (
                <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[4px] bg-carbon/15">
                  {/* 水平光学扫光线 */}
                  <div
                    className="af-scan-line absolute inset-x-0 top-0 h-[2px] bg-signal"
                    style={{ boxShadow: "0 0 8px rgba(229, 72, 31, 0.55)" }}
                  />
                  {/* 中央搜寻对焦方框 */}
                  <div className="af-reticle-hunt absolute left-1/2 top-1/2 h-24 w-24">
                    <span className="absolute left-0 top-0 h-3.5 w-3.5 border-l-2 border-t-2 border-signal" />
                    <span className="absolute right-0 top-0 h-3.5 w-3.5 border-r-2 border-t-2 border-signal" />
                    <span className="absolute bottom-0 left-0 h-3.5 w-3.5 border-b-2 border-l-2 border-signal" />
                    <span className="absolute bottom-0 right-0 h-3.5 w-3.5 border-b-2 border-r-2 border-signal" />
                    <span className="absolute left-1/2 top-1/2 h-2.5 w-[1.5px] -translate-x-1/2 -translate-y-1/2 bg-signal" />
                    <span className="absolute left-1/2 top-1/2 h-[1.5px] w-2.5 -translate-x-1/2 -translate-y-1/2 bg-signal" />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="tactile-btn group flex flex-col items-center justify-center px-6 py-8 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-[12px] border border-white/90 bg-white/90 text-botanical shadow-sm group-hover:border-signal group-hover:text-signal">
                <Upload className="h-5 w-5" />
              </div>
              <p className="mt-3.5 text-[15px] font-semibold text-carbon">
                {mode === "meal"
                  ? "点击选取或拖拽多张餐食照片进入取景台"
                  : "点击选取或拖拽包装正面、配料表与营养表照片"}
              </p>
              <p className="mt-1 text-[13px] text-slateink">
                {mode === "meal"
                  ? "最多 6 张 · 多人聚餐可拍整桌全景加单菜特写，自动去重并判断人数"
                  : "最多 6 张 · 跨图自动融合净含量、配料表与 GB 28050 营养成分表"}
              </p>
            </button>
          )}
        </div>

        {/* 分析中的三阶段管线进度条 */}
        {analyzing && (
          <div className="border-t border-hairline bg-deck px-3.5 py-2.5">
            <div className="grid grid-cols-3 gap-2 font-mono text-[12px]">
              {[
                { id: 1, label: "01 视觉抽取" },
                { id: 2, label: "02 RAG 溯源" },
                { id: 3, label: "03 确定性校验" },
              ].map((st) => {
                const active = stageStep >= st.id;
                return (
                  <div key={st.id} className="space-y-1">
                    <div className={active ? "font-semibold text-carbon" : "text-slateink"}>
                      {st.label}
                    </div>
                    <div className="h-1 w-full rounded-[1px] bg-well overflow-hidden">
                      <div
                        className="scale-bar h-full w-full bg-signal"
                        style={{ transform: `scaleX(${active ? 1 : 0})` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 底片接触表缩略图轨（支持切换、增图、单张删除与清空） */}
      {photos.length > 0 && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {photos.map((p, idx) => {
              const isSelected = idx === activeIndex;
              return (
                <div
                  key={p.id}
                  className={`relative h-14 w-14 overflow-hidden rounded-[6px] border-2 bg-deck ${
                    isSelected ? "border-signal" : "border-hairline"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className="h-full w-full block"
                    aria-label={`查看第 ${idx + 1} 张照片`}
                  >
                    <img
                      src={p.previewUrl}
                      alt={`底片 ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  </button>
                  <button
                    type="button"
                    aria-label={`移除第 ${idx + 1} 张照片`}
                    onClick={() => onRemovePhoto(p.id)}
                    className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-[4px] bg-carbon/75 text-white hover:bg-signal"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}

            {photos.length < MAX_IMAGES && (
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="tactile-btn flex h-14 w-14 flex-col items-center justify-center rounded-[6px] border border-dashed border-hairline bg-deck text-slateink hover:border-signal hover:text-signal"
              >
                <Plus className="h-4 w-4" />
                <span className="text-[11px] font-medium">加图</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClearAll}
            className="tactile-btn shrink-0 rounded-[5px] px-2.5 py-1.5 text-[13px] font-medium text-slateink hover:bg-well hover:text-lamp-danger"
          >
            清空底片
          </button>
        </div>
      )}
    </div>
  );
}
