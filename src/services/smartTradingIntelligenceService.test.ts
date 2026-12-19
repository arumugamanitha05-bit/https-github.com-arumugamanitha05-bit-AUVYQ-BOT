import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateEducationalSetup,
  filterSmartSkills,
  SMART_SKILL_DOMAINS,
  SMART_SKILLS_STORAGE_KEY,
  SMART_TRADING_SKILLS,
} from './smartTradingIntelligenceService';

const EXPECTED_60_TITLES = [
  // 01. Trading Skills
  'Reading Candlesticks',
  'Timeframes',
  'Market Structure',
  'Entries',
  'Stop Loss',
  'Take Profit',
  'Risk to Reward',
  'Journaling',
  'Discipline',
  'Patience',
  // 02. Liquidity Skills
  'Buyers vs Sellers',
  'Swing Highs and Lows',
  'Session Highs and Lows',
  'Equal Highs and Lows',
  'Trendline Liquidity',
  'Daily Highs and Lows',
  'New Week Opening Gap',
  'Liquidity as a Zone',
  'Liquidity Sweeps',
  'Liquidity is Like a Magnet',
  // 03. Managing Risk
  'Thinking in Lives',
  'Max Drawdown',
  'Risk per Trade',
  '1R Targets',
  'Stop Set Before You Click',
  'Position Sizing',
  'One Trade a Day',
  'Partials and Break Even',
  'Never Moving Your Stop',
  'Knowing When to Stop for the Day',
  // 04. Backtesting
  'Bar Replay',
  'One Setup Only',
  'One Session Only',
  'A 30-minute Warm-up',
  'Screenshotting Every Trade',
  'Tracking Your R',
  'Replaying Real Trading Days',
  'Journaling Your Lessons',
  'A Big Enough Sample Size',
  'Knowing When to Stop Backtesting',
  // 05. Trading 30 Minutes a Day
  'One Market',
  'One Session',
  'One Setup',
  'Levels Marked Before the Open',
  'Sitting on Your Hands',
  'Knowing When Not to Trade',
  'One Trade, Then Done',
  'Taking an L and Closing the Laptop',
  'Asking "Did I Follow My Rules?"',
  'Consistency Over Intensity',
  // 06. Keeping a Funded Account
  'Building a Buffer',
  'Farming Base Hits',
  'Payout Rules',
  'Winning Days of a Minimum Size',
  'Stopping After One Win',
  'Lower Risk Once Funded',
  'Protecting Your Drawdown',
  'Planning Around the Rules',
  'Never Trading It Like Your Own Account',
  'Patience',
];

describe('smartTradingIntelligenceService', () => {
  it('contains exact 6 Categories x 10 Skills = 60 Skills matching the syllabus', () => {
    assert.equal(SMART_SKILL_DOMAINS.length, 6);
    assert.equal(SMART_TRADING_SKILLS.length, 60);

    const ids = new Set(SMART_TRADING_SKILLS.map((s) => s.id));
    assert.equal(ids.size, 60);

    SMART_SKILL_DOMAINS.forEach((dom) => {
      const count = SMART_TRADING_SKILLS.filter((s) => s.domain === dom.id).length;
      assert.equal(count, 10, `Domain ${dom.id} should contain 10 skills`);
    });

    SMART_TRADING_SKILLS.forEach((s, idx) => {
      assert.equal(s.number, idx + 1);
      assert.equal(s.title.en, EXPECTED_60_TITLES[idx]);
      assert.ok(s.title.ta.length > 0);
      assert.ok(s.explanation.en.length > 20);
      assert.ok(s.explanation.ta.length > 20);
      assert.ok(s.example.en.length > 20);
      assert.ok(s.example.ta.length > 20);
      assert.ok(s.diagramCaption.en.length > 5);
      assert.ok(s.paperSeparationNote.en.length > 10);
      assert.ok(s.formulaOrCheck.length > 5);
      assert.ok(s.commonMistake.en.length > 10);
    });
  });

  it('uses an isolated localStorage key that never collides with existing keys', () => {
    const existingKeys = new Set([
      'auvyq_education_progress_v1',
      'auvyq_academy_uploads_v1',
      'auvyq_academy_tutor_chat_v1',
      'auvyq_academy_checklist_v1',
      'auvyq_bots_v1',
      'auvyq_orders_v1',
      'auvyq_profile_v1',
    ]);
    assert.equal(SMART_SKILLS_STORAGE_KEY, 'auvyq_academy_smart_skills_v1');
    assert.equal(existingKeys.has(SMART_SKILLS_STORAGE_KEY), false);
  });

  it('keeps Spot Paper and Futures Paper separated in the read-only evaluator', () => {
    const spotShort = evaluateEducationalSetup({
      track: 'SPOT_PAPER',
      regime: 'TRENDING_DOWN',
      direction: 'SHORT',
      higherTimeframeAligned: true,
      riskPercent: 1.0,
      rewardToRisk: 2.0,
      stopLossDefined: true,
      hasMacroNewsWithin30m: false,
      consecutiveLossesToday: 0,
      spreadAndFeeVerified: true,
    });
    assert.equal(spotShort.verdict, 'NO_TRADE_STAND_DOWN');
    assert.ok(spotShort.checks.some((c) => c.id === 'spot_short_block' && c.status === 'BLOCK'));

    const futuresShort = evaluateEducationalSetup({
      track: 'FUTURES_PAPER',
      regime: 'TRENDING_DOWN',
      direction: 'SHORT',
      higherTimeframeAligned: true,
      riskPercent: 0.5,
      rewardToRisk: 2.0,
      stopLossDefined: true,
      hasMacroNewsWithin30m: false,
      consecutiveLossesToday: 0,
      spreadAndFeeVerified: true,
    });
    assert.equal(futuresShort.verdict, 'READY_FOR_PAPER_STUDY');
    assert.equal(futuresShort.score, 100);
  });

  it('filters across titles, numbers, explanations, and examples', () => {
    const nwog = filterSmartSkills(SMART_TRADING_SKILLS, { query: 'New Week Opening Gap' });
    assert.equal(nwog.length, 1);
    assert.equal(nwog[0].number, 17);

    const fundedSkills = filterSmartSkills(SMART_TRADING_SKILLS, { domain: 'FUNDED_ACCOUNT' });
    assert.equal(fundedSkills.length, 10);
    assert.equal(fundedSkills[0].number, 51);
    assert.equal(fundedSkills[9].number, 60);
  });
});
