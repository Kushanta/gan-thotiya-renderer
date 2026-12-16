const apiKey = process.env.RENDER_API_KEY;
const serviceId = process.env.RENDER_SERVICE_ID || 'YOUR_RENDER_SERVICE_ID';
const deployId = process.env.RENDER_DEPLOY_ID || 'YOUR_RENDER_DEPLOY_ID';

if (!apiKey) {
  console.error('❌ Missing RENDER_API_KEY environment variable. Set it before running check_deploy.js.');
  process.exit(1);
}

async function check() {
  const res = await fetch(`https://api.render.com/v1/services/${serviceId}/deploys/${deployId}`, {
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Accept': 'application/json' }
  });
  const data = await res.json();
  console.log('Deploy Status:', data.status, '| FinishedAt:', data.finishedAt || 'building...');
}

check().catch(console.error);
