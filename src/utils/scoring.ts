import {
  DrillRecord,
  ErrorType,
  ModelId,
  ScoreBreakdown,
  TrainingScenario,
  UserAction,
  VerdictType,
} from '../types/smc';

function computeSpeedScore(reactionMs: number, maxPoints: number): number {
  const sec = reactionMs / 1000;
  if (sec <= 3) return maxPoints;
  if (sec <= 6) return Math.round(maxPoints * 0.85);
  if (sec <= 10) return Math.round(maxPoints * 0.65);
  if (sec <= 16) return Math.round(maxPoints * 0.4);
  return Math.round(maxPoints * 0.2);
}

function parseRNumber(label: string, fallback: number): number {
  const m = label.match(/(\d+(\.\d+)?)/);
  return m ? parseFloat(m[1]) : fallback;
}

export function evaluateDecision(params: {
  scenario: TrainingScenario;
  userAction: UserAction;
  decisionIndex: number;
  reactionMs: number;
  guessedModelId?: ModelId | null;
  askModelGuess: boolean;
}): DrillRecord {
  const { scenario, userAction, decisionIndex, reactionMs, guessedModelId, askModelGuess } = params;
  const { isTrap, expectedAction, windowStart, windowEnd, modelId, tradePlan } = scenario;

  const modelCheckEnabled = askModelGuess && guessedModelId !== undefined && guessedModelId !== null;
  const modelCorrect = !modelCheckEnabled || guessedModelId === modelId;

  const maxSpeedPts = modelCheckEnabled ? 15 : 20;
  const maxModelPts = modelCheckEnabled ? 15 : 0;
  const maxDirPts = modelCheckEnabled ? 40 : 45;
  const maxTimingPts = modelCheckEnabled ? 30 : 35;

  let verdict: VerdictType = 'wrong';
  let errorType: ErrorType | null = null;
  let directionScore = 0;
  let timingScore = 0;
  let speedScore = 0;
  let modelScore = modelCorrect ? maxModelPts : 0;
  let rMultiple = 0;

  if (isTrap) {
    if (userAction === 'skip') {
      verdict = 'good_wait';
      directionScore = maxDirPts;
      timingScore = maxTimingPts;
      speedScore = computeSpeedScore(reactionMs, maxSpeedPts);
      rMultiple = 0;
    } else {
      verdict = 'wrong';
      errorType = 'trap_entered';
      directionScore = 0;
      timingScore = 0;
      speedScore = 0;
      rMultiple = -1;
    }
  } else if (userAction === 'skip') {
    verdict = 'wrong';
    errorType = 'missed_signal';
    directionScore = 0;
    timingScore = 0;
    speedScore = 0;
    rMultiple = 0;
  } else if (userAction !== expectedAction) {
    verdict = 'wrong';
    errorType = 'wrong_direction';
    directionScore = 0;
    timingScore = 0;
    speedScore = 0;
    rMultiple = -1;
  } else {
    // Direction is right!
    directionScore = maxDirPts;
    const tp2RVal = parseRNumber(tradePlan.tp2R, 2);
    const tp1RVal = parseRNumber(tradePlan.tp1R, 1);

    if (decisionIndex >= windowStart && decisionIndex <= windowEnd) {
      // Right inside the optimal POI / breakout window
      timingScore = maxTimingPts;
      speedScore = computeSpeedScore(reactionMs, maxSpeedPts);
      rMultiple = tp2RVal;
      if (!modelCorrect) {
        verdict = 'partial';
        errorType = 'model_mismatch';
      } else {
        verdict = 'perfect';
        errorType = null;
      }
    } else if (decisionIndex < windowStart) {
      // Entered too early (before confirmation / pullback)
      const dist = windowStart - decisionIndex;
      timingScore = Math.max(5, Math.round(maxTimingPts * (dist <= 2 ? 0.55 : 0.3)));
      speedScore = Math.round(computeSpeedScore(reactionMs, maxSpeedPts) * 0.6);
      rMultiple = dist <= 1 ? tp1RVal : 0;
      verdict = 'partial';
      errorType = 'too_early';
    } else {
      // Entered too late (chasing after move departed)
      const dist = decisionIndex - windowEnd;
      timingScore = Math.max(5, Math.round(maxTimingPts * (dist <= 2 ? 0.5 : 0.25)));
      speedScore = Math.round(computeSpeedScore(reactionMs, maxSpeedPts) * 0.5);
      rMultiple = dist <= 2 ? Number((tp1RVal * 0.6).toFixed(1)) : -0.5;
      verdict = 'partial';
      errorType = 'too_late';
    }
  }

  const total = Math.max(
    0,
    Math.min(100, directionScore + timingScore + speedScore + modelScore)
  );

  const scoreBreakdown: ScoreBreakdown = {
    total,
    directionScore,
    timingScore,
    speedScore,
    modelScore,
  };

  return {
    id: `drill-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    timestamp: Date.now(),
    scenarioId: scenario.id,
    modelId: scenario.modelId,
    modelTitle: scenario.modelTitle,
    symbol: scenario.symbol,
    timeframe: scenario.timeframe,
    isCanonical: scenario.isCanonical,
    isTrap: scenario.isTrap,
    isRealMarket: scenario.isRealMarket,
    sourceLabel: scenario.sourceLabel,
    timeRangeLabel: scenario.timeRangeLabel,
    expectedAction: scenario.expectedAction,
    userAction,
    guessedModelId: modelCheckEnabled ? guessedModelId : null,
    decisionIndex,
    windowStart: scenario.windowStart,
    windowEnd: scenario.windowEnd,
    reactionMs,
    verdict,
    errorType,
    score: total,
    scoreBreakdown,
    rMultiple,
    explanation: scenario.explanation,
    rules: scenario.rules,
    snapshot: {
      candles: scenario.candles,
      priceDecimals: scenario.priceDecimals,
      zones: scenario.zones,
      levels: scenario.levels,
      tradePlan: scenario.tradePlan,
      startIndex: scenario.startIndex,
    },
  };
}
