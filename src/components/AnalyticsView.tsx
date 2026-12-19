import React, { useRef, useState } from 'react';
import { ArrowRight, Download, Trash2, Upload } from 'lucide-react';
import { SMC_MODELS } from '../data/smcModels';
import {
  DrillRecord,
  ERROR_TYPE_META,
  ErrorType,
  ModelId,
} from '../types/smc';
import { exportRecordsAsJson, parseImportedRecords } from '../utils/storage';

interface AnalyticsViewProps {
  records: DrillRecord[];
  onPracticeModel: (modelId: ModelId) => void;
  onImportRecords: (imported: DrillRecord[]) => void;
  onClearRecords: () => void;
  onGoToTrainer: () => void;
}

const ERROR_KEYS: ErrorType[] = [
  'wrong_direction',
  'too_early',
  'too_late',
  'missed_signal',
  'trap_entered',
  'model_mismatch',
];

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  records,
  onPracticeModel,
  onImportRecords,
  onClearRecords,
  onGoToTrainer,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const totalCount = records.length;
  const correctCount = records.filter(
    (r) => r.verdict === 'perfect' || r.verdict === 'good_wait' || r.verdict === 'partial'
  ).length;
  const exactCount = records.filter(
    (r) => r.verdict === 'perfect' || r.verdict === 'good_wait'
  ).length;
  const accuracy = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
  const exactRate = totalCount > 0 ? Math.round((exactCount / totalCount) * 100) : 0;
  const avgReactionSec =
    totalCount > 0
      ? (records.reduce((s, r) => s + r.reactionMs, 0) / totalCount / 1000).toFixed(1)
      : '0.0';
  const avgScore =
    totalCount > 0
      ? Math.round(records.reduce((s, r) => s + r.score, 0) / totalCount)
      : 0;
  const cumulativeR = records
    .reduce((s, r) => s + r.rMultiple, 0)
    .toFixed(1);

  // Error distribution
  const errorCounts: Record<ErrorType, number> = {
    wrong_direction: 0,
    too_early: 0,
    too_late: 0,
    missed_signal: 0,
    trap_entered: 0,
    model_mismatch: 0,
  };
  let totalErrors = 0;
  for (const r of records) {
    if (r.errorType) {
      errorCounts[r.errorType] += 1;
      totalErrors += 1;
    }
  }

  const sortedErrors = [...ERROR_KEYS]
    .map((key) => ({ key, count: errorCounts[key], meta: ERROR_TYPE_META[key] }))
    .sort((a, b) => b.count - a.count);

  const topError = sortedErrors[0]?.count > 0 ? sortedErrors[0] : null;

  // Per-model breakdown
  const modelRows = SMC_MODELS.map((m) => {
    const sub = records.filter((r) => r.modelId === m.id);
    const n = sub.length;
    const hit = sub.filter((r) => r.verdict !== 'wrong').length;
    const acc = n > 0 ? Math.round((hit / n) * 100) : 0;
    const avgS = n > 0 ? Math.round(sub.reduce((s, r) => s + r.score, 0) / n) : 0;
    const avgT =
      n > 0 ? (sub.reduce((s, r) => s + r.reactionMs, 0) / n / 1000).toFixed(1) : '—';
    const sumR = n > 0 ? sub.reduce((s, r) => s + r.rMultiple, 0).toFixed(1) : '0.0';
    return { model: m, count: n, accuracy: acc, avgScore: avgS, avgTime: avgT, sumR };
  });

  // Trend chart (last 20 drills, chronological)
  const trendData = [...records].slice(0, 20).reverse();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const imported = parseImportedRecords(text);
      if (!imported) {
        setImportNotice('导入失败：JSON 文件格式不正确');
      } else {
        onImportRecords(imported);
        setImportNotice(`已成功导入 ${imported.length} 条训练记录`);
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  if (totalCount === 0) {
    return (
      <div className="rounded-lg border border-[#E5E7EB] bg-white px-6 py-16 text-center space-y-4">
        <h1 className="text-lg font-semibold text-[#111827]">
          暂无统计复盘数据
        </h1>
        <p className="mx-auto max-w-md text-sm text-[#6B7280]">
          完成第一回合 K 线训练后，系统将自动统计你的方向准确率、反应速度、错误类型分布以及各 SMC 模型的熟练度，并持久保存在当前浏览器本地。
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            onClick={onGoToTrainer}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#111827] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1F2937]"
          >
            <span>开始第一回合训练</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1D5DB] bg-white px-4 py-2.5 text-sm font-medium text-[#374151] hover:bg-[#F9FAFB]"
          >
            <Upload className="h-4 w-4" />
            <span>导入历史备份</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
        {importNotice && (
          <p className="text-xs text-[#4B5563]">{importNotice}</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header + Local Data Actions */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E7EB] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[#111827]">
            训练统计与错误复盘
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            所有数据实时保存于本地浏览器，可随时导出 JSON 备份或恢复历史记录。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => exportRecordsAsJson(records)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs font-medium text-[#374151] hover:bg-[#F9FAFB] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            导出备份
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs font-medium text-[#374151] hover:bg-[#F9FAFB] whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            导入备份
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleFileChange}
            className="hidden"
          />
          {!confirmClear ? (
            <button
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空记录
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-xs">
              <span className="text-[#991B1B] font-medium">确认清空全部?</span>
              <button
                onClick={() => {
                  onClearRecords();
                  setConfirmClear(false);
                }}
                className="font-semibold text-[#DC2626] underline"
              >
                确定
              </button>
              <button
                onClick={() => setConfirmClear(false)}
                className="text-[#6B7280] hover:text-[#111827]"
              >
                取消
              </button>
            </div>
          )}
        </div>
      </div>

      {importNotice && (
        <div className="rounded-md border border-[#E5E7EB] bg-white px-4 py-2 text-xs text-[#374151]">
          {importNotice}
        </div>
      )}

      {/* 4-Column Flat KPI Strip */}
      <div className="grid grid-cols-2 divide-y divide-[#ECEEF2] rounded-lg border border-[#E5E7EB] bg-white md:grid-cols-4 md:divide-x md:divide-y-0">
        <div className="p-5">
          <div className="text-xs text-[#6B7280]">累计练习题数</div>
          <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-[#111827]">
            {totalCount}
          </div>
          <div className="mt-1 text-[11px] text-[#6B7280]">
            平均得分 <span className="font-mono tabular-nums font-medium text-[#111827]">{avgScore}</span> 分
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#6B7280]">方向准确率</div>
          <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-[#111827]">
            {accuracy}%
          </div>
          <div className="mt-1 text-[11px] text-[#6B7280]">
            精准命中率 <span className="font-mono tabular-nums font-medium text-[#059669]">{exactRate}%</span>
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#6B7280]">平均反应速度</div>
          <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-[#111827]">
            {avgReactionSec}s
          </div>
          <div className="mt-1 text-[11px] text-[#6B7280]">
            从首根 K 线至决策提交
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#6B7280]">累计模拟盈亏比</div>
          <div
            className={`mt-1.5 font-mono tabular-nums text-2xl font-semibold ${
              Number(cumulativeR) >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
            }`}
          >
            {Number(cumulativeR) > 0 ? `+${cumulativeR}R` : `${cumulativeR}R`}
          </div>
          <div className="mt-1 text-[11px] text-[#6B7280]">
            失误 / 偏误 <span className="font-mono tabular-nums font-medium text-[#111827]">{totalErrors}</span> 次
          </div>
        </div>
      </div>

      {/* Middle Row: Error Distribution + Score/Speed Trend */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Error-Type Distribution */}
        <section className="lg:col-span-6 rounded-lg border border-[#E5E7EB] bg-white p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[#111827]">
              错误类型分布
            </h2>
            <span className="font-mono tabular-nums text-xs text-[#6B7280]">
              共 {totalErrors} 次待改进
            </span>
          </div>

          <div className="space-y-3">
            {sortedErrors.map(({ key, count, meta }) => {
              const pct = totalErrors > 0 ? Math.round((count / totalErrors) * 100) : 0;
              return (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#374151]">{meta.label}</span>
                    <span className="font-mono tabular-nums text-[#6B7280]">
                      {count} 次 · {pct}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#F3F4F6]">
                    <div
                      className="h-full rounded-full transition-[width] duration-200"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: count > 0 ? meta.color : 'transparent',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {topError ? (
            <div className="border-t border-[#ECEEF2] pt-3 text-xs leading-relaxed text-[#4B5563]">
              <span className="font-semibold text-[#111827]">
                当前高频薄弱项（{topError.meta.label}）：
              </span>
              {topError.meta.advice}
            </div>
          ) : (
            <div className="border-t border-[#ECEEF2] pt-3 text-xs text-[#059669]">
              当前暂无错误记录，保持纪律，可尝试开启「随机变体」与「失效陷阱」提升实战难度。
            </div>
          )}
        </section>

        {/* Recent Performance Trend */}
        <section className="lg:col-span-6 rounded-lg border border-[#E5E7EB] bg-white p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[#111827]">
              近 {trendData.length} 题得分与反应趋势
            </h2>
            <div className="flex items-center gap-3 text-[11px] text-[#6B7280]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#111827]" />
                得分 (0–100)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#2563EB]" />
                反应速度 (秒)
              </span>
            </div>
          </div>

          <svg
            viewBox="0 0 520 200"
            className="block w-full h-auto"
            role="img"
            aria-label="近期得分与反应速度趋势图"
          >
            {/* Reference grid lines */}
            {[0, 25, 50, 75, 100].map((v) => {
              const y = 165 - (v / 100) * 140;
              return (
                <g key={v}>
                  <line
                    x1={32}
                    y1={y}
                    x2={492}
                    y2={y}
                    stroke="#F1F3F6"
                    strokeWidth={1}
                  />
                  <text
                    x={26}
                    y={y + 4}
                    textAnchor="end"
                    fill="#9CA3AF"
                    fontSize={10}
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {v}
                  </text>
                </g>
              );
            })}

            {(() => {
              const maxSec = Math.max(
                10,
                ...trendData.map((d) => d.reactionMs / 1000)
              );
              const xFor = (i: number) =>
                trendData.length === 1
                  ? 262
                  : 42 + (i / (trendData.length - 1)) * 440;
              const yScore = (s: number) => 165 - (s / 100) * 140;
              const ySpeed = (sec: number) => 165 - (sec / maxSec) * 140;

              const scorePath = trendData
                .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i)} ${yScore(d.score)}`)
                .join(' ');
              const speedPath = trendData
                .map(
                  (d, i) =>
                    `${i === 0 ? 'M' : 'L'} ${xFor(i)} ${ySpeed(d.reactionMs / 1000)}`
                )
                .join(' ');

              return (
                <g>
                  {trendData.length > 1 && (
                    <>
                      <path
                        d={speedPath}
                        fill="none"
                        stroke="#2563EB"
                        strokeWidth={1.6}
                        strokeDasharray="4 3"
                      />
                      <path
                        d={scorePath}
                        fill="none"
                        stroke="#111827"
                        strokeWidth={2}
                      />
                    </>
                  )}
                  {trendData.map((d, i) => (
                    <g key={d.id}>
                      <circle
                        cx={xFor(i)}
                        cy={yScore(d.score)}
                        r={3}
                        fill={
                          d.verdict === 'wrong'
                            ? '#DC2626'
                            : d.verdict === 'partial'
                              ? '#D97706'
                              : '#059669'
                        }
                      />
                      <circle
                        cx={xFor(i)}
                        cy={ySpeed(d.reactionMs / 1000)}
                        r={2}
                        fill="#2563EB"
                      />
                    </g>
                  ))}
                </g>
              );
            })()}
          </svg>
        </section>
      </div>

      {/* Per-Model Mastery Table */}
      <section className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
        <div className="border-b border-[#ECEEF2] px-5 py-3.5">
          <h2 className="text-[15px] font-semibold text-[#111827]">
            各 SMC 模型熟练度对比
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-[#ECEEF2] bg-[#FAFBFD] text-[#6B7280]">
              <tr>
                <th className="px-5 py-2.5 font-medium">模型</th>
                <th className="px-4 py-2.5 font-medium">方向</th>
                <th className="px-4 py-2.5 font-medium text-right">练习次数</th>
                <th className="px-4 py-2.5 font-medium text-right">方向准确率</th>
                <th className="px-4 py-2.5 font-medium text-right">平均得分</th>
                <th className="px-4 py-2.5 font-medium text-right">平均反应</th>
                <th className="px-4 py-2.5 font-medium text-right">累计 R</th>
                <th className="px-5 py-2.5 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {modelRows.map((row) => (
                <tr key={row.model.id} className="hover:bg-[#FAFBFD]">
                  <td className="px-5 py-3 font-medium text-[#111827]">
                    {row.model.code} · {row.model.shortName}
                  </td>
                  <td
                    className={`px-4 py-3 font-medium ${
                      row.model.direction === 'long'
                        ? 'text-[#DC2626]'
                        : 'text-[#059669]'
                    }`}
                  >
                    {row.model.direction === 'long' ? '做多' : '做空'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#374151]">
                    {row.count}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#111827]">
                    {row.count > 0 ? `${row.accuracy}%` : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#374151]">
                    {row.count > 0 ? row.avgScore : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#6B7280]">
                    {row.count > 0 ? `${row.avgTime}s` : '—'}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono tabular-nums font-medium ${
                      Number(row.sumR) > 0
                        ? 'text-[#059669]'
                        : Number(row.sumR) < 0
                          ? 'text-[#DC2626]'
                          : 'text-[#6B7280]'
                    }`}
                  >
                    {row.count > 0
                      ? Number(row.sumR) > 0
                        ? `+${row.sumR}R`
                        : `${row.sumR}R`
                      : '—'}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      onClick={() => onPracticeModel(row.model.id)}
                      className="font-medium text-[#2563EB] hover:underline whitespace-nowrap"
                    >
                      专项练习
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
