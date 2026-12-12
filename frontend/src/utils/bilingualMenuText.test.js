import test from 'node:test';
import assert from 'node:assert/strict';
import { getLocalizedMenuLines as select } from './bilingualMenuText.js';
import { translateUiText as ui } from './uiTranslation.js';
test('selects English and Finnish saved dish names in either order', () => {
 for (const pair of ['Chole | Kikhernecurry','Kikhernecurry | Chole','Chole / Kikhernecurry','Chole\nKikhernecurry']) {
  assert.deepEqual(select(pair,'en'),['Chole']);
  assert.deepEqual(select(pair,'fi'),['Kikhernecurry']);
 }
});
test('preserves internal slashes in drinks and untranslated names', () => {
 const en='Diet Soft Drinks (Coke/Pepsi/Jaffa)';
 const fi='Sokerittomat virvoitusjuomat (Coke/Pepsi/Jaffa)';
 assert.deepEqual(select(`${en} | ${fi}`,'en'),[en]);
 assert.deepEqual(select(en,'en'),[en]);
 assert.deepEqual(select('Paneer Tikka Masala','fi'),['Paneer Tikka Masala']);
});
test('switches admin headings and leaves non-text form data intact', () => {
 assert.equal(ui('Inventory Management / Varastonhallinta','en'),'Inventory Management');
 assert.equal(ui('Inventory Management / Varastonhallinta','fi'),'Varastonhallinta');
 assert.equal(ui('Customer Management','fi'),'Asiakkaiden hallinta');
 assert.equal(ui('Download','fi'),'Lataa');
 assert.equal(ui(12,'fi'),12);
 const data={name:'Chole'}; assert.equal(ui(data,'fi'),data);
});
