export type ModelId = 'm1' | 'm2' | 'm3' | 'm4' | 'm5' | 'm6';

export type Direction = 'long' | 'short';

export type ExpectedAction = 'long' | 'short' | 'wait';

export type UserAction = 'long' | 'short' | 'skip';

export type ColorConvention = 'cn' | 'intl'; // cn: 红涨绿跌 (matching user reference), intl: 绿涨红跌

export type PracticeMode = 'blind' | 'guided';

export type ScenarioSource = 'mixed' | 'canonical' | 'randomized';

export type TrainingDataSource = 'textbook' | 'real';

export type RealSymbol = 'XAUUSD' | 'BTCUSDT' | 'ETHUSDT' | 'EURUSD' | 'GBPUSD' | 'USDJPY';

export type RealInterval = '15m' | '1h' | '4h' | '1d';

export type RealSliceMode = 'smc_scan' | 'random_replay';

export type ErrorType =
  | 'wrong_direction'
  | 'too_early'
  | 'too_late'
  | 'missed_signal'
  | 'trap_entered'
  | 'model_mismatch';

export type VerdictType = 'perfect' | 'good_wait' | 'partial' | 'wrong';

export type NavTab = 'trainer' | 'library' | 'analytics' | 'history';

export interface Candle {
  open: number;
  high: number;
  low: number;
  close: number;
  time?: number; // unix ms for real historical candles
  volume?: number;
}

export interface ZoneOverlay {
  id: string;
  label: string;
  fromIndex: number;
  toIndex: number;
  top: number;
  bottom: number;
  style: 'poi' | 'flag' | 'breaker';
  hintVisible?: boolean;
}

export interface LevelOverlay {
  id: string;
  label: string;
  price: number;
  fromIndex: number;
  toIndex: number;
  kind: 'liquidity' | 'structure' | 'inducement' | 'sweep';
  labelSide?: 'left' | 'right' | 'center';
  hintVisible?: boolean;
}

export interface TradePlan {
  entry: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp1R: string;
  tp2R: string;
  fromIndex: number;
}

export interface SmcModelDefinition {
  id: ModelId;
  code: string;
  shortName: string;
  title: string;
  subtitle: string;
  direction: Direction;
  category: 'reversal' | 'continuation';
  imagePath: string;
  rules: string[];
  keySignals: string[];
  commonMistake: string;
  symbolHints: string[];
  canonicalCandles: Candle[];
  canonicalStartIndex: number;
  canonicalWindowStart: number;
  canonicalWindowEnd: number;
  canonicalZones: ZoneOverlay[];
  canonicalLevels: LevelOverlay[];
  canonicalPlan: TradePlan;
}

export interface TrainingScenario {
  id: string;
  modelId: ModelId;
  modelTitle: string;
  symbol: string;
  timeframe: string;
  isCanonical: boolean;
  isTrap: boolean;
  isRealMarket?: boolean;
  sourceLabel?: string;
  timeRangeLabel?: string;
  realOutcomeNote?: string;
  realSliceMode?: RealSliceMode;
  trapReason?: string;
  expectedAction: ExpectedAction;
  candles: Candle[];
  priceDecimals: number;
  startIndex: number;
  windowStart: number;
  windowEnd: number;
  zones: ZoneOverlay[];
  levels: LevelOverlay[];
  tradePlan: TradePlan;
  explanation: string;
  rules: string[];
  keySignals: string[];
  referenceImage: string;
}

export interface ScoreBreakdown {
  total: number;
  directionScore: number;
  timingScore: number;
  speedScore: number;
  modelScore: number;
}

export interface DrillRecord {
  id: string;
  timestamp: number;
  scenarioId: string;
  modelId: ModelId;
  modelTitle: string;
  symbol: string;
  timeframe: string;
  isCanonical: boolean;
  isTrap: boolean;
  isRealMarket?: boolean;
  sourceLabel?: string;
  timeRangeLabel?: string;
  expectedAction: ExpectedAction;
  userAction: UserAction;
  guessedModelId?: ModelId | null;
  decisionIndex: number;
  windowStart: number;
  windowEnd: number;
  reactionMs: number;
  verdict: VerdictType;
  errorType: ErrorType | null;
  score: number;
  scoreBreakdown: ScoreBreakdown;
  rMultiple: number;
  explanation: string;
  rules: string[];
  snapshot: {
    candles: Candle[];
    priceDecimals: number;
    zones: ZoneOverlay[];
    levels: LevelOverlay[];
    tradePlan: TradePlan;
    startIndex: number;
  };
}

export interface TrainerSettings {
  colorConvention: ColorConvention;
  practiceMode: PracticeMode;
  scenarioSource: ScenarioSource;
  modelFilter: 'all' | 'traps' | ModelId;
  replaySpeedMs: number;
  askModelGuess: boolean;
  includeTraps: boolean;
  // Real historical market mode settings
  dataSource: TrainingDataSource;
  realSymbol: RealSymbol;
  realInterval: RealInterval;
  realSliceMode: RealSliceMode;
}

export const REAL_SYMBOL_OPTIONS: Array<{
  symbol: RealSymbol;
  label: string;
  shortLabel: string;
  category: string;
}> = [
  { symbol: 'XAUUSD', label: '黄金 XAU/USD', shortLabel: '黄金', category: '贵金属' },
  { symbol: 'BTCUSDT', label: '比特币 BTC/USDT', shortLabel: 'BTC', category: '加密' },
  { symbol: 'ETHUSDT', label: '以太坊 ETH/USDT', shortLabel: 'ETH', category: '加密' },
  { symbol: 'EURUSD', label: '欧元 EUR/USD', shortLabel: 'EUR/USD', category: '外汇' },
  { symbol: 'GBPUSD', label: '英镑 GBP/USD', shortLabel: 'GBP/USD', category: '外汇' },
  { symbol: 'USDJPY', label: '日元 USD/JPY', shortLabel: 'USD/JPY', category: '外汇' },
];

export const REAL_INTERVAL_OPTIONS: Array<{ value: RealInterval; label: string }> = [
  { value: '15m', label: '15分钟' },
  { value: '1h', label: '1小时' },
  { value: '4h', label: '4小时' },
  { value: '1d', label: '日线' },
];

export const ERROR_TYPE_META: Record<
  ErrorType,
  { label: string; shortLabel: string; advice: string; color: string }
> = {
  wrong_direction: {
    label: '方向误判',
    shortLabel: '方向错',
    advice: '回看结构突破（CHoCH / BOS）收盘方向，确认是需求 OB 还是失效的突破块后再下单。',
    color: '#DC2626',
  },
  too_early: {
    label: '过早入场',
    shortLabel: '过早',
    advice: '等待扫损收回与位移破结构确认，再耐心等价格回踩 FVG / OB 或突破旗形上沿。',
    color: '#D97706',
  },
  too_late: {
    label: '追涨杀跌',
    shortLabel: '过晚',
    advice: '错过 POI 入场区后不要追价，否则止损变宽、盈亏比失衡；学会等下一次结构机会。',
    color: '#7C3AED',
  },
  missed_signal: {
    label: '错过信号',
    shortLabel: '漏单',
    advice: '关注关键位（SSL/BSL 与前高前低）附近的放量位移和浅回踩，提前做好执行准备。',
    color: '#2563EB',
  },
  trap_entered: {
    label: '假信号误入',
    shortLabel: '误入陷阱',
    advice: '遇到无位移的假破位或直接贯穿需求区的大阴线时，应坚决观望跳过，保护本金。',
    color: '#EA580C',
  },
  model_mismatch: {
    label: '模型混淆',
    shortLabel: '模型错',
    advice: '虽然做对了买卖方向，但对驱动形态的判断有偏差，建议回看模型图鉴区分相似结构。',
    color: '#0D9488',
  },
};

export const VERDICT_META: Record<
  VerdictType,
  { label: string; colorClass: string; bgClass: string; borderClass: string }
> = {
  perfect: {
    label: '精准命中',
    colorClass: 'text-[#059669]',
    bgClass: 'bg-[#ECFDF5]',
    borderClass: 'border-[#A7F3D0]',
  },
  good_wait: {
    label: '成功避险',
    colorClass: 'text-[#059669]',
    bgClass: 'bg-[#ECFDF5]',
    borderClass: 'border-[#A7F3D0]',
  },
  partial: {
    label: '方向正确 · 细节待优',
    colorClass: 'text-[#B45309]',
    bgClass: 'bg-[#FFFBEB]',
    borderClass: 'border-[#FDE68A]',
  },
  wrong: {
    label: '判断失误',
    colorClass: 'text-[#DC2626]',
    bgClass: 'bg-[#FEF2F2]',
    borderClass: 'border-[#FECACA]',
  },
};
