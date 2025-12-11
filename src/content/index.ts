console.log('Worklog Content Script Loaded');

function extractContent(): string {
    // Strategy 1: Look for the main role (common in semantic apps like ChatGPT/Gemini)
    const main = document.querySelector('main');
    if (main) {
        return main.innerText;
    }

    // Strategy 2: Fallback to body
    return document.body.innerText;
}

// Define specific message interface if possible, or use any for now to pass build
interface RequestMessage {
    action: string;
}

chrome.runtime.onMessage.addListener((request: RequestMessage, _sender: chrome.runtime.MessageSender, sendResponse: (response?: any) => void) => {
    if (request.action === 'GET_PAGE_CONTENT') {
        try {
            const content = extractContent();
            sendResponse({ content });
        } catch (e) {
            console.error('Extraction failed:', e);
            sendResponse({ content: "Error extracting content" });
        }
    }
    // Return true if async, but here we are synchronous/immediate enough or just sending response.
    // Actually, sendMessage requires returning true if sendResponse is called asynchronously.
    // Here we call it synchronously.
});
