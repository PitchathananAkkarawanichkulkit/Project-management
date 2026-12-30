import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { ensureWebBridge } from './webBridge';
import { applyThemeToDocument, loadSavedTheme } from './theme';

ensureWebBridge();
applyThemeToDocument(loadSavedTheme());

// Register PWA Service Worker on HTTP/HTTPS web deployments (skipped in Electron file://)
if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  window.location.protocol.startsWith('http')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // ignore registration errors on unsupported contexts
    });
  });
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  render() {
    if (this.state.hasError) {
      let isEn = false;
      try {
        isEn = window.localStorage.getItem('pm_ui_language_v1') === 'en';
      } catch {
        // ignore
      }
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center text-slate-900">
          <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg space-y-3">
            <h1 className="text-base font-bold">
              {isEn ? 'Something went wrong rendering this view' : 'เกิดข้อผิดพลาดในการแสดงผลหน้าเว็บ'}
            </h1>
            <p className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 font-mono text-xs text-rose-700 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="theme-btn-primary rounded-lg px-5 py-2 text-xs font-semibold transition"
            >
              {isEn ? 'Reload Page' : 'รีเฟรชหน้าเว็บ (Reload)'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
);
