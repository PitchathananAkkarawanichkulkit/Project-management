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
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-[#F4F6FD] p-6 text-center text-[#232B42]">
          <div className="max-w-md rounded-3xl border border-[#E5ECFA] bg-white p-6 shadow-lg space-y-3">
            <h1 className="text-lg font-bold">เกิดข้อผิดพลาดในการแสดงผลหน้าเว็บ</h1>
            <p className="rounded-xl bg-rose-50 px-3 py-2 font-mono text-xs text-rose-600 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-full bg-[#4F81FF] px-5 py-2 text-xs font-semibold text-white hover:bg-[#3B6DF0] transition"
            >
              รีเฟรชหน้าเว็บ (Reload)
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
