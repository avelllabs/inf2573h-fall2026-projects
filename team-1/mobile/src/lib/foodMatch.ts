// Word matching for food names, shared by the pixel sprites and the theme art.
const WORD_CHAR = /[a-z0-9]/;

// Where `keyword` ends in `name` as a whole word (plurals allowed), or -1.
// A trailing * matches a word prefix instead: 'strawberr*' finds "strawberries".
export function matchEnd(name: string, keyword: string): number {
  const prefix = keyword.endsWith('*');
  const stem = prefix ? keyword.slice(0, -1) : keyword;
  const forms = prefix ? [stem] : [stem, `${stem}s`, `${stem}es`, ...(stem.endsWith('y') ? [`${stem.slice(0, -1)}ies`] : [])];
  let end = -1;
  for (const form of forms) {
    for (let i = name.indexOf(form); i >= 0; i = name.indexOf(form, i + 1)) {
      const after = name[i + form.length];
      const startsWord = i === 0 || !WORD_CHAR.test(name[i - 1]);
      const endsWord = prefix || after === undefined || !WORD_CHAR.test(after);
      if (startsWord && endsWord) end = Math.max(end, i + form.length);
    }
  }
  return end;
}
