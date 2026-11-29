const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');

async function testRender() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const htmlPath = path.join(__dirname, 'template.html');
  const outputPath = path.join(__dirname, 'test_16_9_rendered.png');

  console.log('Launching Chrome via puppeteer-core...');
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-gpu',
      '--hide-scrollbars',
      '--window-size=1280,720'
    ]
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 2 });
  await page.goto('file:///' + htmlPath.replace(/\\/g, '/'), { waitUntil: 'networkidle0' });

  await page.screenshot({
    path: outputPath,
    type: 'png',
    clip: { x: 0, y: 0, width: 1280, height: 720 }
  });

  await browser.close();
  console.log('✅ 16:9 Screenshot saved to:', outputPath, 'Size:', fs.statSync(outputPath).size);
}

testRender().catch(err => console.error('Error rendering:', err));
