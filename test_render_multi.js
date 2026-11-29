const { renderDashboardImage, getBrowser } = require('./renderer');
const fs = require('fs');
const path = require('path');

async function testAll() {
  const artifactsDir = 'C:\\Users\\vidu2\\.gemini\\antigravity\\brain\\7129b91d-528e-4045-95e8-2d57a990a281';

  console.log('1. Rendering Galatura Oya (Ayagama) in Sinhala...');
  const t0 = Date.now();
  const bufSi = await renderDashboardImage('Galathura Oya (Ayagama)', 'si');
  const pathSi = path.join(artifactsDir, 'dashboard_ayagama_si.png');
  fs.writeFileSync(pathSi, bufSi);
  console.log(`   Saved to ${pathSi} (${bufSi.length} bytes in ${Date.now() - t0}ms)`);

  console.log('2. Rendering Kalu Ganga (Ratnapura) in English...');
  const t1 = Date.now();
  const bufEn = await renderDashboardImage('Kalu Ganga (Ratnapura)', 'en');
  const pathEn = path.join(artifactsDir, 'dashboard_ratnapura_en.png');
  fs.writeFileSync(pathEn, bufEn);
  console.log(`   Saved to ${pathEn} (${bufEn.length} bytes in ${Date.now() - t1}ms)`);

  const browser = await getBrowser();
  await browser.close();
  console.log('✅ Testing complete!');
}

testAll().catch(err => {
  console.error('Error during test:', err);
  process.exit(1);
});
