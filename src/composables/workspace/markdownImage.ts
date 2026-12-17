export function createMarkdownImagePattern() {
  return /!\[([^\]]*)\]\(([^)\n]+)\)|<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
}

/// 解析 Markdown 图片目标地址，兼容含空格地址与可选标题
export function markdownImageURL(markdownDestination?: string, htmlURL?: string) {
  if (markdownDestination) {
    const value = markdownDestination.trim();
    const angle = /^<([^>]+)>/.exec(value);
    if (angle) return angle[1].trim();
    const titled = /^([\s\S]*?)\s+"[^"]*"$/.exec(value);
    return (titled ? titled[1] : value).trim();
  }
  return (htmlURL || '').trim();
}
