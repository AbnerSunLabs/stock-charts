'use client';

import { useMemo, useState } from 'react';

import {
  SECOND_DERIVATIVE_SCENARIOS,
  computePhasePlaneCoords,
  computeTrajectoryPoints,
  evaluateSecondDerivative,
  formatSignedPercent,
  type QuadrantTone,
  type SecondDerivativeEvaluation,
  type SecondDerivativeQuadrant,
  type SecondDerivativeScenario,
} from '@/lib/glossary/second-derivative-model';

const QUADRANT_POSITIONS: ReadonlyArray<{
  id: Exclude<SecondDerivativeQuadrant, 'flat'>;
  posClass: string;
  rangeFirst: boolean;
}> = [
  { id: 'up-dec', posClass: 'is-tl', rangeFirst: true },
  { id: 'up-acc', posClass: 'is-tr', rangeFirst: true },
  { id: 'down-acc', posClass: 'is-bl', rangeFirst: false },
  { id: 'down-dec', posClass: 'is-br', rangeFirst: false },
];

const LEGEND_ORDER: ReadonlyArray<Exclude<SecondDerivativeQuadrant, 'flat'>> = [
  'up-acc',
  'up-dec',
  'down-dec',
  'down-acc',
];

const TONE_CLASS: Record<QuadrantTone, string> = {
  up: 'gl-num-up',
  warn: 'gl-num-warn',
  turn: 'gl-num-indigo',
  down: 'gl-num-down',
  neutral: 'gl-num-neutral',
};

function signedClass(value: number): string {
  if (value > 0) return 'gl-num-up';
  if (value < 0) return 'gl-num-down';
  return 'gl-num-neutral';
}

function secondClass(value: number): string {
  if (value > 0) return 'gl-num-indigo';
  if (value < 0) return 'gl-num-down';
  return 'gl-num-neutral';
}

function findScenario(
  id: Exclude<SecondDerivativeQuadrant, 'flat'>
): SecondDerivativeScenario {
  return (
    SECOND_DERIVATIVE_SCENARIOS.find((item) => item.id === id) ??
    SECOND_DERIVATIVE_SCENARIOS[0]
  );
}

/** 连续三期真实走势曲率 SVG，带虚线对照（假设二阶导为 0）。 */
function TrajectoryChart({
  evaluation,
}: {
  evaluation: SecondDerivativeEvaluation;
}) {
  const pts = useMemo(
    () => computeTrajectoryPoints(evaluation.prevMoM, evaluation.currMoM),
    [evaluation.prevMoM, evaluation.currMoM]
  );
  const seg1Y = Math.min(pts.y0, pts.y1) - 8;
  const seg2Y = Math.min(pts.y1, pts.y2) - 8;

  return (
    <div>
      <div className="glossary-stage-head">
        <strong>三期真实走势曲率</strong>
        <span>{evaluation.curveHint}</span>
      </div>
      <svg
        className="glossary-trajectory-svg"
        viewBox="0 0 360 156"
        role="img"
        aria-label={`连续三期走势：上期 ${formatSignedPercent(evaluation.prevMoM)}，本期 ${formatSignedPercent(evaluation.currMoM)}`}
      >
        <line
          x1="20"
          y1="78"
          x2="340"
          y2="78"
          stroke="#e2e5f1"
          strokeWidth="1"
          strokeDasharray="3 4"
        />
        <path
          d={`M 180 ${pts.y1} L 304 ${pts.y2Linear}`}
          fill="none"
          stroke="#cbd1e4"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        <path
          d={`M 56 ${pts.y0} L 180 ${pts.y1} L 304 ${pts.y2}`}
          fill="none"
          stroke={evaluation.strokeColor}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="56" cy={pts.y0} r="4" fill="#fff" stroke="#717691" strokeWidth="2" />
        <circle cx="180" cy={pts.y1} r="4.5" fill="#fff" stroke="#474c68" strokeWidth="2" />
        <circle
          cx="304"
          cy={pts.y2}
          r="6"
          fill={evaluation.strokeColor}
          stroke="#fff"
          strokeWidth="2.2"
        />
        <text x="56" y="144" textAnchor="middle" fontSize="11" fill="#717691">
          T−2
        </text>
        <text x="180" y="144" textAnchor="middle" fontSize="11" fill="#717691">
          上期 T−1
        </text>
        <text x="304" y="144" textAnchor="middle" fontSize="11" fontWeight="600" fill="#1f2140">
          本期 T
        </text>
        <text
          x="118"
          y={seg1Y}
          textAnchor="middle"
          fontSize="11"
          fontFamily="ui-monospace, monospace"
          fill="#717691"
        >
          {formatSignedPercent(evaluation.prevMoM)}
        </text>
        <text
          x="242"
          y={seg2Y}
          textAnchor="middle"
          fontSize="11.5"
          fontWeight="600"
          fontFamily="ui-monospace, monospace"
          fill={evaluation.strokeColor}
        >
          {formatSignedPercent(evaluation.currMoM)}
        </text>
      </svg>
    </div>
  );
}

/** 左侧滑杆与客观参考分实时读数区。 */
function ControlsAndReadout({
  prevMoM,
  currMoM,
  evaluation,
  onPrevChange,
  onCurrChange,
}: {
  prevMoM: number;
  currMoM: number;
  evaluation: SecondDerivativeEvaluation;
  onPrevChange: (val: number) => void;
  onCurrChange: (val: number) => void;
}) {
  return (
    <>
      <div className="glossary-controls">
        <div className="glossary-control-row">
          <div className="glossary-control-label">
            <label htmlFor="glossary-prev-mom">上期环比</label>
            <span className={`glossary-control-val ${signedClass(prevMoM)}`}>
              {formatSignedPercent(prevMoM)}
            </span>
          </div>
          <input
            id="glossary-prev-mom"
            className="glossary-range"
            type="range"
            min={-12}
            max={12}
            step={0.5}
            value={prevMoM}
            onChange={(event) => onPrevChange(Number(event.target.value))}
          />
        </div>
        <div className="glossary-control-row">
          <div className="glossary-control-label">
            <label htmlFor="glossary-curr-mom">本期环比（一阶导）</label>
            <span className={`glossary-control-val ${signedClass(currMoM)}`}>
              {formatSignedPercent(currMoM)}
            </span>
          </div>
          <input
            id="glossary-curr-mom"
            className="glossary-range"
            type="range"
            min={-12}
            max={12}
            step={0.5}
            value={currMoM}
            onChange={(event) => onCurrChange(Number(event.target.value))}
          />
        </div>
      </div>

      <div className="glossary-readout" aria-live="polite">
        <div className="glossary-score-numbers">
          <div className="glossary-score-cell">
            <span className="glossary-score-k">本期环比</span>
            <span className={`glossary-score-v ${signedClass(evaluation.currMoM)}`}>
              {formatSignedPercent(evaluation.currMoM)}
            </span>
          </div>
          <div className="glossary-score-cell">
            <span className="glossary-score-k">环比二阶导</span>
            <span
              className={`glossary-score-v ${secondClass(evaluation.secondDerivative)}`}
              data-testid="second-derivative-value"
            >
              {formatSignedPercent(evaluation.secondDerivative)}
            </span>
          </div>
          <div className="glossary-score-cell">
            <span className="glossary-score-k">客观参考分</span>
            <span
              className="glossary-score-v"
              style={{ color: evaluation.strokeColor }}
              data-testid="second-derivative-score"
            >
              {evaluation.score} 分
            </span>
          </div>
        </div>
        <p className="glossary-verdict">
          <strong>{evaluation.verdictTitle}</strong>：{evaluation.verdictBody}
        </p>
      </div>
    </>
  );
}

/** 右侧二维直角坐标相平面：四角简标，圆点在安全绘图区自由滑行。 */
function PhasePlane({
  evaluation,
  onSelectScenario,
}: {
  evaluation: SecondDerivativeEvaluation;
  onSelectScenario: (scenario: SecondDerivativeScenario) => void;
}) {
  const coords = useMemo(
    () =>
      computePhasePlaneCoords(evaluation.currMoM, evaluation.secondDerivative),
    [evaluation.currMoM, evaluation.secondDerivative]
  );

  return (
    <div className="glossary-instrument-right">
      <div className="glossary-stage-head">
        <strong>二维状态相平面</strong>
        <span>纵轴 = 环比（涨跌） · 横轴 = 二阶导（强弱）</span>
      </div>

      <div className="glossary-plane" role="group" aria-label="四象限坐标选择区">
        <div className="glossary-axis-x" />
        <div className="glossary-axis-y" />
        <span className="glossary-axis-tag is-top">环比 &gt; 0（上涨）</span>
        <span className="glossary-axis-tag is-bottom">环比 &lt; 0（下跌）</span>
        <span className="glossary-axis-tag is-left">二阶导 &lt; 0</span>
        <span className="glossary-axis-tag is-right">二阶导 &gt; 0</span>

        {QUADRANT_POSITIONS.map(({ id, posClass, rangeFirst }) => {
          const item = findScenario(id);
          const active = evaluation.quadrant === id;
          return (
            <button
              key={id}
              type="button"
              className={`glossary-quad-zone ${posClass}${active ? ' is-active' : ''}`}
              data-tone={item.tone}
              data-quadrant={id}
              aria-pressed={active}
              onClick={() => onSelectScenario(item)}
            >
              <div className="glossary-quad-corner">
                {rangeFirst ? (
                  <>
                    <span className="glossary-quad-range">{item.scoreRange}</span>
                    <h3 className="glossary-quad-title">{item.name}</h3>
                  </>
                ) : (
                  <>
                    <h3 className="glossary-quad-title">{item.name}</h3>
                    <span className="glossary-quad-range">{item.scoreRange}</span>
                  </>
                )}
              </div>
            </button>
          );
        })}

        <svg
          className="glossary-plane-overlay"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line
            x1={coords.xPct}
            y1={coords.yPct}
            x2={coords.xPct}
            y2={50}
            stroke={evaluation.strokeColor}
            strokeWidth="0.45"
            strokeDasharray="1.5 1.5"
            opacity="0.7"
          />
          <line
            x1={coords.xPct}
            y1={coords.yPct}
            x2={50}
            y2={coords.yPct}
            stroke={evaluation.strokeColor}
            strokeWidth="0.45"
            strokeDasharray="1.5 1.5"
            opacity="0.7"
          />
        </svg>
        <div
          className="glossary-live-dot"
          aria-hidden="true"
          style={{
            left: `${coords.xPct}%`,
            top: `${coords.yPct}%`,
            backgroundColor: evaluation.strokeColor,
          }}
        />
      </div>
    </div>
  );
}

/**
 * 环比二阶导交互实验台：联动三期曲率图、双滑杆、客观分数与二维四象限相平面。
 */
export function SecondDerivativeLab() {
  const [prevMoM, setPrevMoM] = useState<number>(-8);
  const [currMoM, setCurrMoM] = useState<number>(-3);

  const evaluation = useMemo(
    () => evaluateSecondDerivative(prevMoM, currMoM),
    [prevMoM, currMoM]
  );

  const selectScenario = (scenario: SecondDerivativeScenario): void => {
    setPrevMoM(scenario.prevMoM);
    setCurrMoM(scenario.currMoM);
  };

  return (
    <div className="glossary-instrument">
      <div className="glossary-scenario-bar" role="group" aria-label="典型场景预设">
        {SECOND_DERIVATIVE_SCENARIOS.map((item) => {
          const active = prevMoM === item.prevMoM && currMoM === item.currMoM;
          return (
            <button
              key={item.id}
              type="button"
              className={`glossary-scenario-tab${active ? ' is-active' : ''}`}
              aria-pressed={active}
              onClick={() => selectScenario(item)}
            >
              <span className="glossary-tab-name">{item.tabLabel}</span>
              <span className="glossary-tab-nums">{item.tabNums}</span>
            </button>
          );
        })}
      </div>

      <div className="glossary-instrument-body">
        <div className="glossary-instrument-left">
          <TrajectoryChart evaluation={evaluation} />
          <ControlsAndReadout
            prevMoM={prevMoM}
            currMoM={currMoM}
            evaluation={evaluation}
            onPrevChange={setPrevMoM}
            onCurrChange={setCurrMoM}
          />
        </div>

        <PhasePlane evaluation={evaluation} onSelectScenario={selectScenario} />
      </div>

      <div className="glossary-legend-strip">
        {LEGEND_ORDER.map((id) => {
          const item = findScenario(id);
          const active = evaluation.quadrant === id;
          return (
            <button
              key={id}
              type="button"
              className={`glossary-legend-col${active ? ' is-active' : ''}`}
              aria-pressed={active}
              onClick={() => selectScenario(item)}
            >
              <div className="glossary-legend-top">
                <span className="glossary-legend-title">{item.name}</span>
                <span className={`glossary-legend-score ${TONE_CLASS[item.tone]}`}>
                  {item.shortRange}
                </span>
              </div>
              <span className="glossary-legend-cond">{item.condition}</span>
              <p className="glossary-legend-desc">{item.description}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
