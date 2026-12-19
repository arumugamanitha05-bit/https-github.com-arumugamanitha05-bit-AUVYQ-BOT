import React, { useState } from 'react';
import { 
  Terminal, 
  Key, 
  Code, 
  Play, 
  Copy, 
  Check, 
  Plus, 
  ShieldCheck, 
  Globe, 
  Send,
  Cpu,
  Sparkles,
  Zap,
  Trash2
} from 'lucide-react';
import { DemoApiKey } from '../../types/trading';

interface DemoApiDashboardProps {
  demoKeys: DemoApiKey[];
  onAddKey: (key: DemoApiKey) => void;
  onRevokeKey: (keyId: string) => void;
}

export const DemoApiDashboard: React.FC<DemoApiDashboardProps> = ({
  demoKeys,
  onAddKey,
  onRevokeKey,
}) => {
  const [activeTab, setActiveTab] = useState<'sandbox' | 'keys' | 'docs'>('sandbox');
  const [codeLanguage, setCodeLanguage] = useState<'python' | 'javascript'>('python');

  // Sample python script preset
  const [codeSnippet, setCodeSnippet] = useState<string>(`import requests
import time

# AUVYQ Demo API Configuration
API_KEY = "${demoKeys[0]?.apiKey || 'YOUR_DEMO_API_KEY'}"
BASE_URL = "/api/v1/demo"

def run_trading_bot():
    print("[1] Fetching live ticker price for BTC/USDT...")
    response = requests.get(f"{BASE_URL}/ticker", headers={"X-API-KEY": API_KEY})
    ticker = response.json()["data"]
    price = ticker["last"]
    print(f"-> BTC Last Price: \${price:,.2f}")

    # Calculate simulated EMA moving average condition
    if price > 88000:
        print("[2] Bullish signal detected! Executing paper trade order...")
        order_payload = {
            "symbol": "BTC/USDT",
            "side": "BUY",
            "type": "MARKET",
            "amount": 0.05
        }
        res = requests.post(f"{BASE_URL}/order", json=order_payload, headers={"X-API-KEY": API_KEY})
        print(f"-> Order Executed: {res.json()['status']}")

run_trading_bot()`);

  const [executionLogs, setExecutionLogs] = useState<string[]>([]);
  const [isExecuting, setIsExecuting] = useState(false);
  const [execTime, setExecTime] = useState<number | null>(null);

  // Key creation state
  const [newKeyName, setNewKeyName] = useState('My Quant Trading Script');
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);

  // Interactive REST Tester State
  const [testEndpoint, setTestEndpoint] = useState<'ticker' | 'balance' | 'order'>('order');
  const [testOrderSide, setTestOrderSide] = useState<'BUY' | 'SELL'>('BUY');
  const [testOrderAmount, setTestOrderAmount] = useState<string>('0.05');
  const [restResponse, setRestResponse] = useState<any>(null);
  const [isRestLoading, setIsRestLoading] = useState(false);

  // Execute Code Sandbox
  const handleRunCode = async () => {
    setIsExecuting(true);
    setExecutionLogs(['[SYSTEM] Preparing Python 3.11 virtualenv container...']);
    try {
      const res = await fetch('/api/v1/demo/execute-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: codeSnippet, language: codeLanguage })
      });
      const data = await res.json();
      setExecutionLogs(data.logs || ['Execution completed']);
      setExecTime(data.executionTimeMs || 140);
    } catch (err) {
      setExecutionLogs(['[ERROR] Code execution service unavailable']);
    } finally {
      setIsExecuting(false);
    }
  };

  // Create Key
  const handleCreateKey = (e: React.FormEvent) => {
    e.preventDefault();
    const newKey: DemoApiKey = {
      id: 'key_demo_' + Math.random().toString(36).substring(2, 7),
      name: newKeyName || 'Quant Strategy Script',
      apiKey: 'auv_demo_' + Array.from({length: 24}, () => Math.floor(Math.random()*16).toString(16)).join(''),
      apiSecret: 'sec_' + Array.from({length: 32}, () => Math.floor(Math.random()*16).toString(16)).join(''),
      permissions: ['READ', 'TRADE'],
      createdAt: new Date().toLocaleDateString(),
      lastUsed: 'Never'
    };
    onAddKey(newKey);
    setNewKeyName('');
  };

  // Test REST endpoint
  const handleTestRest = async () => {
    setIsRestLoading(true);
    setRestResponse(null);
    try {
      let url = '/api/v1/demo/' + testEndpoint;
      const activeDemoKey = demoKeys[0]?.apiKey || '';
      let options: RequestInit = {
        method: 'GET',
        headers: activeDemoKey ? { 'X-API-KEY': activeDemoKey } : undefined,
      };
      if (testEndpoint === 'order') {
        options = {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(activeDemoKey ? { 'X-API-KEY': activeDemoKey } : {}),
          },
          body: JSON.stringify({
            symbol: 'BTC/USDT',
            side: testOrderSide,
            type: 'MARKET',
            amount: parseFloat(testOrderAmount) || 0.05
          })
        };
      }
      const res = await fetch(url, options);
      const json = await res.json();
      setRestResponse(json);
    } catch {
      setRestResponse({ error: 'Failed to reach API endpoint' });
    } finally {
      setIsRestLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      
      {/* Top Banner & Subtab Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-xl p-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-mono font-bold text-purple-400 uppercase tracking-wider">Developer Sandbox</span>
            <span className="text-slate-600">·</span>
            <span className="text-xs text-slate-400 font-mono">REST & WebSocket Demo API</span>
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">Demo API & Interactive Code Sandbox</h1>
        </div>

        {/* Subtabs */}
        <div className="flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg">
          <button
            onClick={() => setActiveTab('sandbox')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1.5 ${
              activeTab === 'sandbox' ? 'bg-slate-800 text-white font-bold shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Code className="w-3.5 h-3.5 text-purple-400" />
            <span>Code Sandbox</span>
          </button>
          <button
            onClick={() => setActiveTab('keys')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1.5 ${
              activeTab === 'keys' ? 'bg-slate-800 text-white font-bold shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Key className="w-3.5 h-3.5 text-cyan-400" />
            <span>Demo API Keys</span>
          </button>
          <button
            onClick={() => setActiveTab('docs')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1.5 ${
              activeTab === 'docs' ? 'bg-slate-800 text-white font-bold shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5 text-emerald-400" />
            <span>Interactive REST Console</span>
          </button>
        </div>
      </div>

      {/* TAB 1: CODE PLAYGROUND & SANDBOX */}
      {activeTab === 'sandbox' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* Left 2 Cols: Code Editor & Execution */}
          <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4 flex flex-col justify-between">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-white font-mono">Interactive Script Playground</span>
                
                {/* Language Picker */}
                <div className="flex items-center p-0.5 bg-slate-950 border border-slate-800 rounded">
                  <button
                    onClick={() => setCodeLanguage('python')}
                    className={`px-2 py-0.5 text-[11px] font-mono rounded ${codeLanguage === 'python' ? 'bg-slate-800 text-cyan-400 font-bold' : 'text-slate-400'}`}
                  >
                    Python 3
                  </button>
                  <button
                    onClick={() => setCodeLanguage('javascript')}
                    className={`px-2 py-0.5 text-[11px] font-mono rounded ${codeLanguage === 'javascript' ? 'bg-slate-800 text-amber-400 font-bold' : 'text-slate-400'}`}
                  >
                    JavaScript
                  </button>
                </div>
              </div>

              <button
                onClick={handleRunCode}
                disabled={isExecuting}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg shadow-md transition-colors flex items-center gap-2"
              >
                {isExecuting ? <span className="animate-spin">🌀</span> : <Play className="w-4 h-4 fill-slate-950" />}
                <span>{isExecuting ? 'Running Script...' : 'Run Script'}</span>
              </button>
            </div>

            {/* Code Input Area */}
            <div className="relative">
              <textarea
                value={codeSnippet}
                onChange={(e) => setCodeSnippet(e.target.value)}
                rows={12}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-4 font-mono text-xs text-slate-200 leading-relaxed focus:outline-none focus:border-purple-500 resize-none selection:bg-purple-900/50"
              />
            </div>

            {/* Terminal Output */}
            <div className="p-4 bg-slate-950 border border-slate-800 rounded-lg font-mono text-xs space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-500 pb-2 border-b border-slate-900">
                <span className="text-slate-400 font-bold">TERMINAL OUTPUT LOGS</span>
                {execTime && <span className="text-emerald-400">Execution time: {execTime}ms</span>}
              </div>

              <div className="space-y-1 max-h-40 overflow-y-auto">
                {executionLogs.length === 0 ? (
                  <span className="text-slate-600 italic">Click "Run Script" to execute python strategy against paper portfolio...</span>
                ) : (
                  executionLogs.map((log, i) => (
                    <div key={i} className="text-slate-300 leading-snug">
                      {log}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right 1 Col: Sandbox Banner & Presets */}
          <div className="space-y-4">
            <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-slate-900">
              <img 
                src="/src/assets/images/api_sandbox_banner_1794367375297.jpg" 
                alt="Demo API Sandbox" 
                className="w-full h-36 object-cover opacity-50"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/70 to-transparent p-4 flex flex-col justify-end">
                <h4 className="text-sm font-bold text-white">Automated Trading Script API</h4>
                <p className="text-xs text-slate-400">Test Python & Node.js quant algorithms on real-time market feeds.</p>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider">Strategy Script Snippets</h4>
              
              <button
                onClick={() => setCodeSnippet(`import requests
# Fetch BTC ticker and place market buy
r = requests.get("https://auvyq.io/api/v1/demo/ticker")
print(f"BTC Price: {r.json()['data']['last']}")
requests.post("https://auvyq.io/api/v1/demo/order", json={"symbol":"BTC/USDT","side":"BUY","amount":0.05})`)}
                className="w-full text-left p-2.5 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs font-mono text-slate-300 transition-colors"
              >
                <div className="text-cyan-400 font-bold">1. Simple Market Order Snippet</div>
                <div className="text-[10px] text-slate-500">Fetch price and execute paper order</div>
              </button>

              <button
                onClick={() => setCodeSnippet(`import requests
# Grid bot loop mock
for i in range(3):
    print(f"Placing grid limit level #{i+1}...")
    requests.post("https://auvyq.io/api/v1/demo/order", json={"symbol":"ETH/USDT","side":"BUY","amount":0.5})`)}
                className="w-full text-left p-2.5 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded-lg text-xs font-mono text-slate-300 transition-colors"
              >
                <div className="text-emerald-400 font-bold">2. Grid Order Generator</div>
                <div className="text-[10px] text-slate-500">Iterative grid level placement</div>
              </button>
            </div>
          </div>

        </div>
      )}

      {/* TAB 2: DEMO API KEYS MANAGEMENT */}
      {activeTab === 'keys' && (
        <div className="space-y-6">
          
          {/* Create Key Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Key className="w-4 h-4 text-cyan-400" />
              <span>Generate New Demo API Credentials</span>
            </h3>

            <form onSubmit={handleCreateKey} className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                placeholder="Key Description (e.g. Python Quant Bot)"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                className="flex-1 min-w-[240px] bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs rounded-lg shadow transition-colors flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Generate Demo API Key</span>
              </button>
            </form>
          </div>

          {/* Active Keys Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">Active Demo API Keys</h3>

            <div className="space-y-3 font-mono text-xs">
              {demoKeys.length === 0 && (
                <div className="p-5 bg-slate-950 border border-dashed border-slate-800 rounded-xl text-center space-y-1">
                  <div className="text-sm font-sans font-semibold text-slate-200">
                    No Demo API Keys Generated
                  </div>
                  <p className="text-xs font-sans text-slate-400">
                    Create a Demo API key above to authenticate sandbox requests.
                  </p>
                </div>
              )}
              {demoKeys.map((k) => (
                <div key={k.id} className="p-4 bg-slate-950 border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white font-sans">{k.name}</span>
                      <span className="px-2 py-0.5 bg-cyan-950 text-cyan-400 text-[10px] rounded border border-cyan-800">
                        PERMISSIONS: {k.permissions.join(', ')}
                      </span>
                    </div>
                    <div className="text-slate-400">
                      API Key: <span className="text-slate-200">{k.apiKey}</span>
                    </div>
                    <div className="text-slate-500 text-[11px]">
                      Created: {k.createdAt} · Last active: {k.lastUsed}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(k.apiKey);
                        setCopiedKeyId(k.id);
                        setTimeout(() => setCopiedKeyId(null), 2000);
                      }}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-xs transition-colors flex items-center gap-1"
                    >
                      {copiedKeyId === k.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKeyId === k.id ? 'Copied' : 'Copy Key'}</span>
                    </button>

                    <button
                      onClick={() => onRevokeKey(k.id)}
                      className="p-1.5 bg-slate-900 border border-slate-800 text-slate-400 hover:text-red-400 rounded transition-colors"
                      title="Revoke Key"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      )}

      {/* TAB 3: INTERACTIVE REST CONSOLE */}
      {activeTab === 'docs' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-6">
          <div className="pb-3 border-b border-slate-800">
            <h3 className="text-base font-bold text-white">Interactive REST API Endpoint Tester</h3>
            <p className="text-xs text-slate-400">Test live simulated HTTP requests to the AUVYQ backend</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Left: Request Config */}
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">Select Endpoint</label>
                <div className="space-y-2">
                  <button
                    onClick={() => setTestEndpoint('ticker')}
                    className={`w-full p-3 rounded-lg border text-left font-mono text-xs transition-all flex items-center justify-between ${
                      testEndpoint === 'ticker' ? 'bg-slate-800 border-emerald-500 text-white' : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <span><span className="text-emerald-400 font-bold">GET</span> /api/v1/demo/ticker</span>
                    <span className="text-[10px] text-slate-500 font-sans">Market Ticker</span>
                  </button>

                  <button
                    onClick={() => setTestEndpoint('balance')}
                    className={`w-full p-3 rounded-lg border text-left font-mono text-xs transition-all flex items-center justify-between ${
                      testEndpoint === 'balance' ? 'bg-slate-800 border-cyan-500 text-white' : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <span><span className="text-cyan-400 font-bold">GET</span> /api/v1/demo/balance</span>
                    <span className="text-[10px] text-slate-500 font-sans">Account Balances</span>
                  </button>

                  <button
                    onClick={() => setTestEndpoint('order')}
                    className={`w-full p-3 rounded-lg border text-left font-mono text-xs transition-all flex items-center justify-between ${
                      testEndpoint === 'order' ? 'bg-slate-800 border-purple-500 text-white' : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <span><span className="text-purple-400 font-bold">POST</span> /api/v1/demo/order</span>
                    <span className="text-[10px] text-slate-500 font-sans">Execute Demo Trade</span>
                  </button>
                </div>
              </div>

              {testEndpoint === 'order' && (
                <div className="p-4 bg-slate-950 rounded-lg border border-slate-800 space-y-3 font-mono text-xs">
                  <span className="text-slate-400 font-bold block font-sans">Request Body JSON</span>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] text-slate-500">side</label>
                      <select
                        value={testOrderSide}
                        onChange={(e) => setTestOrderSide(e.target.value as any)}
                        className="w-full bg-slate-900 border border-slate-800 rounded p-1.5 text-xs text-white"
                      >
                        <option value="BUY">BUY</option>
                        <option value="SELL">SELL</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-500">amount (BTC)</label>
                      <input
                        type="number"
                        value={testOrderAmount}
                        onChange={(e) => setTestOrderAmount(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded p-1.5 text-xs text-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              <button
                onClick={handleTestRest}
                disabled={isRestLoading}
                className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                <span>Send Test Request</span>
              </button>
            </div>

            {/* Right: Response JSON view */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 font-mono text-xs flex flex-col justify-between">
              <div className="text-slate-500 text-[10px] pb-2 border-b border-slate-900">
                HTTP RESPONSE PAYLOAD (JSON)
              </div>
              <pre className="py-4 text-emerald-400 overflow-x-auto flex-1 font-mono text-xs">
                {restResponse ? JSON.stringify(restResponse, null, 2) : '// Click "Send Test Request" to view server JSON payload...'}
              </pre>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
