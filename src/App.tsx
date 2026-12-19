/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SMC_MODELS } from './data/smcModels';
import {
  DrillRecord,
  ModelId,
  NavTab,
  RealInterval,
  RealSliceMode,
  RealSymbol,
  TrainerSettings,
  TrainingScenario,
  UserAction,
} from './types/smc';
import { generateNextScenario } from './utils/scenarioGenerator';
import {
  buildRealMarketScenario,
  MarketHistoryResponse,
} from './utils/realMarketScanner';
import { evaluateDecision } from './utils/scoring';
import {
  loadRecords,
  loadSettings,
  saveRecords,
  saveSettings,
} from './utils/storage';
import { TrainerView } from './components/TrainerView';
import { ModelLibraryView } from './components/ModelLibraryView';
import { AnalyticsView } from './components/AnalyticsView';
import { HistoryView } from './components/HistoryView';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('trainer');
  const [settings, setSettings] = useState<TrainerSettings>(() => loadSettings());
  const [records, setRecords] = useState<DrillRecord[]>(() => loadRecords());
  const [scenario, setScenario] = useState<TrainingScenario>(() => {
    const init = loadSettings();
    return generateNextScenario({
      modelFilter: init.modelFilter,
      scenarioSource: init.scenarioSource,
      includeTraps: init.includeTraps,
    });
  });

  const [isLoadingMarket, setIsLoadingMarket] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const marketCacheRef = useRef<Map<string, MarketHistoryResponse>>(new Map());
  const usedRealIdsRef = useRef<Set<string>>(new Set());

  // Session counters (reset on reload, while records persist in localStorage)
  const [sessionCount, setSessionCount] = useState(0);
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [sessionStreak, setSessionStreak] = useState(0);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveRecords(records);
  }, [records]);

  const loadRealScenario = useCallback(
    async (opts: {
      symbol: RealSymbol;
      interval: RealInterval;
      sliceMode: RealSliceMode;
      modelFilter: TrainerSettings['modelFilter'];
      forceRefetch?: boolean;
    }) => {
      const cacheKey = `${opts.symbol}:${opts.interval}`;
      setMarketError(null);

      let data = opts.forceRefetch ? undefined : marketCacheRef.current.get(cacheKey);
      if (!data) {
        setIsLoadingMarket(true);
        try {
          const res = await fetch(
            `/api/market-history?symbol=${encodeURIComponent(opts.symbol)}&interval=${encodeURIComponent(opts.interval)}`
          );
          const body = (await res.json()) as MarketHistoryResponse & { error?: string };
          if (!res.ok || !Array.isArray(body?.candles) || body.candles.length < 30) {
            throw new Error(body?.error || '未能获取有效的历史 K 线数据');
          }
          data = body;
          marketCacheRef.current.set(cacheKey, data);
        } catch (err) {
          setMarketError((err as Error).message || '历史行情请求失败');
          setIsLoadingMarket(false);
          return;
        }
        setIsLoadingMarket(false);
      }

      const nextScenario = buildRealMarketScenario({
        data,
        sliceMode: opts.sliceMode,
        modelFilter: opts.modelFilter,
        usedScenarioIds: usedRealIdsRef.current,
      });
      usedRealIdsRef.current.add(nextScenario.id);
      if (usedRealIdsRef.current.size > 80) {
        usedRealIdsRef.current.clear();
      }
      setScenario(nextScenario);
    },
    []
  );

  // On initial boot, if user's saved preference is real historical market, fetch it immediately
  useEffect(() => {
    if (settings.dataSource === 'real') {
      void loadRealScenario({
        symbol: settings.realSymbol,
        interval: settings.realInterval,
        sliceMode: settings.realSliceMode,
        modelFilter: settings.modelFilter,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUpdateSettings = (patch: Partial<TrainerSettings>) => {
    const prev = settings;
    const next = { ...prev, ...patch };
    setSettings(next);

    const switchedToReal = patch.dataSource === 'real' && prev.dataSource !== 'real';
    const switchedToTextbook =
      patch.dataSource === 'textbook' && prev.dataSource !== 'textbook';
    const realParamChanged =
      next.dataSource === 'real' &&
      ((patch.realSymbol && patch.realSymbol !== prev.realSymbol) ||
        (patch.realInterval && patch.realInterval !== prev.realInterval) ||
        (patch.realSliceMode && patch.realSliceMode !== prev.realSliceMode));

    if (switchedToReal || realParamChanged) {
      void loadRealScenario({
        symbol: next.realSymbol,
        interval: next.realInterval,
        sliceMode: next.realSliceMode,
        modelFilter: next.modelFilter,
      });
    } else if (
      switchedToTextbook ||
      (next.dataSource === 'textbook' &&
        ((patch.modelFilter && patch.modelFilter !== prev.modelFilter) ||
          (patch.scenarioSource && patch.scenarioSource !== prev.scenarioSource)))
    ) {
      setMarketError(null);
      setScenario(
        generateNextScenario({
          modelFilter: next.modelFilter,
          scenarioSource: next.scenarioSource,
          includeTraps: next.includeTraps,
        })
      );
    }
  };

  const handleNextScenario = () => {
    if (settings.dataSource === 'real') {
      void loadRealScenario({
        symbol: settings.realSymbol,
        interval: settings.realInterval,
        sliceMode: settings.realSliceMode,
        modelFilter: settings.modelFilter,
      });
      return;
    }

    setScenario(
      generateNextScenario({
        modelFilter: settings.modelFilter,
        scenarioSource: settings.scenarioSource,
        includeTraps: settings.includeTraps,
        excludeModelId:
          settings.modelFilter === 'all' || settings.modelFilter === 'traps'
            ? scenario.modelId
            : undefined,
      })
    );
  };

  const handleSubmitDecision = (params: {
    userAction: UserAction;
    decisionIndex: number;
    reactionMs: number;
    guessedModelId: ModelId | null;
  }): DrillRecord => {
    const record = evaluateDecision({
      scenario,
      userAction: params.userAction,
      decisionIndex: params.decisionIndex,
      reactionMs: params.reactionMs,
      guessedModelId: params.guessedModelId,
      askModelGuess: settings.askModelGuess,
    });

    setRecords((prev) => [record, ...prev]);
    setSessionCount((c) => c + 1);
    if (record.verdict !== 'wrong') {
      setSessionCorrect((c) => c + 1);
      setSessionStreak((s) => s + 1);
    } else {
      setSessionStreak(0);
    }
    return record;
  };

  const handlePracticeModel = (modelId: ModelId) => {
    if (settings.dataSource === 'real') {
      setSettings((prev) => ({ ...prev, modelFilter: modelId }));
      void loadRealScenario({
        symbol: settings.realSymbol,
        interval: settings.realInterval,
        sliceMode: 'smc_scan',
        modelFilter: modelId,
      });
    } else {
      setSettings((prev) => ({ ...prev, modelFilter: modelId }));
      setScenario(
        generateNextScenario({
          modelFilter: modelId,
          scenarioSource: settings.scenarioSource,
          includeTraps: false,
        })
      );
    }
    setActiveTab('trainer');
  };

  const handleRandomRound = () => {
    if (settings.dataSource === 'real') {
      void loadRealScenario({
        symbol: settings.realSymbol,
        interval: settings.realInterval,
        sliceMode: settings.realSliceMode,
        modelFilter: settings.modelFilter,
      });
    } else {
      setScenario(
        generateNextScenario({
          modelFilter: settings.modelFilter,
          scenarioSource: settings.scenarioSource,
          includeTraps: settings.includeTraps,
        })
      );
    }
    setActiveTab('trainer');
  };

  const handleImportRecords = (imported: DrillRecord[]) => {
    setRecords((prev) => {
      const seen = new Set(prev.map((r) => r.id));
      const merged = [...prev, ...imported.filter((r) => !seen.has(r.id))];
      merged.sort((a, b) => b.timestamp - a.timestamp);
      return merged;
    });
  };

  const statsByModel = useMemo(() => {
    const map = {} as Record<
      ModelId,
      { count: number; accuracy: number; avgScore: number }
    >;
    for (const m of SMC_MODELS) {
      const sub = records.filter((r) => r.modelId === m.id);
      const count = sub.length;
      const hit = sub.filter((r) => r.verdict !== 'wrong').length;
      map[m.id] = {
        count,
        accuracy: count > 0 ? Math.round((hit / count) * 100) : 0,
        avgScore:
          count > 0
            ? Math.round(sub.reduce((s, r) => s + r.score, 0) / count)
            : 0,
      };
    }
    return map;
  }, [records]);

  const navItems: { id: NavTab; label: string }[] = [
    { id: 'trainer', label: '实战训练' },
    { id: 'library', label: '模型图鉴' },
    { id: 'analytics', label: '统计复盘' },
    { id: 'history', label: '历史记录' },
  ];

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#111827] flex flex-col">
      {/* Strict 3-zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-6 px-4 py-3 sm:px-6 lg:gap-8">
          {/* Zone 1: Single-line Brand Title */}
          <button
            onClick={() => setActiveTab('trainer')}
            className="text-[16px] font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0"
          >
            SMC 盘感训练器
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav
            className="flex items-center gap-4 sm:gap-7 overflow-x-auto"
            aria-label="主导航"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 text-sm transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'font-semibold text-[#111827]'
                      : 'font-medium text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 -bottom-[13px] left-0 h-[2px] bg-[#111827]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              onClick={handleRandomRound}
              className="rounded-lg bg-[#111827] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1F2937] whitespace-nowrap shrink-0"
            >
              随机新回合
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-5 sm:px-6">
        {activeTab === 'trainer' && (
          <TrainerView
            scenario={scenario}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onSubmitDecision={handleSubmitDecision}
            onNextScenario={handleNextScenario}
            isLoadingMarket={isLoadingMarket}
            marketError={marketError}
            onRetryMarket={() =>
              void loadRealScenario({
                symbol: settings.realSymbol,
                interval: settings.realInterval,
                sliceMode: settings.realSliceMode,
                modelFilter: settings.modelFilter,
                forceRefetch: true,
              })
            }
            sessionStats={{
              count: sessionCount,
              accuracy:
                sessionCount > 0
                  ? Math.round((sessionCorrect / sessionCount) * 100)
                  : 0,
              streak: sessionStreak,
            }}
          />
        )}

        {activeTab === 'library' && (
          <ModelLibraryView
            onPracticeModel={handlePracticeModel}
            statsByModel={statsByModel}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsView
            records={records}
            onPracticeModel={handlePracticeModel}
            onImportRecords={handleImportRecords}
            onClearRecords={() => setRecords([])}
            onGoToTrainer={() => setActiveTab('trainer')}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            records={records}
            colorConvention={settings.colorConvention}
            onGoToTrainer={() => setActiveTab('trainer')}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E5E7EB] bg-white">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-[#6B7280] sm:px-6">
          <span>SMC 六大模型与实盘历史回放训练 · 记录自动保存在当前浏览器</span>
          <span>历史行情仅用于结构训练与复盘学习，不构成投资建议</span>
        </div>
      </footer>
    </div>
  );
}
