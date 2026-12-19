import React, { useState } from 'react';
import { ArrowRight, Maximize2, X } from 'lucide-react';
import { SMC_MODELS } from '../data/smcModels';
import { ModelId, SmcModelDefinition } from '../types/smc';

interface ModelLibraryViewProps {
  onPracticeModel: (modelId: ModelId) => void;
  statsByModel: Record<ModelId, { count: number; accuracy: number; avgScore: number }>;
}

export const ModelLibraryView: React.FC<ModelLibraryViewProps> = ({
  onPracticeModel,
  statsByModel,
}) => {
  const [filter, setFilter] = useState<'all' | 'long' | 'short'>('all');
  const [previewModel, setPreviewModel] = useState<SmcModelDefinition | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  const visibleModels = SMC_MODELS.filter((m) =>
    filter === 'all' ? true : m.direction === filter
  );

  return (
    <div className="space-y-6">
      {/* Header + Filter Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E7EB] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[#111827]">
            SMC 六大核心交易模型图鉴
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            对照标准示意图熟悉流动性扫损、结构突破、订单块与突破块逻辑，点击任意模型即可开启专项强化训练。
          </p>
        </div>

        <div className="flex items-center rounded-md bg-[#ECEEF2] p-0.5 text-xs">
          {(
            [
              { value: 'all', label: '全部模型 (6)' },
              { value: 'long', label: '做多模型 (4)' },
              { value: 'short', label: '做空模型 (2)' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.value}
              onClick={() => setFilter(tab.value)}
              className={`rounded px-3 py-1.5 font-medium transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.value
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Model Cards Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {visibleModels.map((model) => {
          const stat = statsByModel[model.id];
          const hasImgError = imgErrors[model.id];
          return (
            <article
              key={model.id}
              className="flex flex-col overflow-hidden rounded-lg border border-[#E5E7EB] bg-white"
            >
              {/* Diagram Preview */}
              <div className="relative border-b border-[#ECEEF2] bg-[#FAFBFD]">
                {!hasImgError ? (
                  <button
                    onClick={() => setPreviewModel(model)}
                    className="group relative block w-full overflow-hidden focus-visible:outline-offset-[-2px]"
                    aria-label={`放大查看 ${model.title}`}
                  >
                    <img
                      src={model.imagePath}
                      alt={model.title}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setImgErrors((prev) => ({ ...prev, [model.id]: true }))
                      }
                      className="h-60 w-full object-contain bg-white p-2 transition-transform duration-200 group-hover:scale-[1.01]"
                    />
                    <span className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded bg-[#111827]/75 px-2 py-1 text-[11px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                      <Maximize2 className="h-3 w-3" />
                      查看大图
                    </span>
                  </button>
                ) : (
                  <div className="flex h-60 items-center justify-center bg-[#F3F4F6] text-xs text-[#6B7280]">
                    {model.code} · {model.shortName}
                  </div>
                )}
              </div>

              {/* Content */}
              <div className="flex flex-1 flex-col p-5 space-y-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#6B7280]">
                    <span className="font-semibold text-[#111827]">{model.code}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        model.direction === 'long'
                          ? 'font-medium text-[#DC2626]'
                          : 'font-medium text-[#059669]'
                      }
                    >
                      {model.direction === 'long' ? '做多结构' : '做空结构'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{model.category === 'reversal' ? '反转模型' : '延续模型'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      已练 {stat.count} 次{stat.count > 0 ? ` · 准确 ${stat.accuracy}%` : ''}
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-[16px] font-semibold text-[#111827]">
                    {model.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                    {model.subtitle}
                  </p>
                </div>

                <ul className="space-y-1.5 border-t border-[#ECEEF2] pt-3 text-xs leading-relaxed text-[#374151]">
                  {model.rules.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>

                <div className="rounded-md bg-[#F9FAFB] px-3 py-2 text-xs text-[#4B5563]">
                  <span className="font-semibold text-[#111827]">常见误区：</span>
                  {model.commonMistake}
                </div>

                <div className="mt-auto pt-1 flex items-center justify-between gap-3">
                  <button
                    onClick={() => setPreviewModel(model)}
                    className="text-xs font-medium text-[#4B5563] underline decoration-[#D1D5DB] underline-offset-4 hover:text-[#111827]"
                  >
                    放大原图
                  </button>
                  <button
                    onClick={() => onPracticeModel(model.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#111827] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1F2937] whitespace-nowrap shrink-0"
                  >
                    <span>专项练习此模型</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Zoom Modal */}
      {previewModel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setPreviewModel(null)}
        >
          <div
            className="w-full max-w-5xl overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#ECEEF2] px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-[#111827]">
                  {previewModel.code} · {previewModel.title}
                </h3>
                <p className="text-xs text-[#6B7280]">{previewModel.subtitle}</p>
              </div>
              <button
                onClick={() => setPreviewModel(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#6B7280] hover:bg-[#F3F4F6]"
                aria-label="关闭大图"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-[#FAFBFD] p-4">
              <img
                src={previewModel.imagePath}
                alt={previewModel.title}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[72vh] w-auto rounded border border-[#E5E7EB] bg-white object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
