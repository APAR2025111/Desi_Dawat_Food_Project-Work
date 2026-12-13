import test from 'node:test';
import assert from 'node:assert/strict';
import { selfCheckPlanHtml } from './selfCheckPlan.js';
test('self-check printout selects one language for both pages',()=>{
 const en=selfCheckPlanHtml('2026-12','en');const fi=selfCheckPlanHtml('2026-12','fi');
 assert.match(en,/<html lang="en">/);assert.match(en,/Month: December 2026/);assert.match(en,/<th>Dishwasher run<\/th>/);assert.doesNotMatch(en,/Omavalvontasuunnitelma|Seurantalomake|Perinteinen/);
 assert.match(fi,/<html lang="fi">/);assert.match(fi,/Kuukausi: joulukuu 2026/);assert.match(fi,/<th>Astianpesukone käytetty<\/th>/);assert.doesNotMatch(fi,/Own-check plan|Reviewed by|Opening hours|Traditional Indian/);
 for(const html of [en,fi]){assert.equal((html.match(/class="self-check-page"/g)||[]).length,2);assert.equal((html.match(/<header /g)||[]).length,1);assert.equal((html.match(/<tr><td>/g)||[]).length,31);assert.match(html,/31\.12\.2026/);}
});
test('month dates respect leap years and invalid month is rejected',()=>{
 assert.equal((selfCheckPlanHtml('2028-02','fi').match(/<tr><td>/g)||[]).length,29);
 assert.equal((selfCheckPlanHtml('2027-02','en').match(/<tr><td>/g)||[]).length,28);
 assert.throws(()=>selfCheckPlanHtml('2026-13','fi'));
});

test('temperature limits include their boundary values in both languages', () => {
 for (const language of ['en', 'fi']) {
  const html = selfCheckPlanHtml('2026-12', language);
  assert.equal((html.match(/&le; /g) || []).length, 2);
  assert.doesNotMatch(html, /&lt; /);
 }
});
