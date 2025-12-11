import { useState, useEffect } from 'react'
import './App.css'

interface Summary {
  id: string;
  timestamp: number;
  dateStr: string;
  title: string;
  originalContent: string;
  summaryContent: string;
  content?: string; // Legacy
  sourceUrl: string;
  isSummarized: boolean; // True if processed by LLM, False if raw
}

function App() {
  // Config
  const [vaultName, setVaultName] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [model] = useState('gpt-4o-mini')

  // Data
  const [summaries, setSummaries] = useState<Summary[]>([])

  // UI State
  const [loading, setLoading] = useState(false)
  const [activeTab, setActiveTab] = useState<'capture' | 'settings'>('capture')

  // --- Error Handling & Safety ---
  const isChromeExtension = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;

  useEffect(() => {
    if (!isChromeExtension) {
      console.warn('Not running as extension');
      // Mock data for dev
      setSummaries([{ id: '1', timestamp: Date.now(), title: 'Dev Mock', summaryContent: 'Test', originalContent: '', sourceUrl: '', dateStr: '', isSummarized: false }]);
      return;
    }

    try {
      chrome.storage.local.get(['vaultName', 'apiKey', 'summaries'], (result: { vaultName?: string; apiKey?: string; summaries?: any[] }) => {
        if (chrome.runtime.lastError) {
          console.error(chrome.runtime.lastError);
          return;
        }
        if (result.vaultName) setVaultName(result.vaultName)
        if (result.apiKey) setApiKey(result.apiKey)

        // Data Sanitization: Fix broken data immediately
        if (Array.isArray(result.summaries)) {
          const cleanSummaries = result.summaries.filter(s => s && typeof s === 'object').map(s => ({
            ...s,
            id: s.id || Math.random().toString(),
            title: s.title || 'Untitled',
            summaryContent: typeof s.summaryContent === 'string' ? s.summaryContent : (s.content || ''),
            timestamp: s.timestamp || Date.now(),
            sourceUrl: s.sourceUrl || ''
          }));
          setSummaries(cleanSummaries as Summary[]);
        }
      })
    } catch (e) {
      console.error('Storage Init Error:', e);
      // Fallback: Clear data if totally broken
      setSummaries([]);
    }
  }, [])

  // Guard rendering
  if (!isChromeExtension) {
    // Allow render in dev mode
  }

  const saveConfig = () => {
    if (!isChromeExtension) {
      alert('Not running as extension. Settings not saved.');
      setActiveTab('capture');
      return;
    }
    try {
      chrome.storage.local.set({ vaultName, apiKey }, () => {
        if (chrome.runtime.lastError) {
          console.error(chrome.runtime.lastError);
          alert('Error saving settings.');
          return;
        }
        alert('Settings Saved!');
        setActiveTab('capture');
      })
    } catch (e) {
      console.error('Storage Save Error:', e);
      alert('Error saving settings.');
    }
  }

  // --- Core Logic 2: Capture & Summarize ---
  // This function orchestrates the entire capture process:
  // 1. Identify current tab (ChatGPT or Gemini)
  // 2. Inject content script to extract text
  // 3. Send text to OpenAI for summarization (if key exists)
  // 4. Validate output length (to prevent Obsidian URI failure)
  // 5. Save to local storage
  const [statusMessage, setStatusMessage] = useState('');

  const handleCapture = async () => {
    if (!isChromeExtension) { alert('Not running as extension.'); return; }

    setLoading(true)
    setStatusMessage('1/3. Connecting to page...');

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })

      // 1. URL Validation
      if (!tab?.id || !tab.url) {
        setStatusMessage('Error: Cannot access tab.');
        setLoading(false);
        return;
      }

      const isChatGPT = tab.url.includes('chatgpt.com');
      const isGemini = tab.url.includes('gemini.google.com');

      if (!isChatGPT && !isGemini) {
        alert('Please go to ChatGPT or Gemini!');
        setLoading(false);
        setStatusMessage('');
        return;
      }

      // Helper: Robust Content Extraction
      // Sometimes just sending a message fails if the content script isn't loaded yet.
      // We try to inject it dynamically if the initial message fails.
      const sendMessageToTab = async (tabId: number) => {
        try {
          return await chrome.tabs.sendMessage(tabId, { action: 'GET_PAGE_CONTENT' });
        } catch (e) {
          console.log('Message failed, attempting injection...', e);
          setStatusMessage('Injecting script...');
          await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
          // Give it a moment to initialize
          await new Promise(resolve => setTimeout(resolve, 100));
          return await chrome.tabs.sendMessage(tabId, { action: 'GET_PAGE_CONTENT' });
        }
      };

      setStatusMessage('2/3. Extracting text...');
      const response = await sendMessageToTab(tab.id);
      if (!response || !response.content) throw new Error('No content found or script not ready.');

      const rawText = response.content;

      // Create initial entry object
      const newEntry: Summary = {
        id: Date.now().toString(),
        timestamp: Date.now(),
        dateStr: new Date().toLocaleDateString(),
        title: tab.title || 'Chat Session',
        originalContent: rawText,
        // Preview text for UI
        summaryContent: rawText.length > 300 ? rawText.slice(0, 300) + '... (Raw Capture)' : rawText,
        sourceUrl: tab.url || '',
        isSummarized: false
      }

      // 2. AI Summarization (if API Key provided)
      if (apiKey) {
        try {
          // Calculate rough token count (4 chars ~= 1 token) to show progress
          setStatusMessage(`3/3. AI Summarizing... (${Math.round(rawText.length / 4)} tokens) \n DO NOT CLOSE POPUP`);

          const summaryText = await summarizeWithAI(rawText, apiKey);
          newEntry.summaryContent = summaryText;
          newEntry.isSummarized = true;
        } catch (e: any) {
          console.error('AI Summarization failed', e);
          const errorMsg = e.message || String(e);
          newEntry.summaryContent = `❌ AI Summarization Failed: ${errorMsg}\n\n(Saved Raw Text Instead)`;
        }
      } else {
        newEntry.summaryContent += "\n\n(No API Key provided - Raw Capture)";
      }

      // 3. Length Validation (Crucial for Obsidian Protocol)
      // Obsidian URI scheme has a limit (~2000 encoded characters).
      // We must check this *before* saving to avoid broken exports later.
      const MAX_URI_SAFE_LENGTH = 1800;
      const encodedContent = encodeURIComponent(newEntry.summaryContent);

      if (encodedContent.length > MAX_URI_SAFE_LENGTH) {
        setLoading(false);
        setStatusMessage('Error: Too long!');
        alert(`❌ 캡처 실패: 내용이 너무 깁니다.\n\n(Obsidian URI 제한 초과: ${encodedContent.length} / ${MAX_URI_SAFE_LENGTH} 자)\n\nAI 프롬프트에서 '더 짧게 요약'하도록 요청하거나, 대화 내용을 줄여주세요.`);
        return; // STOP HERE. Do not save invalid Data.
      }

      // 4. Save to Storage
      const nextSummaries = [newEntry, ...summaries];
      setSummaries(nextSummaries);
      chrome.storage.local.set({ summaries: nextSummaries });

      // 5. UX: Success Feedback
      setLoading(false);
      setStatusMessage('Done!');
      setTimeout(() => setStatusMessage(''), 2000);

    } catch (error: any) {
      console.error(error);
      setStatusMessage(`Error: ${error.message}`);
      alert(`Capture failed: ${error.message}`);
      setLoading(false)
    }
  }

  // Calls OpenAI API with a prompt specifically executed for Obsidian Markdown format
  const summarizeWithAI = async (text: string, key: string): Promise<string> => {
    // ... (System Prompt is defined below)
    // We enforce Korean output and Markdown structure here.
    const systemPrompt = `You are an AI Dialogue Analyst. Your goal is to create a DETAILED and COMPREHENSIVE daily report for Obsidian.

Do NOT make it too brief. The user wants to preserve the "substance" of the conversation.
If there are code snippets, technical explanations, or specific instructions in the chat, YOU MUST INCLUDE THEM in the summary.

The output MUST follow this specific structure (in Korean):

1. 📅 대화 요약 보고서 (Daily Dialogue Summary Report) [YYYY-MM-DD]
2. 🎯 주요 주제 및 목적 (Main Themes and Objectives)
- 주제 1: (상세 설명)
- 주제 2: (상세 설명)
- 목적: (이 대화의 구체적인 해결 과제)

3. 📈 대화의 흐름 및 상세 내용 (Detailed Flow)
[서론]: 문제 제기 및 초기 상황을 2~3문장으로 구체적으로 서술.
[본론 (중요)]: 대화의 핵심 논리 전개 과정을 '상세하게' 기술하십시오. 단순 나열하지 말고, 어떤 시도를 했고 어떤 결과가 나왔는지 '스토리'가 이어지게 작성하십시오.
[결론]: 최종 해결책이나 결론을 명확히 정리.

4. 🔑 핵심 지식 및 Q&A (Key Knowledge)
[중요 Q&A]: 대화 중 가장 영양가 있는 질문과 답변을 선정하여, 답변 내용을 '축약하지 말고' 핵심 정보를 모두 포함해 작성하십시오. (코드가 있다면 포함)
Q: ...
A: ...

[배운 점/키워드]: 새로 알게 된 개념이나 명령어, 팁.

5. 🔗 Obsidian 메타데이터
\`\`\`yaml
date: ${new Date().toISOString().split('T')[0]}
source: AI Chat
summary_type: Daily_Log
tags: [AI/Chat, DailySummary]
\`\`\`

[출력 지침]: 
1. **무조건 한국어(Korean)로 작성하십시오.**
2. 너무 짧게 요약하려 하지 마십시오.
3. 단, Obsidian URI 길이 제한(약 1500자)을 고려하여 **가장 핵심적인 내용 위주로 압축**하십시오.`;

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${key}`
      },
      body: JSON.stringify({
        model: model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `(지시사항: 위 시스템 프롬프트의 양식을 따르되, 내용은 반드시 한국어로 요약해제. 영어로 쓰면 안 됨.)\n\n[Conversation Log]:\n${text.slice(0, 15000)}` }
        ]
      })
    });
    const data = await response.json();
    if (data.error) throw new Error(data.error.message);
    return data.choices?.[0]?.message?.content || "Error generating summary.";
  }

  // --- Core Logic 3: Export to Obsidian ---
  // Opens the Obsidian app via custom URI scheme.
  // Note: We do NOT use clipboard anymore. We rely on direct URI opening.
  // We accepted that total length might fail if too large, but individual items are safe.
  const exportDailyLog = () => {
    if (!isChromeExtension) {
      alert('Not running as extension. Cannot export.');
      return;
    }
    if (!vaultName) { alert('Set Vault Name first!'); setActiveTab('settings'); return; }
    if (summaries.length === 0) { alert('Nothing to export.'); return; }

    const today = new Date().toLocaleDateString().replace(/\//g, '-');

    // Build the big Markdown string
    let mdContent = `# Daily Worklog - ${today}\n\n`;
    mdContent += `**Total Sessions**: ${summaries.length}\n\n`;
    mdContent += `--- \n\n`;

    summaries.forEach((s, idx) => {
      const time = new Date(s.timestamp).toLocaleTimeString();
      mdContent += `## ${idx + 1}. ${s.title}\n`;
      mdContent += `**Time**: ${time} | **Source**: [Link](${s.sourceUrl})\n\n`;
      mdContent += `### Summary\n`;
      mdContent += `${s.summaryContent}\n\n`;
      if (!s.isSummarized) {
        mdContent += `> [!warning] This is a raw capture (AI summary failed or no key provided).\n\n`;
      }
      mdContent += `---\n\n`;
    });

    const filename = `Daily-Log-${new Date().toISOString().split('T')[0]}`;

    // Construct URI: obsidian://new?vault=...&file=...&content=...
    const uri = `obsidian://new?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(filename)}&content=${encodeURIComponent(mdContent)}`;

    // Launch external app (Obsidian)
    chrome.tabs.create({ url: uri });
  }

  const deleteItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Delete this capture?')) return;

    const nextSummaries = summaries.filter(s => s.id !== id);
    setSummaries(nextSummaries);
    chrome.storage.local.set({ summaries: nextSummaries });
  }

  return (
    <div className="container">

      {/* 1. Header & Tabs */}
      <div className="header">
        <h1 className="title">Worklog</h1>
        <div className="tab-group">
          <button
            className={`tab-btn ${activeTab === 'capture' ? 'active' : ''}`}
            onClick={() => setActiveTab('capture')}
          >
            Capture
          </button>
          <button
            className={`tab-btn ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            Settings
          </button>
        </div>
      </div>

      {activeTab === 'settings' ? (
        <div className="settings-panel">
          <label>Obsidian Vault Name</label>
          <input
            value={vaultName}
            onChange={e => setVaultName(e.target.value)}
            placeholder="e.g. MyObsidian"
          />

          <label>OpenAI API Key</label>
          <input
            type="password"
            value={apiKey}
            onChange={e => setApiKey(e.target.value)}
            placeholder="sk-..."
          />

          <button className="btn-success" style={{ marginTop: '20px', width: '100%' }} onClick={saveConfig}>
            Save Settings
          </button>
        </div>
      ) : (
        <div className="capture-panel">
          <button className="btn-primary" onClick={handleCapture} disabled={loading}>
            ✨ Capture Current Chat
          </button>

          {loading && (
            <div className="loading-container">
              <div className="spinner"></div>
              <div style={{ fontSize: '0.85rem', color: '#6366f1', fontWeight: 500 }}>
                {statusMessage || 'Processing...'}
              </div>
            </div>
          )}

          {!loading && statusMessage && (
            <div className={`status-msg ${statusMessage === 'Done!' ? 'success' : ''}`}>
              {statusMessage === 'Done!' ? '✅ Done!' : statusMessage}
            </div>
          )}

          <div className="card-list">
            {summaries.length === 0 && (
              <div className="empty-state">
                <p>No captures yet.</p>
                <p style={{ fontSize: '0.8em', marginTop: '5px' }}>Open ChatGPT/Gemini and click Capture!</p>
              </div>
            )}

            {summaries.map(s => (
              <div key={s.id} className="card-item">
                <button
                  className="btn-delete"
                  onClick={(e) => deleteItem(s.id, e)}
                  title="Delete Capture"
                >
                  ✕
                </button>
                <div className="card-header">
                  <h3 className="card-title">{s.title || 'Untitled Session'}</h3>
                </div>
                <p className="card-preview">
                  {s.summaryContent || s.content || 'No content'}
                </p>
                <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '8px' }}>
                  {new Date(s.timestamp).toLocaleTimeString()} • {s.isSummarized ? '✅ AI Summary' : '⚠️ Raw Text'}
                </div>
              </div>
            ))}
          </div>

          <div style={{ marginTop: 'auto', paddingTop: '15px' }}>
            <button className="btn-success" style={{ width: '100%' }} onClick={exportDailyLog}>
              📅 Export Daily Log to Obsidian
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
