type WorkspaceRequest = <T>(path: string, options?: RequestInit) => Promise<T>;

export type WorkspaceStorage = {
  hydrate(keys: readonly string[]): Promise<void>;
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
  flush(): Promise<void>;
};

type PendingOperation = { kind: 'save'; value: string } | { kind: 'delete' };

function readLegacy(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function removeLegacy(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    return;
  }
}

export function createWorkspaceStorage(request: WorkspaceRequest, onError: () => void): WorkspaceStorage {
  const cache = new Map<string, string>();
  const pending = new Map<string, PendingOperation>();
  const running = new Map<string, Promise<void>>();
  const notified = new Set<string>();

  function reportError(key: string) {
    if (notified.has(key)) return;
    notified.add(key);
    onError();
  }

  async function migrateLegacy(key: string) {
    const legacy = readLegacy(key);
    if (legacy === null) return;
    cache.set(key, legacy);
    try {
      await request<null>('/api/workspace/save', {
        method: 'POST',
        body: JSON.stringify({ key, value: legacy }),
      });
      removeLegacy(key);
    } catch {
      reportError(key);
    }
  }

  async function hydrate(keys: readonly string[]) {
    await Promise.all(keys.map(async key => {
      try {
        const remote = await request<string | null>('/api/workspace/load', {
          method: 'POST',
          body: JSON.stringify({ key }),
        });
        if (typeof remote === 'string') {
          cache.set(key, remote);
          removeLegacy(key);
          return;
        }
      } catch {
        const legacy = readLegacy(key);
        if (legacy !== null) {
          cache.set(key, legacy);
          return;
        }
        reportError(key);
        return;
      }
      await migrateLegacy(key);
    }));
  }

  function runKeyQueue(key: string) {
    if (running.has(key)) return;
    const task = (async () => {
      while (pending.has(key)) {
        const operation = pending.get(key) as PendingOperation;
        pending.delete(key);
        try {
          if (operation.kind === 'save') {
            await request<null>('/api/workspace/save', {
              method: 'POST',
              body: JSON.stringify({ key, value: operation.value }),
            });
          } else {
            removeLegacy(key);
            await request<null>('/api/workspace/delete', {
              method: 'POST',
              body: JSON.stringify({ key }),
            });
          }
          notified.delete(key);
        } catch {
          reportError(key);
        }
      }
      running.delete(key);
    })();
    running.set(key, task);
  }

  function get(key: string) {
    return cache.get(key) ?? null;
  }

  function set(key: string, value: string) {
    if (cache.get(key) === value) return;
    cache.set(key, value);
    pending.set(key, { kind: 'save', value });
    runKeyQueue(key);
  }

  function remove(key: string) {
    cache.delete(key);
    pending.set(key, { kind: 'delete' });
    runKeyQueue(key);
  }

  async function flush() {
    await Promise.all([...running.values()]);
  }

  return { hydrate, get, set, remove, flush };
}
