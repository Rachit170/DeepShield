// DeepShield Content Script - No inline scripts version

const MODEL_ID = 'onnx-community/Deep-Fake-Detector-v2-Model-ONNX';
const FRAME_SIZE = 224;
const SCAN_INTERVAL_MS = 4000;
const MIN_VIDEO_WIDTH = 300;
const FAKE_THRESHOLD = 0.50;
const REAL_THRESHOLD = 0.50;

let classifier = null;
let modelLoading = false;
let modelReady = false;
const scannedVideos = new WeakMap();

async function initModel() {
  if (modelReady || modelLoading) return;
  modelLoading = true;
  try {
    const libURL = chrome.runtime.getURL('libs/transformers.min.js');
    const { pipeline, env } = await import(libURL);
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    classifier = await pipeline('image-classification', MODEL_ID);
    modelReady = true;
    console.log('[DeepShield] Model ready ✓');
    document.querySelectorAll('video').forEach(scanVideo);
  } catch (err) {
    console.error('[DeepShield] Model load failed:', err);
  } finally {
    modelLoading = false;
  }
}

function extractFrame(video) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = FRAME_SIZE;
    canvas.height = FRAME_SIZE;
    const ctx = canvas.getContext('2d');

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (vw === 0 || vh === 0) return null;

    // Calculate aspect ratio preserving center crop
    const minSize = Math.min(vw, vh);
    const startX = (vw - minSize) / 2;
    const startY = (vh - minSize) / 2;

    // Draw center crop to avoid squishing which breaks ViT models
    ctx.drawImage(video, startX, startY, minSize, minSize, 0, 0, FRAME_SIZE, FRAME_SIZE);

    // Use PNG to avoid JPEG compression artifacts destroying deepfake details
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function createBadge(state = 'scanning', label = 'Scanning…') {
  const badge = document.createElement('div');
  badge.className = `deepshield-badge ${state}`;
  const dot = document.createElement('span');
  dot.className = 'ds-dot';
  const lbl = document.createElement('span');
  lbl.className = 'ds-label';
  lbl.textContent = label;
  badge.appendChild(dot);
  badge.appendChild(lbl);
  return badge;
}

function updateBadge(badge, scanline, state, label, score) {
  badge.className = `deepshield-badge ${state}`;
  badge.innerHTML = '';
  const dot = document.createElement('span');
  dot.className = 'ds-dot';
  const lbl = document.createElement('span');
  lbl.className = 'ds-label';
  lbl.textContent = label;
  badge.appendChild(dot);
  badge.appendChild(lbl);
  if (score !== null) {
    const sc = document.createElement('span');
    sc.className = 'ds-score';
    sc.textContent = `${Math.round(score * 100)}%`;
    badge.appendChild(sc);
  }
  if (scanline) {
    scanline.className = `deepshield-scanline${state === 'fake' ? ' active' : ''}`;
  }
}

function injectBadge(video) {
  let wrapper = video.parentElement;
  if (!wrapper.classList.contains('deepshield-wrapper')) {
    const newWrapper = document.createElement('div');
    newWrapper.className = 'deepshield-wrapper';
    newWrapper.style.cssText = `position:relative;display:inline-block;`;
    video.parentNode.insertBefore(newWrapper, video);
    newWrapper.appendChild(video);
    wrapper = newWrapper;
  }
  const badge = createBadge('scanning', 'Scanning…');
  const scanline = document.createElement('div');
  scanline.className = 'deepshield-scanline';
  wrapper.appendChild(badge);
  wrapper.appendChild(scanline);
  return { badge, scanline, wrapper };
}

async function analyzeVideo(video, badge, scanline) {
  if (!modelReady || video.readyState < 2 || video.videoWidth === 0) return;
  const frame = extractFrame(video);
  if (!frame) return;
  try {
    const results = await classifier(frame);
    const top = results[0];
    const label = top.label.toLowerCase();
    const score = top.score;
    let state, displayLabel;
    if (label.includes('deepfake') || label.includes('fake')) {
      state = score >= FAKE_THRESHOLD ? 'fake' : 'uncertain';
      displayLabel = score >= FAKE_THRESHOLD ? 'Deepfake' : 'Uncertain';
    } else if (label.includes('real') || label.includes('realism')) {
      state = score >= REAL_THRESHOLD ? 'real' : 'uncertain';
      displayLabel = score >= REAL_THRESHOLD ? 'Authentic' : 'Uncertain';
    } else {
      state = 'uncertain';
      displayLabel = 'Uncertain';
    }
    updateBadge(badge, scanline, state, displayLabel, score);
    chrome.runtime.sendMessage({
      type: 'DEEPSHIELD_RESULT',
      payload: { state, label: displayLabel, score, url: location.href }
    }).catch(() => { });
  } catch (err) {
    console.warn('[DeepShield] Analysis error:', err);
  }
}

function scanVideo(video) {
  if (scannedVideos.has(video)) return;
  if (video.offsetWidth < MIN_VIDEO_WIDTH) return;
  const { badge, scanline } = injectBadge(video);
  scannedVideos.set(video, { badge, scanline });
  if (!modelReady) return;
  if (video.readyState >= 2) {
    analyzeVideo(video, badge, scanline);
  } else {
    video.addEventListener('loadeddata', () => analyzeVideo(video, badge, scanline), { once: true });
  }
  const intervalId = setInterval(() => {
    if (!video.paused && !video.ended) {
      analyzeVideo(video, badge, scanline);
    }
  }, SCAN_INTERVAL_MS);
  scannedVideos.set(video, { badge, scanline, intervalId });
}

function observeDOM() {
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeName === 'VIDEO') scanVideo(node);
        if (node.querySelectorAll) node.querySelectorAll('video').forEach(scanVideo);
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'PING') {
    sendResponse({ alive: true, modelReady, videoCount: document.querySelectorAll('video').length });
  }
  if (msg.type === 'RESCAN') {
    document.querySelectorAll('video').forEach(video => {
      if (scannedVideos.has(video)) {
        const { badge, scanline } = scannedVideos.get(video);
        updateBadge(badge, scanline, 'scanning', 'Scanning…', null);
        analyzeVideo(video, badge, scanline);
      }
    });
    sendResponse({ ok: true });
  }
  return true;
});

initModel();
document.querySelectorAll('video').forEach(scanVideo);
observeDOM();