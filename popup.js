// DeepShield Popup Script

const $ = id => document.getElementById(id);

const statusCard   = $('statusCard');
const statusIcon   = $('statusIcon');
const statusTitle  = $('statusTitle');
const statusSub    = $('statusSub');
const modelDot     = $('modelDot');
const modelStatusText = $('modelStatusText');
const statVideos   = $('statVideos');
const statReal     = $('statReal');
const statFake     = $('statFake');
const emptyState   = $('emptyState');
const resultsContainer = $('resultsContainer');
const riskScore    = $('riskScore');
const btnRescan    = $('btnRescan');
const btnScan      = $('btnScan');

let currentTabId = null;
let allResults   = [];

// ── Helpers ──────────────────────────────────────────────────────────────────

function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 5)  return 'just now';
  if (s < 60) return `${s}s ago`;
  return `${Math.floor(s / 60)}m ago`;
}

function colorClass(state) {
  if (state === 'real')     return 'green';
  if (state === 'fake')     return 'red';
  if (state === 'uncertain')return 'amber';
  return 'muted';
}

function computeRisk(results) {
  if (!results.length) return null;
  const fakeCount = results.filter(r => r.state === 'fake').length;
  const ratio = fakeCount / results.length;
  return Math.round(ratio * 100);
}

// ── Render results ────────────────────────────────────────────────────────────

function renderResults(results) {
  const real     = results.filter(r => r.state === 'real').length;
  const fake     = results.filter(r => r.state === 'fake').length;
  const uncertain= results.filter(r => r.state === 'uncertain').length;

  statVideos.textContent = results.length;
  statReal.textContent   = real;
  statFake.textContent   = fake;

  const risk = computeRisk(results);
  if (risk !== null) {
    riskScore.textContent = `${risk}%`;
    riskScore.style.color = risk > 50 ? 'var(--red)' : risk > 20 ? 'var(--amber)' : 'var(--green)';
  }

  // Main status card
  if (fake > 0) {
    setStatus('fake', '⚠️', 'Deepfake Detected!',
      `${fake} suspicious video${fake > 1 ? 's' : ''} found on this page.`);
  } else if (real > 0) {
    setStatus('real', '✅', 'All Clear',
      `${real} video${real > 1 ? 's' : ''} appear${real === 1 ? 's' : ''} authentic.`);
  } else if (uncertain > 0) {
    setStatus('uncertain', '⚡', 'Uncertain',
      `${uncertain} video${uncertain > 1 ? 's' : ''} could not be confidently classified.`);
  } else {
    setStatus('idle', '🔍', 'Ready',
      'No results yet. Click "Scan Now" to start.');
  }

  if (results.length === 0) {
    emptyState.style.display = 'block';
    resultsContainer.style.display = 'none';
    return;
  }

  emptyState.style.display = 'none';
  resultsContainer.style.display = 'flex';
  resultsContainer.innerHTML = '';

  // Show most recent first
  [...results].reverse().forEach(r => {
    const item = document.createElement('div');
    item.className = 'result-item';

    const pct = Math.round((r.score || 0) * 100);
    const domain = (() => {
      try { return new URL(r.url).hostname; } catch { return r.url || 'unknown'; }
    })();

    item.innerHTML = `
      <div class="result-indicator ${r.state}"></div>
      <div class="result-info">
        <div class="result-verdict ${r.state}">${r.label || r.state}</div>
        <div class="result-meta">${domain} · ${timeAgo(r.timestamp)}</div>
        <div class="conf-bar-wrapper">
          <div class="conf-bar-bg">
            <div class="conf-bar-fill ${r.state}" style="width: ${pct}%"></div>
          </div>
        </div>
      </div>
      <div class="result-score">${pct}%</div>
    `;
    resultsContainer.appendChild(item);
  });
}

// ── Status helpers ────────────────────────────────────────────────────────────

function setStatus(state, icon, title, sub) {
  const colors = {
    fake:     'var(--red)',
    real:     'var(--green)',
    uncertain:'var(--amber)',
    idle:     'var(--muted)',
    loading:  'var(--accent)',
  };
  statusCard.style.setProperty('--status-color', colors[state] || colors.idle);
  statusIcon.textContent  = icon;
  statusTitle.textContent = title;
  statusSub.textContent   = sub;
}

function setModelStatus(ready) {
  if (ready) {
    modelDot.className = 'model-dot ready';
    modelStatusText.textContent = 'Ready';
    modelStatusText.style.color = 'var(--green)';
  } else {
    modelDot.className = 'model-dot loading';
    modelStatusText.textContent = 'Loading ViT model…';
    modelStatusText.style.color = 'var(--amber)';
  }
}

// ── Communication ─────────────────────────────────────────────────────────────

async function pingContentScript(tabId) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, { type: 'PING' }, (response) => {
      if (chrome.runtime.lastError || !response) {
        resolve(null);
      } else {
        resolve(response);
      }
    });
  });
}

async function requestRescan(tabId) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, { type: 'RESCAN' }, (response) => {
      resolve(response);
    });
  });
}

// ── Load stored results from background ───────────────────────────────────────

async function loadResults(tabId) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'GET_RESULTS', tabId }, (response) => {
      resolve(response?.results || []);
    });
  });
}

// ── Refresh loop ──────────────────────────────────────────────────────────────

async function refresh() {
  if (!currentTabId) return;
  allResults = await loadResults(currentTabId);
  renderResults(allResults);
}

// ── Init ──────────────────────────────────────────────────────────────────────

async function init() {
  // Get current tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  currentTabId = tab.id;

  // Update video count immediately from ping
  const ping = await pingContentScript(tab.id);
  if (ping) {
    statVideos.textContent = ping.videoCount || 0;
    setModelStatus(ping.modelReady);
    if (!ping.modelReady) {
      setStatus('loading', '⏳', 'Loading AI Model', 'Vision Transformer is initializing. This takes ~10-20 seconds the first time.');
    }
  } else {
    setStatus('idle', '🔍', 'No Content Script', 'Reload the page to activate DeepShield.');
    setModelStatus(false);
  }

  // Load existing results
  await refresh();

  // Auto-refresh every 2 seconds while popup is open
  setInterval(refresh, 2000);
}

// ── Button handlers ───────────────────────────────────────────────────────────

btnScan.addEventListener('click', async () => {
  if (!currentTabId) return;
  btnScan.textContent = '⏳ Scanning…';
  btnScan.disabled = true;
  await requestRescan(currentTabId);
  setTimeout(async () => {
    await refresh();
    btnScan.textContent = '⚡ Scan Now';
    btnScan.disabled = false;
  }, 1500);
});

btnRescan.addEventListener('click', async () => {
  if (!currentTabId) return;
  btnRescan.textContent = '↺ …';
  await requestRescan(currentTabId);
  setTimeout(async () => {
    await refresh();
    btnRescan.textContent = '↺ Rescan';
  }, 1500);
});

// ── Start ─────────────────────────────────────────────────────────────────────
init();
