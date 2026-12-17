export type MessageBlock = { kind: 'paragraph' | 'heading' | 'code'; text: string } | { kind: 'list'; items: { marker: string; text: string }[] };
/** A deliberately small text grammar. Unsupported Markdown/HTML remains inert, visible text. */
export function parseCoachMessage(value: string): MessageBlock[] {
  const result: MessageBlock[] = []; let paragraph: string[] = []; let code: string[] | null = null;
  const flush = () => { if (paragraph.length) { result.push({ kind: 'paragraph', text: paragraph.join('\n') }); paragraph = []; } };
  for (const line of value.replace(/\r\n?/g, '\n').split('\n')) {
    if (/^\s*```/.test(line)) { flush(); if (code) { result.push({ kind: 'code', text: code.join('\n') }); code = null; } else code = []; continue; }
    if (code) { code.push(line); continue; }
    if (!line.trim()) { flush(); continue; }
    const heading = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) { flush(); result.push({ kind: 'heading', text: heading[1] }); continue; }
    const item = /^\s{0,3}([-*•]|\d{1,3}[.)])\s+(.+)$/.exec(line);
    if (item) {
      flush(); const prior = result.at(-1); const next = { marker: /^\d/.test(item[1]) ? item[1] : '•', text: item[2] };
      if (prior?.kind === 'list') prior.items.push(next); else result.push({ kind: 'list', items: [next] });
      continue;
    }
    paragraph.push(line);
  }
  flush(); if (code) result.push({ kind: 'code', text: code.join('\n') });
  return result;
}
export type MessageSpan = { text: string; kind: 'text' | 'strong' | 'code' };
export function parseCoachInline(value: string): MessageSpan[] {
  const result: MessageSpan[] = []; const pattern = /\*\*([^*\n]+)\*\*|`([^`\n]+)`/g; let start = 0;
  for (const match of value.matchAll(pattern)) {
    const index = match.index!; if (index > start) result.push({ kind: 'text', text: value.slice(start, index) });
    result.push({ kind: match[1] === undefined ? 'code' : 'strong', text: match[1] ?? match[2] }); start = index + match[0].length;
  }
  if (start < value.length) result.push({ kind: 'text', text: value.slice(start) });
  return result;
}
