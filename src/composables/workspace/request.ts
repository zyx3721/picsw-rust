import { invoke } from '@tauri-apps/api/core';
import type { RequestError } from './types';
import { t } from '../../i18n';
import { localizeError } from '../../i18n/errorText';

type LocalImageUpload = { key: string; name: string; data: string; source_path?: string };

/// 更新下载等需要流式回调的路由：经 options.channel 透传 Tauri Channel
type RequestWithChannel = RequestInit & { channel?: unknown };

function normalizePath(path: string) {
  return path.startsWith('/') ? path : `/${path}`;
}

function parsePathId(path: string) {
  const segments = normalizePath(path).split('/').filter(Boolean);
  const last = segments[segments.length - 1] || '';
  const id = Number.parseInt(last, 10);
  return Number.isFinite(id) && id > 0 ? id : 0;
}

function toRequestError(error: unknown): RequestError {
  if (error instanceof Error) {
    error.message = localizeError(error.message);
    return error as RequestError;
  }
  const message = typeof error === 'string' && error ? localizeError(error) : t('msg.requestFailed');
  return new Error(message) as RequestError;
}

function readFileAsBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.slice(result.indexOf(',') + 1) : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error(t('msg.readImageFailed', { name: file.name })));
    reader.readAsDataURL(file);
  });
}

async function invokeLocalConvertTask<T>(formData: FormData): Promise<T> {
  const manifestRaw = formData.get('manifest');
  if (typeof manifestRaw !== 'string') throw new Error(t('msg.localManifestInvalid'));
  let manifest: unknown;
  try {
    manifest = JSON.parse(manifestRaw);
  } catch {
    throw new Error(t('msg.localManifestInvalid'));
  }
  const images: LocalImageUpload[] = [];
  const pathImagesRaw = formData.get('path_images');
  if (typeof pathImagesRaw === 'string') {
    try {
      const pathImages = JSON.parse(pathImagesRaw) as Array<{ key: string; name: string; source_path: string }>;
      for (const image of pathImages) {
        if (!image.key || !image.source_path) continue;
        images.push({ key: image.key, name: image.name, data: '', source_path: image.source_path });
      }
    } catch {
      throw new Error(t('msg.localManifestInvalid'));
    }
  }
  for (const [key, value] of formData.entries()) {
    if (key === 'manifest' || key === 'path_images' || !(value instanceof File)) continue;
    images.push({ key, name: value.name, data: await readFileAsBase64(value) });
  }
  return invoke<T>('create_local_convert_task', { manifest, images });
}

export function createWorkspaceRequest() {
  return async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
    try {
      if (options.body instanceof FormData) return await invokeLocalConvertTask<T>(options.body);

      const method = (options.method || 'GET').toUpperCase();
      const route = `${method} ${normalizePath(path)}`;
      const body = typeof options.body === 'string' && options.body ? JSON.parse(options.body) : {};

      switch (route) {
        case 'GET /api/picbed/types':
          return await invoke<T>('get_picbed_types');
        case 'POST /api/workspace/load':
          return await invoke<T>('load_workspace_state', { key: body.key || '' });
        case 'POST /api/workspace/save':
          return await invoke<T>('save_workspace_state', { key: body.key || '', value: body.value || '' });
        case 'POST /api/workspace/delete':
          return await invoke<T>('delete_workspace_state', { key: body.key || '' });
        case 'GET /api/picbed/configs':
          return await invoke<T>('list_configs');
        case 'POST /api/picbed/configs':
          return await invoke<T>('create_config', { req: body });
        case 'POST /api/picbed/configs/test':
          return await invoke<T>('test_config_draft', { req: body });
        case 'POST /api/files/write':
          return await invoke<T>('write_text_file', { path: body.path || '', content: body.content || '' });
        case 'POST /api/files/scan-markdown':
          return await invoke<T>('scan_markdown_directory', {
            path: body.path || '',
            recursive: body.recursive === true,
          });
        case 'POST /api/files/replace-markdown':
          return await invoke<T>('replace_markdown_documents', {
            files: Array.isArray(body.files) ? body.files : [],
            backup: body.backup === true,
          });
        case 'POST /api/local/scan-images':
          return await invoke<T>('scan_image_directory', { path: body.path || '' });
        case 'GET /api/convert/records':
          return await invoke<T>('list_records');
        case 'GET /api/sync/github-client-id':
          return await invoke<T>('sync_github_client_id');
        case 'POST /api/sync/credential':
          return await invoke<T>('sync_save_credential', { plaintext: body.plaintext || '' });
        case 'POST /api/sync/credential/load':
          return await invoke<T>('sync_load_credential', { backend: body.backend || '' });
        case 'POST /api/sync/legacy-credential':
          return await invoke<T>('sync_load_legacy_credential', { ciphertext: body.ciphertext || '' });
        case 'POST /api/sync/github-device-flow/start':
          return await invoke<T>('github_device_flow_start', { clientId: body.client_id || '', scope: body.scope || null });
        case 'POST /api/sync/github-device-flow/poll':
          return await invoke<T>('github_device_flow_poll', { clientId: body.client_id || '', deviceCode: body.device_code || '' });
        case 'DELETE /api/sync/credential':
          return await invoke<T>('sync_delete_credential', { backend: body.backend || '' });
        case 'POST /api/sync/password-credential':
          return await invoke<T>('sync_save_sync_password', { plaintext: body.password || '' });
        case 'POST /api/sync/password-credential/load':
          return await invoke<T>('sync_load_sync_password', { backend: body.backend || '' });
        case 'DELETE /api/sync/password-credential':
          return await invoke<T>('sync_delete_sync_password', { backend: body.backend || '' });
        case 'DELETE /api/convert/records':
          return await invoke<T>('delete_records', { req: body });
        case 'POST /api/convert/tasks/cleanup':
          return await invoke<T>('cleanup_convert_tasks', { req: { ids: Array.isArray(body.ids) ? body.ids : [] } });
        case 'POST /api/convert/analyze':
          return await invoke<T>('analyze_markdown', { req: body });
        case 'POST /api/convert/tasks':
          return await invoke<T>('create_convert_task', { req: body });
        case 'POST /api/download/tasks':
          return await invoke<T>('create_download_task', { req: body });
        case 'GET /api/app/update-runtime':
          return await invoke<T>('get_update_runtime');
        case 'GET /api/app/update-latest':
          return await invoke<T>('get_update_latest');
        case 'POST /api/app/update/download':
          return await invoke<T>('download_update', {
            url: body.url || '',
            checksumUrl: body.checksum_url || '',
            assetName: body.asset_name || '',
            onProgress: (options as RequestWithChannel).channel,
          });
        case 'POST /api/app/update/apply':
          return await invoke<T>('apply_update', { filePath: body.file_path || '' });
        case 'POST /api/app/update/open':
          return await invoke<T>('open_update_package', { filePath: body.file_path || '' });
        default:
          break;
      }

      const normalized = normalizePath(path);
      const configIdMatch = normalized.match(/^\/api\/picbed\/configs\/(\d+)(\/(default|test))?$/);
      if (configIdMatch) {
        const id = Number.parseInt(configIdMatch[1], 10);
        const action = configIdMatch[3] || '';
        if (method === 'PUT' && action === 'default') return await invoke<T>('set_default_config', { id });
        if (method === 'POST' && action === 'test') return await invoke<T>('test_config_saved', { id });
        if (!action && method === 'PUT') return await invoke<T>('update_config', { id, req: body });
        if (!action && method === 'DELETE') return await invoke<T>('delete_config', { id });
      }

      if (method === 'GET' && /^\/api\/convert\/tasks\/\d+$/.test(normalized)) {
        return await invoke<T>('get_convert_task', { id: parsePathId(normalized) });
      }
      const taskActionMatch = normalized.match(/^\/api\/convert\/tasks\/(\d+)\/(resume|cancel)$/);
      if (method === 'POST' && taskActionMatch) {
        const id = Number.parseInt(taskActionMatch[1], 10);
        return await invoke<T>(taskActionMatch[2] === 'resume' ? 'resume_convert_task' : 'cancel_convert_task', { id });
      }
      if (method === 'GET' && /^\/api\/convert\/records\/\d+$/.test(normalized)) {
        return await invoke<T>('get_record', { id: parsePathId(normalized) });
      }

      throw new Error(t('msg.unsupportedRoute', { route }));
    } catch (error) {
      throw toRequestError(error);
    }
  };
}
