import React, { useMemo, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { SMC_MODELS, SMC_MODEL_MAP } from '../data/smcModels';
import {
  ColorConvention,
  DrillRecord,
  ERROR_TYPE_META,
  ErrorType,
  ModelId,
  VERDICT_META,
} from '../types/smc';
import { CandlestickChart } from './CandlestickChart';

interface HistoryViewProps {
  records: DrillRecord[];
  colorConvention: ColorConvention;
  onGoToTrainer: () => void;
}

const formatDateTime = (ts: number) => {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const HistoryView: React.FC<HistoryViewProps> = ({
  records,
  colorConvention,
  onGoToTrainer,
}) => {
  const [modelFilter, setModelFilter] = useState<'all' | ModelId>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'textbook' | 'real'>('all');
  const [verdictFilter, setVerdictFilter] = useState<'all' | 'correct' | 'wrong'>('all');
  const [errorFilter, setErrorFilter] = useState<'all' | ErrorType>('all');
  const [selected, setSelected] = useState<DrillRecord | null>(null);

  const filtered = useMemo(() => {
    return records.filter((r) => {
      if (modelFilter !== 'all' && r.modelId !== modelFilter) return false;
      if (sourceFilter === 'real' && !r.isRealMarket) return false;
      if (sourceFilter === 'textbook' && r.isRealMarket) return false;
      if (verdictFilter === 'correct' && r.verdict === 'wrong') return false;
      if (verdictFilter === 'wrong' && r.verdict !== 'wrong') return false;
      if (errorFilter !== 'all' && r.errorType !== errorFilter) return false;
      return true;
    });
  }, [records, modelFilter, sourceFilter, verdictFilter, errorFilter]);

  if (records.length === 0) {
    return (
      <div className="rounded-lg border border-[#E5E7EB] bg-white px-6 py-16 text-center space-y-4">
        <h1 className="text-lg font-semibold text-[#111827]">
          暂无本地历史记录
        </h1>
        <p className="mx-auto max-w-md text-sm text-[#6B7280]">
          每次训练后，系统会完整保存当时的 K 线快照、你的入场位置与标准窗口，点击任意记录即可重新复盘图表。
        </p>
        <button
          onClick={onGoToTrainer}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#111827] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1F2937]"
        >
          <span>前往实战训练</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Filters */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E7EB] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[#111827]">
            历史复盘日志
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            共保存 {records.length} 条本地记录 · 点击任意一行查看完整 K 线快照与解析
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={sourceFilter}
            onChange={(e) =>
              setSourceFilter(e.target.value as 'all' | 'textbook' | 'real')
            }
            className="rounded-md border border-[#D1D5DB] bg-white px-2.5 py-1.5 font-medium text-[#111827]"
          >
            <option value="all">全部来源</option>
            <option value="real">仅实盘行情</option>
            <option value="textbook">仅经典模型</option>
          </select>

          <select
            value={modelFilter}
            onChange={(e) => setModelFilter(e.target.value as 'all' | ModelId)}
            className="rounded-md border border-[#D1D5DB] bg-white px-2.5 py-1.5 font-medium text-[#111827]"
          >
            <option value="all">全部模型</option>
            {SMC_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} · {m.shortName}
              </option>
            ))}
          </select>

          <select
            value={verdictFilter}
            onChange={(e) =>
              setVerdictFilter(e.target.value as 'all' | 'correct' | 'wrong')
            }
            className="rounded-md border border-[#D1D5DB] bg-white px-2.5 py-1.5 font-medium text-[#111827]"
          >
            <option value="all">全部结果</option>
            <option value="correct">正确 / 避险 / 部分对</option>
            <option value="wrong">判断失误</option>
          </select>

          <select
            value={errorFilter}
            onChange={(e) => setErrorFilter(e.target.value as 'all' | ErrorType)}
            className="rounded-md border border-[#D1D5DB] bg-white px-2.5 py-1.5 font-medium text-[#111827]"
          >
            <option value="all">全部错误类型</option>
            {Object.entries(ERROR_TYPE_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-[#ECEEF2] bg-[#FAFBFD] text-[#6B7280]">
              <tr>
                <th className="px-4 py-2.5 font-medium">时间</th>
                <th className="px-4 py-2.5 font-medium">品种 / 周期</th>
                <th className="px-4 py-2.5 font-medium">真实模型</th>
                <th className="px-4 py-2.5 font-medium">你的操作</th>
                <th className="px-4 py-2.5 font-medium">结果 / 归类</th>
                <th className="px-4 py-2.5 font-medium text-right">反应</th>
                <th className="px-4 py-2.5 font-medium text-right">得分</th>
                <th className="px-4 py-2.5 font-medium text-right">盈亏比</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-xs text-[#6B7280]"
                  >
                    当前筛选条件下没有匹配的记录
                  </td>
                </tr>
              ) : (
                filtered.map((rec) => {
                  const m = SMC_MODEL_MAP[rec.modelId];
                  const v = VERDICT_META[rec.verdict];
                  return (
                    <tr
                      key={rec.id}
                      onClick={() => setSelected(rec)}
                      className="cursor-pointer transition-colors hover:bg-[#F9FAFB]"
                    >
                      <td className="px-4 py-3 font-mono tabular-nums text-[#6B7280]">
                        {formatDateTime(rec.timestamp)}
                      </td>
                      <td className="px-4 py-3 text-[#111827]">
                        <span className="font-mono font-medium">{rec.symbol}</span>
                        <span className="text-[#9CA3AF]">
                          {' '}· {rec.timeframe}
                          {rec.isRealMarket ? ' · 实盘' : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[#374151]">
                        {rec.isTrap ? `${m.code} 失效陷阱` : `${m.code} · ${m.shortName}`}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#111827]">
                        {rec.userAction === 'long'
                          ? '做多'
                          : rec.userAction === 'short'
                            ? '做空'
                            : '观望'}
                        <span className="ml-1.5 font-mono text-[11px] font-normal text-[#6B7280]">
                          #{rec.decisionIndex + 1}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`font-medium ${v.colorClass}`}>
                          {v.label}
                        </span>
                        {rec.errorType && (
                          <span className="ml-1.5 text-[#6B7280]">
                            · {ERROR_TYPE_META[rec.errorType].shortLabel}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#6B7280]">
                        {(rec.reactionMs / 1000).toFixed(1)}s
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#111827]">
                        {rec.score}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono tabular-nums font-medium ${
                          rec.rMultiple > 0
                            ? 'text-[#059669]'
                            : rec.rMultiple < 0
                              ? 'text-[#DC2626]'
                              : 'text-[#6B7280]'
                        }`}
                      >
                        {rec.rMultiple > 0 ? `+${rec.rMultiple}R` : `${rec.rMultiple}R`}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Snapshot Replay Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-4xl overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#ECEEF2] px-5 py-3.5">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#6B7280]">
                  <span className="font-mono font-medium text-[#111827]">
                    {selected.symbol}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{selected.timeframe}</span>
                  <span aria-hidden="true">·</span>
                  <span className={`font-semibold ${VERDICT_META[selected.verdict].colorClass}`}>
                    {VERDICT_META[selected.verdict].label}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    得分 {selected.score} · {(selected.reactionMs / 1000).toFixed(1)}s
                  </span>
                </div>
                <h3 className="mt-1 text-base font-semibold text-[#111827]">
                  {selected.modelTitle}
                </h3>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#6B7280] hover:bg-[#F3F4F6]"
                aria-label="关闭复盘弹窗"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[#ECEEF2]">
              <CandlestickChart
                candles={selected.snapshot.candles}
                visibleCount={selected.snapshot.candles.length}
                priceDecimals={selected.snapshot.priceDecimals}
                colorConvention={colorConvention}
                zones={selected.snapshot.zones}
                levels={selected.snapshot.levels}
                tradePlan={selected.snapshot.tradePlan}
                showFullOverlays
                showHints={false}
                windowStart={selected.windowStart}
                windowEnd={selected.windowEnd}
                decisionIndex={selected.decisionIndex}
                userAction={selected.userAction}
                isTrap={selected.isTrap}
                height={370}
                compact
                interval={selected.timeframe}
                isRealMarket={Boolean(selected.isRealMarket)}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2 text-xs text-[#4B5563]">
              <div className="space-y-1.5">
                <div className="font-semibold text-[#111827]">复盘要点</div>
                {selected.rules.map((rule, i) => (
                  <p key={i} className="leading-relaxed">
                    {rule}
                  </p>
                ))}
              </div>
              <div className="space-y-2 rounded-md border border-[#ECEEF2] bg-[#FAFBFD] p-3.5">
                <div className="font-semibold text-[#111827]">决策明细</div>
                <div className="grid grid-cols-2 gap-y-1.5 font-mono tabular-nums">
                  <span className="font-sans text-[#6B7280]">你的操作</span>
                  <span className="text-[#111827]">
                    {selected.userAction === 'long'
                      ? '做多'
                      : selected.userAction === 'short'
                        ? '做空'
                        : '观望跳过'}（第 {selected.decisionIndex + 1} 根）
                  </span>
                  <span className="font-sans text-[#6B7280]">标准窗口</span>
                  <span className="text-[#111827]">
                    第 {selected.windowStart + 1}–{selected.windowEnd + 1} 根
                  </span>
                  <span className="font-sans text-[#6B7280]">归类问题</span>
                  <span className="font-sans text-[#111827]">
                    {selected.errorType
                      ? ERROR_TYPE_META[selected.errorType].label
                      : '无'}
                  </span>
                </div>
                {selected.errorType && (
                  <p className="border-t border-[#ECEEF2] pt-2 leading-relaxed text-[#4B5563]">
                    {ERROR_TYPE_META[selected.errorType].advice}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
