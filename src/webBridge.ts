import type { VoxPilotBridge } from '../electron/preload';
import type { ImportedFilePayload, LiveSyncEvent, ShareInfo } from '../shared/types';

function isReadOnlySession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('mode') === 'readonly';
  } catch {
    return false;
  }
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) ?? {}),
  };
  if (isReadOnlySession()) {
    headers['X-PM-ReadOnly'] = '1';
  }
  const res = await fetch(url, {
    ...init,
    headers,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `HTTP ${res.status} (${url})`);
  }
  return (await res.json()) as T;
}

function sanitizeFileName(raw: string, fallback = 'export'): string {
  const cleaned = String(raw || fallback)
    .replace(/[<>:"/\\|?*]+/g, '_')
    .trim();
  return cleaned || fallback;
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function openPrintWindow(html: string, fallbackFileName: string): void {
  const win = window.open('', '_blank', 'width=960,height=800');
  if (!win) {
    // Popup blocked: download printable HTML so user can open & print to PDF
    triggerDownload(
      new Blob([html], { type: 'text/html;charset=utf-8' }),
      `${sanitizeFileName(fallbackFileName)}.html`
    );
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  window.setTimeout(() => {
    try {
      win.print();
    } catch {
      // ignore if user already closed preview window
    }
  }, 350);
}

function pickFilesFromBrowser(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    document.body.appendChild(input);

    let settled = false;
    const finish = (files: File[]) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('focus', onWindowFocus);
      if (input.parentNode) input.parentNode.removeChild(input);
      resolve(files);
    };

    const onWindowFocus = () => {
      // Fallback when browser does not emit the 'cancel' event
      window.setTimeout(() => {
        if (!settled) {
          finish(input.files ? Array.from(input.files) : []);
        }
      }, 350);
    };

    input.addEventListener('change', () => {
      finish(input.files ? Array.from(input.files) : []);
    });
    input.addEventListener('cancel', () => {
      finish([]);
    });

    window.addEventListener('focus', onWindowFocus, { once: true });
    input.click();
  });
}

export function createWebBridge(): VoxPilotBridge {
  return {
    projects: {
      list: () => apiJson('/api/projects'),
      getBundle: async (projectId) => {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/bundle`);
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`Failed to load project (${res.status})`);
        return res.json();
      },
      create: (input) =>
        apiJson('/api/projects', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      update: (input) =>
        apiJson(`/api/projects/${encodeURIComponent(input.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(input),
        }),
      delete: async (projectId) => {
        const res = await apiJson<{ deleted: boolean }>(
          `/api/projects/${encodeURIComponent(projectId)}`,
          { method: 'DELETE' }
        );
        return Boolean(res.deleted);
      },
      exportReport: async ({ projectId, format }) => {
        const { html, fileName } = await apiJson<{ html: string; fileName: string }>(
          `/api/projects/${encodeURIComponent(projectId)}/report`,
          { method: 'POST', body: JSON.stringify({ format }) }
        );
        if (format === 'html') {
          const outName = `${sanitizeFileName(fileName)}.html`;
          triggerDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), outName);
          return { saved: true, filePath: outName };
        }
        openPrintWindow(html, fileName);
        return { saved: true, filePath: `${sanitizeFileName(fileName)}.pdf` };
      },
      exportExcel: async (projectId) => {
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/export-xlsx`);
        if (!res.ok) throw new Error(`Excel export failed (${res.status})`);
        const blob = await res.blob();
        const disp = res.headers.get('Content-Disposition') || '';
        const utf8Match = disp.match(/filename\*=UTF-8''([^;\s]+)/i);
        const asciiMatch = disp.match(/filename="([^"]+)"/i);
        const fileName = utf8Match?.[1]
          ? decodeURIComponent(utf8Match[1])
          : asciiMatch?.[1] || `project-tasks-${new Date().toISOString().slice(0, 10)}.xlsx`;
        triggerDownload(blob, fileName);
        return { saved: true, filePath: fileName };
      },
    },

    tasks: {
      create: (input) =>
        apiJson('/api/tasks', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      update: (input) =>
        apiJson(`/api/tasks/${encodeURIComponent(input.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(input),
        }),
      delete: async (taskId) => {
        const res = await apiJson<{ deleted: boolean }>(
          `/api/tasks/${encodeURIComponent(taskId)}`,
          { method: 'DELETE' }
        );
        return Boolean(res.deleted);
      },
    },

    docs: {
      create: (input) =>
        apiJson('/api/docs', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      update: (input) =>
        apiJson(`/api/docs/${encodeURIComponent(input.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(input),
        }),
      delete: async (docId) => {
        const res = await apiJson<{ deleted: boolean }>(
          `/api/docs/${encodeURIComponent(docId)}`,
          { method: 'DELETE' }
        );
        return Boolean(res.deleted);
      },
      parseDroppedFile: (payload) =>
        apiJson('/api/docs/parse', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      pickAndImportFiles: async () => {
        const files = await pickFilesFromBrowser(
          '.xlsx,.xls,.xlsm,.ods,.pdf,.docx,.md,.markdown,.txt,.csv,.json,.log',
          true
        );
        if (files.length === 0) return [];
        const results: ImportedFilePayload[] = [];
        for (const file of files) {
          const buf = await file.arrayBuffer();
          const parsed = await apiJson<ImportedFilePayload>('/api/docs/parse', {
            method: 'POST',
            body: JSON.stringify({
              fileName: file.name,
              bytes: Array.from(new Uint8Array(buf)),
            }),
          });
          results.push(parsed);
        }
        return results;
      },
      importMarkdown: async () => {
        const files = await pickFilesFromBrowser(
          '.md,.markdown,.txt,.xlsx,.xls,.xlsm,.ods,.docx,.pdf,.csv,.json',
          false
        );
        if (files.length === 0) return null;
        const file = files[0];
        const buf = await file.arrayBuffer();
        const parsed = await apiJson<ImportedFilePayload>('/api/docs/parse', {
          method: 'POST',
          body: JSON.stringify({
            fileName: file.name,
            bytes: Array.from(new Uint8Array(buf)),
          }),
        });
        return {
          title: parsed.title,
          content: parsed.content,
          filePath: parsed.filePath,
        };
      },
      analyzeAndPlan: (payload) =>
        apiJson('/api/docs/analyze', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      applyPlan: (input) =>
        apiJson('/api/docs/apply-plan', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      exportMarkdown: async ({ title, content }) => {
        const fileName = `${sanitizeFileName(title, 'document')}.md`;
        triggerDownload(
          new Blob([content || ''], { type: 'text/markdown;charset=utf-8' }),
          fileName
        );
        return { saved: true, filePath: fileName };
      },
      exportPdf: async ({ title, content, projectName }) => {
        const { html } = await apiJson<{ html: string }>('/api/docs/export-html', {
          method: 'POST',
          body: JSON.stringify({ title, content, projectName }),
        });
        openPrintWindow(html, title);
        return { saved: true, filePath: `${sanitizeFileName(title, 'document')}.pdf` };
      },
    },

    guidelines: {
      toggle: (id, isCompleted) =>
        apiJson(`/api/guidelines/${encodeURIComponent(id)}/toggle`, {
          method: 'POST',
          body: JSON.stringify({ isCompleted }),
        }),
    },

    ai: {
      ask: (input) =>
        apiJson('/api/ai/ask', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      clear: async (projectId) => {
        const res = await apiJson<{ cleared: boolean }>(
          `/api/ai/${encodeURIComponent(projectId)}`,
          { method: 'DELETE' }
        );
        return Boolean(res.cleared);
      },
    },

    settings: {
      get: () => apiJson('/api/settings'),
      save: (partial) =>
        apiJson('/api/settings', {
          method: 'PUT',
          body: JSON.stringify(partial),
        }),
    },

    db: {
      getInfo: () => apiJson('/api/db/info'),
      backup: async () => {
        const res = await fetch('/api/db/backup');
        if (!res.ok) throw new Error(`Backup failed (${res.status})`);
        const blob = await res.blob();
        const fileName = `project-management-backup-${new Date().toISOString().slice(0, 10)}.sqlite`;
        triggerDownload(blob, fileName);
        return { saved: true, filePath: fileName };
      },
      restore: async () => {
        const files = await pickFilesFromBrowser('.sqlite,.db', false);
        if (files.length === 0) return { restored: false };
        const file = files[0];
        const buf = await file.arrayBuffer();
        const res = await fetch('/api/db/restore', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            ...(isReadOnlySession() ? { 'X-PM-ReadOnly': '1' } : {}),
          },
          body: buf,
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw new Error(text || `Restore failed (${res.status})`);
        }
        const json = (await res.json()) as { restored: boolean };
        return { restored: Boolean(json.restored), filePath: file.name };
      },
    },

    share: {
      getInfo: () => apiJson<ShareInfo>('/api/share/info'),
      subscribeEvents: (onEvent: (event: LiveSyncEvent) => void) => {
        if (typeof EventSource === 'undefined') return () => {};
        const es = new EventSource('/api/events');
        es.onmessage = (msg) => {
          try {
            const parsed = JSON.parse(msg.data) as LiveSyncEvent;
            onEvent(parsed);
          } catch {
            // ignore malformed frames
          }
        };
        return () => {
          es.close();
        };
      },
    },
  };
}

export function ensureWebBridge(): void {
  if (typeof window !== 'undefined' && !window.voxpilot) {
    window.voxpilot = createWebBridge();
  }
}
