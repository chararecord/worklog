console.log('Worklog Background Service Worker Loaded');

chrome.runtime.onInstalled.addListener(() => {
  console.log('Worklog Extension Installed');
});
