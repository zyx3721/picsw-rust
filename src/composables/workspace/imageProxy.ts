import { createMarkdownImagePattern, markdownImageURL } from './markdownImage';

export function isGithubImageURL(value: string) {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host.includes('githubusercontent.com') || host.includes('github.com');
  } catch {
    return false;
  }
}

export function normalizeProxyURL(value: string) {
  const trimmed = value.trim() || 'https://gh-proxy.com/';
  return trimmed.endsWith('/') ? trimmed : trimmed + '/';
}

export function withGithubProxy(content: string, proxyURL: string) {
  const normalizedProxy = normalizeProxyURL(proxyURL);
  return content.replace(createMarkdownImagePattern(), (raw, _alt: string, markdownURL?: string, htmlURL?: string) => {
    const url = markdownImageURL(markdownURL, htmlURL);
    if (!url || !isGithubImageURL(url) || url.startsWith(normalizedProxy)) return raw;
    return raw.replace(url, normalizedProxy + url);
  });
}
