import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Pause,
  Play,
  RotateCcw,
  TrendingUp,
  TrendingDown,
  MinusCircle,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { SMC_MODELS, SMC_MODEL_MAP } from '../data/smcModels';
import {
  DrillRecord,
  ERROR_TYPE_META,
  ModelId,
  REAL_INTERVAL_OPTIONS,
  REAL_SYMBOL_OPTIONS,
  TrainerSettings,
  TrainingScenario,
  UserAction,
  VERDICT_META,
} from '../types/smc';
import { CandlestickChart } from './CandlestickChart';

interface TrainerViewProps {
  scenario: TrainingScenario;
  settings: TrainerSettings;
  onUpdateSettings: (patch: Partial<TrainerSettings>) => void;
  onSubmitDecision: (params: {
    userAction: UserAction;
    decisionIndex: number;
    reactionMs: number;
    guessedModelId: ModelId | null;
  }) => DrillRecord;
  onNextScenario: () => void;
  isLoadingMarket?: boolean;
  marketError?: string | null;
  onRetryMarket?: () => void;
  sessionStats: {
    count: number;
    accuracy: number;
    streak: number;
  };
}

export const TrainerView: React.FC<TrainerViewProps> = ({
  scenario,
  settings,
  onUpdateSettings,
  onSubmitDecision,
  onNextScenario,
  isLoadingMarket = false,
  marketError = null,
  onRetryMarket,
  sessionStats,
}) => {
  const [visibleCount, setVisibleCount] = useState(scenario.startIndex + 1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [guessedModelId, setGuessedModelId] = useState<ModelId | null>(null);
  const [result, setResult] = useState<DrillRecord | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [showRefModal, setShowRefModal] = useState(false);
  const startTimeRef = useRef<number>(Date.now());

  // Reset state whenever a new scenario loads
  useEffect(() => {
    setVisibleCount(scenario.startIndex + 1);
    setIsPlaying(false);
    setGuessedModelId(null);
    setResult(null);
    setElapsedMs(0);
    setShowRefModal(false);
    startTimeRef.current = Date.now();
  }, [scenario.id, scenario.startIndex]);

  // Live elapsed timer while deciding
  useEffect(() => {
    if (result) return;
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - startTimeRef.current);
    }, 100);
    return () => window.clearInterval(id);
  }, [result, scenario.id]);

  // Auto-replay step timer
  useEffect(() => {
    if (!isPlaying || result) return;
    const id = window.setInterval(() => {
      setVisibleCount((prev) => {
        if (prev >= scenario.candles.length) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, settings.replaySpeedMs);
    return () => window.clearInterval(id);
  }, [isPlaying, result, scenario.candles.length, settings.replaySpeedMs]);

  const handleStepForward = () => {
    if (result) return;
    setIsPlaying(false);
    setVisibleCount((prev) => Math.min(prev + 1, scenario.candles.length));
  };

  const handleStepBackward = () => {
    if (result) return;
    setIsPlaying(false);
    setVisibleCount((prev) => Math.max(prev - 1, Math.min(6, scenario.startIndex + 1)));
  };

  const handleResetReplay = () => {
    if (result) return;
    setIsPlaying(false);
    setVisibleCount(scenario.startIndex + 1);
  };

  const handleDecide = (action: UserAction) => {
    if (result) return;
    if (settings.dataSource === 'real' && (isLoadingMarket || Boolean(marketError))) return;
    setIsPlaying(false);
    const reactionMs = Math.max(200, Date.now() - startTimeRef.current);
    const record = onSubmitDecision({
      userAction: action,
      decisionIndex: visibleCount - 1,
      reactionMs,
      guessedModelId,
    });
    setResult(record);
    // Reveal full chart after submission
    setVisibleCount(scenario.candles.length);
  };

  // Keyboard shortcuts for crisp, fluid training
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;

      if (showRefModal) {
        if (e.key === 'Escape') setShowRefModal(false);
        return;
      }

      if (result) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onNextScenario();
        }
        return;
      }

      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        handleStepForward();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepBackward();
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        setIsPlaying((v) => !v);
      } else if (e.key === 'b' || e.key === 'B' || e.key === 'ArrowUp') {
        e.preventDefault();
        handleDecide('long');
      } else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') {
        e.preventDefault();
        handleDecide('short');
      } else if (e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        handleDecide('skip');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const atEnd = visibleCount >= scenario.candles.length;
  const elapsedSec = (elapsedMs / 1000).toFixed(1);
  const verdictMeta = result ? VERDICT_META[result.verdict] : null;
  const modelInfo = SMC_MODEL_MAP[scenario.modelId];

  return (
    <div className="space-y-4">
      {/* Compact Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          {/* Primary Data Source Switch: Textbook vs Real Market */}
          <div className="flex items-center rounded-md bg-[#ECEEF2] p-0.5 text-xs">
            <button
              onClick={() => onUpdateSettings({ dataSource: 'textbook' })}
              className={`rounded px-2.5 py-1 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                settings.dataSource === 'textbook'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              经典模型盘
            </button>
            <button
              onClick={() => onUpdateSettings({ dataSource: 'real' })}
              className={`rounded px-2.5 py-1 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                settings.dataSource === 'real'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              实盘历史行情
            </button>
          </div>

          {settings.dataSource === 'textbook' ? (
            <>
              {/* Model Filter */}
              <label className="flex items-center gap-2 text-xs text-[#6B7280] whitespace-nowrap shrink-0">
                <span>题库</span>
                <select
                  value={settings.modelFilter}
                  onChange={(e) =>
                    onUpdateSettings({
                      modelFilter: e.target.value as TrainerSettings['modelFilter'],
                    })
                  }
                  className="rounded-md border border-[#D1D5DB] bg-white px-2.5 py-1 text-xs font-medium text-[#111827] hover:border-[#9CA3AF]"
                >
                  <option value="all">全部六大模型</option>
                  {SMC_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} · {m.shortName}
                    </option>
                  ))}
                  <option value="traps">仅失效陷阱 / 观望题</option>
                </select>
              </label>

              {/* Source Segmented Toggle */}
              <div className="flex items-center rounded-md bg-[#F3F4F6] p-0.5 text-xs">
                {(
                  [
                    { value: 'mixed', label: '混合' },
                    { value: 'canonical', label: '标准图' },
                    { value: 'randomized', label: '随机变体' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => onUpdateSettings({ scenarioSource: opt.value })}
                    className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                      settings.scenarioSource === opt.value
                        ? 'bg-white text-[#111827] shadow-xs'
                        : 'text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              {/* Real Symbol Selector */}
              <label className="flex items-center gap-1.5 text-xs text-[#6B7280] whitespace-nowrap shrink-0">
                <span>品种</span>
                <select
                  value={settings.realSymbol}
                  onChange={(e) =>
                    onUpdateSettings({
                      realSymbol: e.target.value as TrainerSettings['realSymbol'],
                    })
                  }
                  className="rounded-md border border-[#D1D5DB] bg-white px-2.5 py-1 text-xs font-medium text-[#111827] hover:border-[#9CA3AF]"
                >
                  {REAL_SYMBOL_OPTIONS.map((opt) => (
                    <option key={opt.symbol} value={opt.symbol}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              {/* Real Interval Selector */}
              <label className="flex items-center gap-1.5 text-xs text-[#6B7280] whitespace-nowrap shrink-0">
                <span>周期</span>
                <select
                  value={settings.realInterval}
                  onChange={(e) =>
                    onUpdateSettings({
                      realInterval: e.target.value as TrainerSettings['realInterval'],
                    })
                  }
                  className="rounded-md border border-[#D1D5DB] bg-white px-2 py-1 text-xs font-medium text-[#111827] hover:border-[#9CA3AF]"
                >
                  {REAL_INTERVAL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              {/* Slice Mode */}
              <div className="flex items-center rounded-md bg-[#F3F4F6] p-0.5 text-xs">
                <button
                  onClick={() => onUpdateSettings({ realSliceMode: 'smc_scan' })}
                  className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                    settings.realSliceMode === 'smc_scan'
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  SMC形态切片
                </button>
                <button
                  onClick={() => onUpdateSettings({ realSliceMode: 'random_replay' })}
                  className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                    settings.realSliceMode === 'random_replay'
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  随机盲盘
                </button>
              </div>
            </>
          )}

          {/* Blind / Guided Toggle */}
          <div className="flex items-center rounded-md bg-[#F3F4F6] p-0.5 text-xs">
            <button
              onClick={() => onUpdateSettings({ practiceMode: 'blind' })}
              className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                settings.practiceMode === 'blind'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              盲练模式
            </button>
            <button
              onClick={() => onUpdateSettings({ practiceMode: 'guided' })}
              className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                settings.practiceMode === 'guided'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              结构提示
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#6B7280]">
          {/* Color Convention Toggle */}
          <button
            onClick={() =>
              onUpdateSettings({
                colorConvention: settings.colorConvention === 'cn' ? 'intl' : 'cn',
              })
            }
            className="text-xs font-medium text-[#374151] underline decoration-[#D1D5DB] underline-offset-4 hover:text-[#111827] whitespace-nowrap shrink-0"
            title="切换K线涨跌配色习惯"
          >
            {settings.colorConvention === 'cn' ? '配色：红涨绿跌' : '配色：绿涨红跌'}
          </button>

          <span className="hidden sm:inline text-[#D1D5DB]" aria-hidden="true">
            |
          </span>

          {/* Quiet Unboxed Session Readout */}
          <div className="hidden sm:flex items-center gap-2 font-mono tabular-nums whitespace-nowrap">
            <span>本次 {sessionStats.count} 题</span>
            <span aria-hidden="true">·</span>
            <span>准确 {sessionStats.accuracy}%</span>
            <span aria-hidden="true">·</span>
            <span>连对 {sessionStats.streak}</span>
          </div>
        </div>
      </div>

      {/* Main Two-Zone Training Stage */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
        {/* Left Zone: Interactive Candlestick Stage (8/12) */}
        <div className="lg:col-span-8 overflow-hidden rounded-lg border border-[#E5E7EB] bg-white">
          {/* Chart Header Metadata (Clean, Zero Pills) */}
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#ECEEF2] px-4 py-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280]">
                <span className="font-mono font-medium text-[#111827]">
                  {scenario.symbol}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{scenario.timeframe}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {scenario.isRealMarket
                    ? result
                      ? `${scenario.sourceLabel ?? '实盘历史行情'} · ${scenario.timeRangeLabel ?? ''}`
                      : `${scenario.sourceLabel ?? '实盘历史行情'}（日期已隐藏）`
                    : scenario.isCanonical
                      ? '教材标准结构'
                      : '模拟变体盘'}
                </span>
                {result && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#111827]">
                      {scenario.isTrap
                        ? `${modelInfo.code} 失效陷阱`
                        : `${modelInfo.code} · ${modelInfo.shortName}`}
                    </span>
                  </>
                )}
              </div>
              <h1 className="mt-1 text-[17px] font-semibold leading-snug text-[#111827]">
                {result
                  ? scenario.modelTitle
                  : settings.practiceMode === 'guided'
                    ? `观察关键区反应 · ${modelInfo.shortName}`
                    : '根据当前 K 线结构，推进并判断买卖方向与时机'}
              </h1>
            </div>

            {result && (
              <button
                onClick={() => setShowRefModal(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#D1D5DB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#374151] hover:bg-[#F9FAFB] whitespace-nowrap shrink-0"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                对比参考原图
              </button>
            )}
          </div>

          {/* Interactive SVG Chart / Loading / Error */}
          {marketError && settings.dataSource === 'real' ? (
            <div className="flex h-[440px] flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="text-sm font-medium text-[#111827]">
                历史行情加载失败
              </p>
              <p className="max-w-sm text-xs text-[#6B7280]">{marketError}</p>
              {onRetryMarket && (
                <button
                  onClick={onRetryMarket}
                  className="rounded-lg bg-[#111827] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1F2937]"
                >
                  重新拉取行情
                </button>
              )}
            </div>
          ) : isLoadingMarket && settings.dataSource === 'real' ? (
            <div className="flex h-[440px] flex-col items-center justify-center gap-2 text-center">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#E5E7EB] border-t-[#111827]" />
              <p className="text-xs font-medium text-[#4B5563]">
                正在拉取 {settings.realSymbol}（{settings.realInterval.toUpperCase()}）真实历史 K 线并扫描 SMC 结构…
              </p>
            </div>
          ) : (
            <CandlestickChart
              candles={scenario.candles}
              visibleCount={visibleCount}
              priceDecimals={scenario.priceDecimals}
              colorConvention={settings.colorConvention}
              zones={scenario.zones}
              levels={scenario.levels}
              tradePlan={scenario.tradePlan}
              showFullOverlays={Boolean(result)}
              showHints={settings.practiceMode === 'guided' && !result}
              windowStart={scenario.windowStart}
              windowEnd={scenario.windowEnd}
              decisionIndex={result ? result.decisionIndex : null}
              userAction={result ? result.userAction : null}
              isTrap={scenario.isTrap}
              height={440}
              interval={scenario.timeframe}
              isRealMarket={Boolean(scenario.isRealMarket)}
            />
          )}

          {/* Replay Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ECEEF2] bg-[#FAFBFD] px-4 py-2.5">
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleResetReplay}
                disabled={Boolean(result)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#F3F4F6] disabled:opacity-40"
                title="回到起始 K 线"
                aria-label="回到起始 K 线"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={handleStepBackward}
                disabled={Boolean(result) || visibleCount <= Math.min(6, scenario.startIndex + 1)}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#374151] hover:bg-[#F3F4F6] disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                后退
              </button>
              <button
                onClick={() => setIsPlaying((p) => !p)}
                disabled={Boolean(result) || atEnd}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#D1D5DB] bg-white px-3 text-xs font-semibold text-[#111827] hover:bg-[#F3F4F6] disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    暂停
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    自动回放
                  </>
                )}
              </button>
              <button
                onClick={handleStepForward}
                disabled={Boolean(result) || atEnd}
                className="inline-flex h-8 items-center gap-1 rounded-md bg-[#111827] px-3 text-xs font-semibold text-white hover:bg-[#1F2937] disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                下一根
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs text-[#6B7280]">
              <label className="flex items-center gap-1.5 whitespace-nowrap">
                <span>速度</span>
                <select
                  value={settings.replaySpeedMs}
                  onChange={(e) =>
                    onUpdateSettings({ replaySpeedMs: Number(e.target.value) })
                  }
                  className="rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 text-xs font-mono text-[#374151]"
                >
                  <option value={650}>0.65s</option>
                  <option value={1100}>1.10s</option>
                  <option value={1750}>1.75s</option>
                </select>
              </label>
              <div className="hidden sm:flex items-center gap-2">
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[#E5E7EB]">
                  <div
                    className="h-full bg-[#111827] transition-[width] duration-150"
                    style={{
                      width: `${Math.round((visibleCount / scenario.candles.length) * 100)}%`,
                    }}
                  />
                </div>
                <span className="font-mono tabular-nums text-[11px]">
                  {visibleCount}/{scenario.candles.length}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Zone: Action & Instant Feedback Deck (4/12) */}
        <div className="lg:col-span-4 rounded-lg border border-[#E5E7EB] bg-white p-5">
          {!result ? (
            <div className="space-y-5 animate-panel-in">
              {/* Top Prompt + Live Timer */}
              <div className="flex items-start justify-between gap-3 border-b border-[#ECEEF2] pb-4">
                <div>
                  <h2 className="text-[15px] font-semibold text-[#111827]">
                    执行判断
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                    {atEnd
                      ? '已推进至最后一根 K 线，请立即做出本回合判断。'
                      : '可继续逐根推进观察确认信号，在最佳入场窗口果断出手。'}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[11px] text-[#6B7280]">反应计时</div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-[#111827]">
                    {elapsedSec}s
                  </div>
                </div>
              </div>

              {/* Optional Model Identification Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#374151]">
                    识别模型（可选加分）
                  </span>
                  <button
                    onClick={() =>
                      onUpdateSettings({ askModelGuess: !settings.askModelGuess })
                    }
                    className="text-[11px] text-[#6B7280] hover:text-[#111827] underline decoration-[#D1D5DB] underline-offset-2"
                  >
                    {settings.askModelGuess ? '关闭计分' : '开启计分'}
                  </button>
                </div>
                {settings.askModelGuess && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {SMC_MODELS.map((m) => {
                      const active = guessedModelId === m.id;
                      return (
                        <button
                          key={m.id}
                          onClick={() =>
                            setGuessedModelId(active ? null : m.id)
                          }
                          className={`rounded-md border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                            active
                              ? 'border-[#2563EB] bg-[#EFF6FF] font-semibold text-[#1D4ED8]'
                              : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#CBD5E1] hover:text-[#111827]'
                          }`}
                        >
                          <div className="truncate">
                            {m.code} · {m.shortName}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Primary Decision Buttons */}
              <div className="space-y-2.5 pt-1">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    onClick={() => handleDecide('long')}
                    disabled={settings.dataSource === 'real' && (isLoadingMarket || Boolean(marketError))}
                    className={`flex h-12 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold text-white transition-colors disabled:opacity-40 ${
                      settings.colorConvention === 'cn'
                        ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                        : 'bg-[#059669] hover:bg-[#047857]'
                    }`}
                  >
                    <TrendingUp className="h-4 w-4" />
                    <span>做多 Long</span>
                  </button>
                  <button
                    onClick={() => handleDecide('short')}
                    disabled={settings.dataSource === 'real' && (isLoadingMarket || Boolean(marketError))}
                    className={`flex h-12 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold text-white transition-colors disabled:opacity-40 ${
                      settings.colorConvention === 'cn'
                        ? 'bg-[#059669] hover:bg-[#047857]'
                        : 'bg-[#DC2626] hover:bg-[#B91C1C]'
                    }`}
                  >
                    <TrendingDown className="h-4 w-4" />
                    <span>做空 Short</span>
                  </button>
                </div>
                <button
                  onClick={() => handleDecide('skip')}
                  disabled={settings.dataSource === 'real' && (isLoadingMarket || Boolean(marketError))}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#D1D5DB] bg-white px-4 text-xs font-semibold text-[#374151] transition-colors hover:bg-[#F9FAFB] disabled:opacity-40"
                >
                  <MinusCircle className="h-3.5 w-3.5 text-[#6B7280]" />
                  <span>观望 / 跳过（识别为失效或错过）</span>
                </button>
              </div>

              {/* Quick Reading Guide for Guided Mode */}
              {settings.practiceMode === 'guided' && (
                <div className="rounded-md border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs text-[#4B5563] space-y-1.5">
                  <div className="font-semibold text-[#111827]">
                    结构提示 · {modelInfo.code}
                  </div>
                  <p className="leading-relaxed">
                    {scenario.isTrap
                      ? '留意价格到达关键区后的实体力度，若出现无承接大实体贯穿需果断跳过。'
                      : `重点观察：${scenario.keySignals.join(' / ')}`}
                  </p>
                </div>
              )}

              {/* Keyboard shortcuts legend */}
              <div className="border-t border-[#ECEEF2] pt-3 text-[11px] text-[#6B7280] flex flex-wrap gap-x-3 gap-y-1">
                <span>
                  <kbd className="rounded border border-[#E5E7EB] bg-[#F9FAFB] px-1 py-0.5 font-mono text-[10px]">
                    Space
                  </kbd>{' '}
                  下一根
                </span>
                <span>
                  <kbd className="rounded border border-[#E5E7EB] bg-[#F9FAFB] px-1 py-0.5 font-mono text-[10px]">
                    P
                  </kbd>{' '}
                  回放
                </span>
                <span>
                  <kbd className="rounded border border-[#E5E7EB] bg-[#F9FAFB] px-1 py-0.5 font-mono text-[10px]">
                    B / ↑
                  </kbd>{' '}
                  做多
                </span>
                <span>
                  <kbd className="rounded border border-[#E5E7EB] bg-[#F9FAFB] px-1 py-0.5 font-mono text-[10px]">
                    S / ↓
                  </kbd>{' '}
                  做空
                </span>
                <span>
                  <kbd className="rounded border border-[#E5E7EB] bg-[#F9FAFB] px-1 py-0.5 font-mono text-[10px]">
                    W
                  </kbd>{' '}
                  观望
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-4 animate-panel-in">
              {/* Verdict Header */}
              <div
                className={`rounded-lg border p-3.5 ${verdictMeta?.bgClass} ${verdictMeta?.borderClass}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {result.verdict === 'perfect' || result.verdict === 'good_wait' ? (
                      <CheckCircle2 className={`h-5 w-5 shrink-0 ${verdictMeta?.colorClass}`} />
                    ) : result.verdict === 'partial' ? (
                      <AlertTriangle className={`h-5 w-5 shrink-0 ${verdictMeta?.colorClass}`} />
                    ) : (
                      <XCircle className={`h-5 w-5 shrink-0 ${verdictMeta?.colorClass}`} />
                    )}
                    <div>
                      <div className={`text-sm font-semibold ${verdictMeta?.colorClass}`}>
                        {verdictMeta?.label}
                      </div>
                      <div className="mt-0.5 text-xs text-[#4B5563]">
                        你的操作：
                        <span className="font-medium text-[#111827]">
                          {result.userAction === 'long'
                            ? '做多'
                            : result.userAction === 'short'
                              ? '做空'
                              : '观望跳过'}
                        </span>
                        <span aria-hidden="true"> · </span>
                        标准答案：
                        <span className="font-medium text-[#111827]">
                          {result.expectedAction === 'long'
                            ? '做多'
                            : result.expectedAction === 'short'
                              ? '做空'
                              : '观望（失效陷阱）'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-xl font-bold text-[#111827]">
                      {result.score}
                      <span className="text-xs font-normal text-[#6B7280]">分</span>
                    </div>
                    <div className="text-[11px] font-medium text-[#4B5563]">
                      {result.rMultiple > 0 ? `+${result.rMultiple}R` : `${result.rMultiple}R`}
                    </div>
                  </div>
                </div>
              </div>

              {/* Score Breakdown Strip */}
              <div className="grid grid-cols-4 divide-x divide-[#ECEEF2] rounded-md border border-[#ECEEF2] bg-[#FAFBFD] py-2 text-center font-mono tabular-nums">
                <div>
                  <div className="font-sans text-[10px] text-[#6B7280]">方向</div>
                  <div className="text-xs font-semibold text-[#111827]">
                    {result.scoreBreakdown.directionScore}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-[#6B7280]">时机</div>
                  <div className="text-xs font-semibold text-[#111827]">
                    {result.scoreBreakdown.timingScore}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-[#6B7280]">速度</div>
                  <div className="text-xs font-semibold text-[#111827]">
                    {result.scoreBreakdown.speedScore}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[10px] text-[#6B7280]">用时</div>
                  <div className="text-xs font-semibold text-[#111827]">
                    {(result.reactionMs / 1000).toFixed(1)}s
                  </div>
                </div>
              </div>

              {/* Error Type Callout if any */}
              {result.errorType && (
                <div className="rounded-md border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#111827]">
                      归类：{ERROR_TYPE_META[result.errorType].label}
                    </span>
                    <span className="font-mono text-[11px] text-[#6B7280]">
                      第 {result.decisionIndex + 1} 根（最佳 {result.windowStart + 1}–{result.windowEnd + 1} 根）
                    </span>
                  </div>
                  <p className="mt-1 leading-relaxed text-[#4B5563]">
                    {ERROR_TYPE_META[result.errorType].advice}
                  </p>
                </div>
              )}

              {/* Checklist Rules */}
              <div className="space-y-2 border-t border-[#ECEEF2] pt-3">
                <div className="text-xs font-semibold text-[#111827]">
                  复盘要点
                </div>
                <ul className="space-y-1.5 text-xs leading-relaxed text-[#4B5563]">
                  {scenario.rules.map((rule, i) => (
                    <li key={i}>{rule}</li>
                  ))}
                </ul>
              </div>

              {/* Next Round Action */}
              <button
                onClick={onNextScenario}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#111827] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1F2937]"
              >
                <span>下一题（Enter）</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Reference Image Comparison Modal */}
      {showRefModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowRefModal(false)}
        >
          <div
            className="w-full max-w-4xl overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#ECEEF2] px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-[#111827]">
                  {modelInfo.code} · {modelInfo.title}
                </h3>
                <p className="text-xs text-[#6B7280]">{modelInfo.subtitle}</p>
              </div>
              <button
                onClick={() => setShowRefModal(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
                aria-label="关闭参考图"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-[#FAFBFD] p-4">
              <img
                src={modelInfo.imagePath}
                alt={modelInfo.title}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[68vh] w-auto rounded border border-[#E5E7EB] bg-white object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
