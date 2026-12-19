import React from 'react';
import { SmartSkillDiagramType } from '../../services/smartTradingIntelligenceService';

interface SkillDiagramSvgProps {
  type: SmartSkillDiagramType;
  compact?: boolean;
  title?: string;
}

export const SkillDiagramSvg: React.FC<SkillDiagramSvgProps> = ({
  type,
  compact = false,
  title = 'Trading Skill Diagram',
}) => {
  const heightClass = compact ? 'h-32' : 'h-60 sm:h-64';

  const renderGraphic = () => {
    switch (type) {
      case 'CANDLE_ANATOMY':
        return (
          <g>
            {/* Bullish rejection hammer */}
            <line x1="120" y1="28" x2="120" y2="152" stroke="#10b981" strokeWidth="3" />
            <rect x="98" y="46" width="44" height="44" rx="3" fill="#10b981" />
            {/* Labels */}
            <line x1="146" y1="28" x2="205" y2="28" stroke="#64748b" strokeDasharray="3 3" />
            <text x="210" y="32" fill="#cbd5e1" fontSize="10" fontFamily="monospace">HIGH (Upper Wick)</text>
            <line x1="146" y1="46" x2="205" y2="46" stroke="#10b981" strokeDasharray="3 3" />
            <text x="210" y="50" fill="#34d399" fontSize="10" fontFamily="monospace">CLOSE (Buyers Won)</text>
            <line x1="146" y1="90" x2="205" y2="90" stroke="#94a3b8" strokeDasharray="3 3" />
            <text x="210" y="94" fill="#e2e8f0" fontSize="10" fontFamily="monospace">OPEN (Body Base)</text>
            <line x1="124" y1="148" x2="205" y2="148" stroke="#22d3ee" strokeDasharray="3 3" />
            <text x="210" y="152" fill="#22d3ee" fontSize="10" fontFamily="monospace">LOW (Long Rejection Wick)</text>
            {/* Bearish compare */}
            <line x1="42" y1="36" x2="42" y2="144" stroke="#f43f5e" strokeWidth="2.5" />
            <rect x="30" y="56" width="24" height="62" rx="2" fill="#f43f5e" />
            <text x="42" y="166" textAnchor="middle" fill="#fb7185" fontSize="9" fontFamily="monospace">BEAR</text>
            <text x="120" y="166" textAnchor="middle" fill="#34d399" fontSize="9" fontFamily="monospace">REJECTION</text>
          </g>
        );

      case 'MTF_ALIGNMENT':
      case 'ONE_SESSION_WINDOW':
        return (
          <g>
            <rect x="24" y="24" width="112" height="128" rx="6" fill="#0f172a" stroke="#22d3ee" strokeOpacity="0.6" />
            <text x="80" y="44" textAnchor="middle" fill="#22d3ee" fontSize="10" fontWeight="bold" fontFamily="monospace">4H / 1D BIAS</text>
            <polyline points="38,125 65,98 85,108 118,62" fill="none" stroke="#10b981" strokeWidth="3" />
            <text x="80" y="142" textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="monospace">BULLISH MAP</text>

            <path d="M142 88 L164 88" stroke="#64748b" strokeWidth="2" markerEnd="url(#arrow)" />
            <rect x="170" y="24" width="112" height="128" rx="6" fill="#0f172a" stroke="#a855f7" strokeOpacity="0.5" />
            <text x="226" y="44" textAnchor="middle" fill="#c084fc" fontSize="10" fontWeight="bold" fontFamily="monospace">1H KEY ZONE</text>
            <rect x="184" y="96" width="84" height="22" fill="#10b981" fillOpacity="0.2" stroke="#10b981" strokeDasharray="3 3" />
            <polyline points="184,68 208,90 226,108 256,74" fill="none" stroke="#cbd5e1" strokeWidth="2.5" />
            <text x="226" y="142" textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="monospace">DEMAND LEVEL</text>

            <path d="M288 88 L310 88" stroke="#64748b" strokeWidth="2" />
            <rect x="316" y="24" width="120" height="128" rx="6" fill="#0f172a" stroke="#10b981" strokeOpacity="0.7" />
            <text x="376" y="44" textAnchor="middle" fill="#34d399" fontSize="10" fontWeight="bold" fontFamily="monospace">5m ENTRY</text>
            <polyline points="330,86 350,118 370,104 395,62 420,50" fill="none" stroke="#10b981" strokeWidth="3" />
            <circle cx="370" cy="104" r="5" fill="#22d3ee" />
            <text x="376" y="142" textAnchor="middle" fill="#34d399" fontSize="9" fontFamily="monospace">TIGHT TRIGGER</text>
          </g>
        );

      case 'MARKET_STRUCTURE':
        return (
          <g>
            <polyline
              points="28,136 86,78 130,112 206,46 254,84 336,30 375,70 424,96"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.8"
            />
            <line x1="86" y1="78" x2="215" y2="78" stroke="#10b981" strokeDasharray="4 4" />
            <text x="155" y="72" fill="#10b981" fontSize="9" fontFamily="monospace">BOS (Body Close)</text>
            <line x1="254" y1="84" x2="415" y2="84" stroke="#f43f5e" strokeDasharray="4 4" />
            <text x="330" y="102" fill="#fb7185" fontSize="9" fontFamily="monospace">CHoCH (HL Broken)</text>
            <circle cx="86" cy="78" r="4" fill="#10b981" />
            <text x="86" y="68" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontFamily="monospace">HH</text>
            <circle cx="130" cy="112" r="4" fill="#22d3ee" />
            <text x="130" y="126" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontFamily="monospace">HL</text>
            <circle cx="206" cy="46" r="4" fill="#10b981" />
            <text x="206" y="37" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontFamily="monospace">HH</text>
            <circle cx="254" cy="84" r="4" fill="#22d3ee" />
            <text x="254" y="98" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontFamily="monospace">HL</text>
          </g>
        );

      case 'ENTRY_RETEST':
      case 'STOP_LOSS_ZONE':
      case 'STOP_BEFORE_CLICK':
      case 'NEVER_MOVE_STOP':
        return (
          <g>
            {/* Key Resistance flipped support */}
            <rect x="30" y="88" width="400" height="18" fill="#22d3ee" fillOpacity="0.14" stroke="#22d3ee" strokeOpacity="0.45" />
            <text x="42" y="100" fill="#67e8f9" fontSize="9" fontFamily="monospace">PRE-MARKED S/R ZONE</text>
            {/* Price breaking & retesting */}
            <polyline points="35,146 95,112 135,134 185,58 232,96 298,42 405,28" fill="none" stroke="#10b981" strokeWidth="3" />
            <circle cx="232" cy="96" r="6" fill="#22d3ee" stroke="#020617" strokeWidth="2" />
            <text x="232" y="119" textAnchor="middle" fill="#22d3ee" fontSize="9" fontWeight="bold" fontFamily="monospace">CONFIRMED ENTRY</text>
            {/* Hard Stop Loss */}
            <line x1="170" y1="138" x2="425" y2="138" stroke="#f43f5e" strokeWidth="2" strokeDasharray="5 4" />
            <text x="300" y="152" fill="#fb7185" fontSize="10" fontWeight="bold" fontFamily="monospace">FIXED STOP LOSS (NEVER MOVE DOWN)</text>
            {/* Target */}
            <line x1="250" y1="30" x2="425" y2="30" stroke="#10b981" strokeDasharray="4 4" />
            <text x="330" y="23" fill="#34d399" fontSize="9" fontFamily="monospace">TARGET (+2R)</text>
          </g>
        );

      case 'TAKE_PROFIT_LADDER':
      case 'ONE_R_TARGETS':
      case 'PARTIALS_BREAKEVEN':
      case 'RISK_REWARD_SCALE':
        return (
          <g>
            {/* Risk box (-1R) */}
            <rect x="44" y="114" width="120" height="36" fill="#f43f5e" fillOpacity="0.22" stroke="#f43f5e" />
            <text x="104" y="136" textAnchor="middle" fill="#fda4af" fontSize="10" fontWeight="bold" fontFamily="monospace">-1R RISK</text>
            {/* Reward box (+2R / +3R) */}
            <rect x="44" y="24" width="120" height="90" fill="#10b981" fillOpacity="0.2" stroke="#10b981" />
            <text x="104" y="50" textAnchor="middle" fill="#6ee7b7" fontSize="10" fontWeight="bold" fontFamily="monospace">+2R to +3R</text>
            <text x="104" y="88" textAnchor="middle" fill="#34d399" fontSize="9" fontFamily="monospace">+1R PARTIAL LOCK</text>
            {/* Trajectory */}
            <polyline points="184,114 235,84 260,92 315,52 342,60 415,24" fill="none" stroke="#38bdf8" strokeWidth="3" />
            <line x1="180" y1="114" x2="430" y2="114" stroke="#cbd5e1" strokeDasharray="4 3" />
            <text x="355" y="127" fill="#cbd5e1" fontSize="9" fontFamily="monospace">SL → BREAK EVEN</text>
            <line x1="210" y1="84" x2="430" y2="84" stroke="#22d3ee" strokeDasharray="4 3" />
            <text x="345" y="79" fill="#22d3ee" fontSize="9" fontFamily="monospace">TP1 (+1R · Close 40%)</text>
            <line x1="290" y1="30" x2="430" y2="30" stroke="#10b981" strokeDasharray="4 3" />
            <text x="345" y="22" fill="#34d399" fontSize="9" fontFamily="monospace">TP2 (+2R / +3R)</text>
          </g>
        );

      case 'BUYERS_VS_SELLERS':
      case 'SWING_HIGHS_LOWS':
      case 'EQUAL_HL_SWEEP':
      case 'LIQUIDITY_ZONE':
      case 'LIQUIDITY_SWEEP_RECLAIM':
      case 'LIQUIDITY_MAGNET':
        return (
          <g>
            {/* Overhead BSL magnet */}
            <rect x="40" y="24" width="380" height="16" fill="#10b981" fillOpacity="0.16" stroke="#10b981" strokeDasharray="4 3" />
            <text x="230" y="36" textAnchor="middle" fill="#34d399" fontSize="9" fontWeight="bold" fontFamily="monospace">OVERHEAD EQUAL HIGHS (BSL MAGNET)</text>
            {/* Equal Lows Line */}
            <rect x="40" y="114" width="380" height="16" fill="#f43f5e" fillOpacity="0.16" stroke="#f43f5e" strokeDasharray="4 3" />
            <text x="150" y="126" textAnchor="middle" fill="#fda4af" fontSize="9" fontFamily="monospace">EQUAL LOWS / SSL ZONE</text>
            {/* Price Sweep Wick & Rally */}
            <polyline points="46,72 95,114 140,76 185,114 235,146 270,104 335,62 405,34" fill="none" stroke="#38bdf8" strokeWidth="3" />
            <circle cx="235" cy="146" r="5" fill="#f59e0b" />
            <text x="235" y="162" textAnchor="middle" fill="#fbbf24" fontSize="9" fontWeight="bold" fontFamily="monospace">LIQUIDITY SWEEP (STOPS HIT)</text>
            <circle cx="270" cy="104" r="5" fill="#10b981" />
            <text x="325" y="102" fill="#34d399" fontSize="9" fontWeight="bold" fontFamily="monospace">RECLAIM ENTRY</text>
          </g>
        );

      case 'TRENDLINE_LIQUIDITY':
        return (
          <g>
            <line x1="40" y1="138" x2="290" y2="54" stroke="#f59e0b" strokeWidth="2" strokeDasharray="4 3" />
            <polyline points="42,135 88,92 112,114 158,68 182,90 230,48 258,136 335,96 410,44" fill="none" stroke="#38bdf8" strokeWidth="2.8" />
            <circle cx="112" cy="114" r="4" fill="#fb7185" />
            <circle cx="182" cy="90" r="4" fill="#fb7185" />
            <text x="135" y="138" fill="#fbbf24" fontSize="9" fontFamily="monospace">Retail Stops Below Trendline</text>
            <circle cx="258" cy="136" r="5.5" fill="#f43f5e" />
            <text x="266" y="154" fill="#fda4af" fontSize="9" fontWeight="bold" fontFamily="monospace">SWEEP INTO DEMAND</text>
          </g>
        );

      case 'SESSION_LEVELS':
      case 'DAILY_HL_LEVELS':
      case 'LEVELS_BEFORE_OPEN':
        return (
          <g>
            <rect x="36" y="42" width="145" height="92" fill="#64748b" fillOpacity="0.14" stroke="#94a3b8" strokeDasharray="3 3" />
            <text x="108" y="60" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontFamily="monospace">ASIA / PRIOR DAY</text>
            <line x1="36" y1="42" x2="425" y2="42" stroke="#10b981" strokeDasharray="5 4" />
            <text x="340" y="36" fill="#34d399" fontSize="9" fontWeight="bold" fontFamily="monospace">PDH / SESSION HIGH</text>
            <line x1="36" y1="134" x2="425" y2="134" stroke="#f43f5e" strokeDasharray="5 4" />
            <text x="340" y="148" fill="#fb7185" fontSize="9" fontWeight="bold" fontFamily="monospace">PDL / SESSION LOW</text>
            <polyline points="48,96 86,62 126,118 168,84 218,144 252,122 330,68 402,44" fill="none" stroke="#38bdf8" strokeWidth="2.8" />
            <circle cx="218" cy="144" r="5" fill="#f59e0b" />
            <text x="218" y="162" textAnchor="middle" fill="#fbbf24" fontSize="9" fontFamily="monospace">LONDON SWEEP PDL</text>
          </g>
        );

      case 'NWOG_GAP':
        return (
          <g>
            <polyline points="35,126 85,104 128,118" fill="none" stroke="#94a3b8" strokeWidth="2.8" />
            <text x="80" y="140" textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="monospace">FRI CLOSE</text>
            <rect x="132" y="54" width="286" height="64" fill="#22d3ee" fillOpacity="0.14" stroke="#22d3ee" strokeDasharray="4 4" />
            <line x1="132" y1="86" x2="418" y2="86" stroke="#a855f7" strokeDasharray="3 3" />
            <text x="280" y="79" textAnchor="middle" fill="#c084fc" fontSize="9" fontWeight="bold" fontFamily="monospace">NWOG 50% MAGNET ZONE</text>
            <polyline points="172,50 225,38 275,86 340,56 410,34" fill="none" stroke="#10b981" strokeWidth="3" />
            <text x="172" y="34" fill="#34d399" fontSize="9" fontFamily="monospace">SUN OPEN</text>
          </g>
        );

      case 'THINKING_IN_LIVES':
      case 'LOWER_RISK_FUNDED':
      case 'RISK_PER_TRADE':
        return (
          <g>
            <text x="28" y="42" fill="#34d399" fontSize="10" fontWeight="bold" fontFamily="monospace">1% RISK = 100 LIVES (SAFE)</text>
            <rect x="28" y="50" width="390" height="22" rx="4" fill="#0f172a" stroke="#10b981" />
            <rect x="30" y="52" width="350" height="18" rx="3" fill="#10b981" fillOpacity="0.6" />
            <text x="220" y="65" textAnchor="middle" fill="#ffffff" fontSize="9" fontFamily="monospace">Survives 7-Loss Streak Calmly (-7%)</text>

            <text x="28" y="102" fill="#fb7185" fontSize="10" fontWeight="bold" fontFamily="monospace">20% RISK = 5 LIVES (BLOWN FAST)</text>
            <rect x="28" y="110" width="390" height="22" rx="4" fill="#0f172a" stroke="#f43f5e" />
            <rect x="30" y="112" width="76" height="18" rx="3" fill="#f43f5e" fillOpacity="0.7" />
            <text x="230" y="125" textAnchor="middle" fill="#fda4af" fontSize="9" fontFamily="monospace">5 Bad Trades = -100% Account Gone</text>
          </g>
        );

      case 'MAX_DRAWDOWN_SHIELD':
      case 'FUNDED_BUFFER':
      case 'PROTECT_DRAWDOWN':
        return (
          <g>
            <line x1="36" y1="138" x2="424" y2="138" stroke="#f43f5e" strokeWidth="2.5" />
            <text x="230" y="154" textAnchor="middle" fill="#fb7185" fontSize="9.5" fontWeight="bold" fontFamily="monospace">HARD DRAWDOWN FLOOR (PROTECT AT ALL COSTS)</text>
            <line x1="36" y1="98" x2="424" y2="98" stroke="#94a3b8" strokeDasharray="4 4" />
            <text x="48" y="92" fill="#cbd5e1" fontSize="9" fontFamily="monospace">START BALANCE</text>
            <rect x="36" y="42" width="388" height="56" fill="#10b981" fillOpacity="0.14" />
            <polyline points="42,98 95,82 140,88 205,62 260,68 330,46 410,36" fill="none" stroke="#10b981" strokeWidth="3" />
            <text x="295" y="34" fill="#34d399" fontSize="9.5" fontWeight="bold" fontFamily="monospace">+3% to +5% BUFFER CUSHION</text>
          </g>
        );

      case 'POSITION_SIZING':
        return (
          <g>
            <rect x="28" y="28" width="184" height="118" rx="8" fill="#0f172a" stroke="#22d3ee" strokeOpacity="0.55" />
            <text x="120" y="50" textAnchor="middle" fill="#22d3ee" fontSize="10" fontWeight="bold" fontFamily="monospace">TIGHT 2% STOP</text>
            <text x="120" y="78" textAnchor="middle" fill="#ffffff" fontSize="15" fontWeight="bold" fontFamily="monospace">$1,000 SIZE</text>
            <text x="120" y="102" textAnchor="middle" fill="#34d399" fontSize="10" fontFamily="monospace">Risk = Strictly $20 (1%)</text>
            <text x="120" y="126" textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="monospace">$20 / 0.02 = $1,000</text>

            <rect x="238" y="28" width="184" height="118" rx="8" fill="#0f172a" stroke="#a855f7" strokeOpacity="0.55" />
            <text x="330" y="50" textAnchor="middle" fill="#c084fc" fontSize="10" fontWeight="bold" fontFamily="monospace">WIDE 4% STOP</text>
            <text x="330" y="78" textAnchor="middle" fill="#ffffff" fontSize="15" fontWeight="bold" fontFamily="monospace">$500 SIZE</text>
            <text x="330" y="102" textAnchor="middle" fill="#34d399" fontSize="10" fontFamily="monospace">Risk = Strictly $20 (1%)</text>
            <text x="330" y="126" textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="monospace">$20 / 0.04 = $500</text>
          </g>
        );

      case 'BAR_REPLAY':
      case 'REPLAY_REAL_DAYS':
        return (
          <g>
            <polyline points="35,122 65,98 95,112 130,82 165,94 205,64" fill="none" stroke="#10b981" strokeWidth="3" />
            <rect x="220" y="26" width="205" height="122" rx="6" fill="#0f172a" stroke="#475569" strokeDasharray="4 4" />
            <text x="322" y="84" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="bold" fontFamily="monospace">HIDDEN FUTURE BARS</text>
            <text x="322" y="104" textAnchor="middle" fill="#22d3ee" fontSize="9" fontFamily="monospace">Step +1 Bar Without Peeking</text>
            <line x1="220" y1="22" x2="220" y2="152" stroke="#22d3ee" strokeWidth="2" />
          </g>
        );

      case 'TRACKING_R_EQUITY':
      case 'SAMPLE_SIZE_CURVE':
      case 'CONSISTENCY_COMPOUND':
      case 'FARMING_BASE_HITS':
        return (
          <g>
            <line x1="36" y1="130" x2="424" y2="130" stroke="#475569" />
            <line x1="36" y1="24" x2="36" y2="130" stroke="#475569" />
            <polyline
              points="36,120 75,128 115,108 155,114 195,88 235,95 275,70 315,74 360,48 415,28"
              fill="none"
              stroke="#10b981"
              strokeWidth="3"
            />
            <rect x="48" y="34" width="90" height="84" fill="#f59e0b" fillOpacity="0.1" stroke="#f59e0b" strokeOpacity="0.35" strokeDasharray="3 3" />
            <text x="93" y="48" textAnchor="middle" fill="#fbbf24" fontSize="8.5" fontFamily="monospace">1-10 NOISE</text>
            <text x="295" y="42" fill="#34d399" fontSize="10" fontWeight="bold" fontFamily="monospace">50-100 SAMPLES (+18R EDGE)</text>
          </g>
        );

      case 'THIRTY_MIN_FLOW':
      case 'WARMUP_ROUTINE':
      case 'ONE_AND_DONE':
      case 'ONE_TRADE_DAY':
      case 'STOP_FOR_DAY':
      case 'TAKE_L_CLOSE':
      case 'STOP_BACKTESTING':
      case 'SITTING_ON_HANDS':
      case 'KNOW_NO_TRADE':
      case 'DISCIPLINE_GATE':
      case 'PATIENCE_WAIT':
      case 'ONE_SETUP_FILTER':
        return (
          <g>
            {[
              { x: 24, step: '01', title: '0-5 MIN', sub: 'Mark Levels', col: '#22d3ee' },
              { x: 128, step: '02', title: '5-20 MIN', sub: 'Wait Calmly', col: '#a855f7' },
              { x: 232, step: '03', title: '1 SETUP', sub: 'SL + 1R Plan', col: '#10b981' },
              { x: 336, step: '04', title: 'DONE', sub: 'Journal & Exit', col: '#f59e0b' },
            ].map((b, idx) => (
              <g key={b.step}>
                <rect x={b.x} y="38" width="94" height="92" rx="8" fill="#0f172a" stroke={b.col} strokeOpacity="0.65" />
                <text x={b.x + 47} y="60" textAnchor="middle" fill={b.col} fontSize="10" fontWeight="bold" fontFamily="monospace">{b.step}</text>
                <text x={b.x + 47} y="82" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="bold" fontFamily="monospace">{b.title}</text>
                <text x={b.x + 47} y="104" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontFamily="monospace">{b.sub}</text>
                {idx < 3 && (
                  <line x1={b.x + 94} y1="84" x2={b.x + 104} y2="84" stroke="#64748b" strokeWidth="2" />
                )}
              </g>
            ))}
          </g>
        );

      case 'JOURNAL_LOOP':
      case 'SCREENSHOT_AUDIT':
      case 'JOURNAL_LESSONS':
      case 'DID_I_FOLLOW_RULES':
      case 'PAYOUT_RULES':
      case 'MIN_WIN_DAYS':
      case 'PLAN_AROUND_RULES':
      case 'NOT_YOUR_ACCOUNT':
      default:
        return (
          <g>
            <rect x="28" y="26" width="184" height="56" rx="6" fill="#10b981" fillOpacity="0.16" stroke="#10b981" />
            <text x="120" y="49" textAnchor="middle" fill="#34d399" fontSize="9.5" fontWeight="bold" fontFamily="monospace">RULES FOLLOWED + WIN</text>
            <text x="120" y="67" textAnchor="middle" fill="#e2e8f0" fontSize="9" fontFamily="monospace">A+ Ideal Execution</text>

            <rect x="236" y="26" width="184" height="56" rx="6" fill="#22d3ee" fillOpacity="0.14" stroke="#22d3ee" />
            <text x="328" y="49" textAnchor="middle" fill="#22d3ee" fontSize="9.5" fontWeight="bold" fontFamily="monospace">RULES FOLLOWED + LOSS</text>
            <text x="328" y="67" textAnchor="middle" fill="#e2e8f0" fontSize="9" fontFamily="monospace">Clean -1R · Good Process</text>

            <rect x="28" y="96" width="184" height="56" rx="6" fill="#f59e0b" fillOpacity="0.14" stroke="#f59e0b" />
            <text x="120" y="119" textAnchor="middle" fill="#fbbf24" fontSize="9.5" fontWeight="bold" fontFamily="monospace">BROKE RULES + WIN</text>
            <text x="120" y="137" textAnchor="middle" fill="#fde68a" fontSize="9" fontFamily="monospace">Dangerous Lucky Habit</text>

            <rect x="236" y="96" width="184" height="56" rx="6" fill="#f43f5e" fillOpacity="0.16" stroke="#f43f5e" />
            <text x="328" y="119" textAnchor="middle" fill="#fb7185" fontSize="9.5" fontWeight="bold" fontFamily="monospace">BROKE RULES + LOSS</text>
            <text x="328" y="137" textAnchor="middle" fill="#fda4af" fontSize="9" fontFamily="monospace">Fix Process Immediately</text>
          </g>
        );
    }
  };

  return (
    <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 overflow-hidden">
      <svg
        viewBox="0 0 450 172"
        className={`w-full ${heightClass} select-none`}
        role="img"
        aria-label={title}
      >
        <defs>
          <pattern id="skillGrid" width="30" height="30" patternUnits="userSpaceOnUse">
            <path d="M 30 0 L 0 0 0 30" fill="none" stroke="rgba(148,163,184,0.06)" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="450" height="172" fill="url(#skillGrid)" />
        {renderGraphic()}
      </svg>
    </div>
  );
};
