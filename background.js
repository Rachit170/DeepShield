const results = {};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'DEEPSHIELD_RESULT') {
    const tabId = sender.tab?.id;
    if (!tabId) return;
    if (!results[tabId]) results[tabId] = [];
    results[tabId].push({ ...msg.payload, timestamp: Date.now() });
    const state = msg.payload.state;
    const badgeText = state === 'fake' ? '!' : state === 'real' ? '✓' : '?';
    const badgeColor = state === 'fake' ? '#ff3d3d' : state === 'real' ? '#22ff88' : '#ffb830';
    chrome.action.setBadgeText({ text: badgeText, tabId });
    chrome.action.setBadgeBackgroundColor({ color: badgeColor, tabId });
  }
  if (msg.type === 'GET_RESULTS') {
    const tabId = msg.tabId;
    sendResponse({ results: results[tabId] || [] });
  }
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    delete results[tabId];
    chrome.action.setBadgeText({ text: '', tabId });
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  delete results[tabId];
});