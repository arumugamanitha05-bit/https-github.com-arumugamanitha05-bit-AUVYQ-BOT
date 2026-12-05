import test from 'node:test';
import assert from 'node:assert/strict';
import { t, translations, Language } from './languageService';

test('languageService resolves English keys correctly', () => {
  assert.equal(t('home', 'en'), 'Home');
  assert.equal(t('bots', 'en'), 'Bots');
  assert.equal(t('createStrategyBot', 'en'), 'Create Strategy Bot');
});

test('languageService resolves Tamil keys correctly', () => {
  assert.equal(t('home', 'ta'), 'முகப்பு');
  assert.equal(t('bots', 'ta'), 'பாட் டிரேடிங்');
  assert.equal(t('createStrategyBot', 'ta'), 'புதிய பாட் உருவாக்குக');
});

test('languageService resolves Sinhala keys correctly', () => {
  assert.equal(t('home', 'si'), 'මුල් පිටුව');
  assert.equal(t('bots', 'si'), 'බොට් ට්‍රේඩින්');
  assert.equal(t('createStrategyBot', 'si'), 'නව බොට් එකක් සාදන්න');
});

test('languageService interpolates dynamic parameters', () => {
  const resultEn = t('acrossActiveBots', 'en', { count: 4 });
  assert.equal(resultEn, 'Across 4 Active Bots');

  const resultTa = t('acrossActiveBots', 'ta', { count: 4 });
  assert.equal(resultTa, '4 செயலில் உள்ள பாட்கள்');

  const resultSi = t('acrossActiveBots', 'si', { count: 4 });
  assert.equal(resultSi, 'සක්‍රීය බොට්ස් 4 තුළ');
});

test('languageService resolves referral registration rule in English by default and switches to Tamil/Sinhala', () => {
  assert.equal(t('registrationRuleTitle', 'en'), 'Important Registration Rule');
  assert.match(t('registrationRuleDesc', 'en'), /^Points are NOT earned/);
  assert.equal(t('registrationRuleTitle', 'ta'), 'முக்கிய பதிவு விதிமுறை');
  assert.match(t('registrationRuleDesc', 'ta'), /பகிர்வதால் மட்டும் Points கிடைக்காது/);
  assert.equal(t('registrationRuleTitle', 'si'), 'වැදගත් ලියාපදිංචි කිරීමේ නීතිය');
  assert.match(t('registrationRuleDesc', 'si'), /බෙදාගැනීමෙන් පමණක් Points නොලැබේ/);
});

