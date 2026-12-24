// React does not send the name and value of a button that has a server action of its own: such a button must be an ActionButton.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const files = readdirSync('src', { recursive: true }).map(String).filter((f) => f.endsWith('.tsx'));

/** The opening tags of plain buttons, to their real end (a ">" inside {…} or quotes does not close them). */
function buttons(text) {
  const out = [];
  for (const m of text.matchAll(/<(button|input)\b/g)) {
    let depth = 0, quote = '', i = m.index + m[0].length;
    for (; i < text.length; i++) {
      const c = text[i];
      if (quote) { if (c === quote) quote = ''; } else if ('"\'`'.includes(c)) quote = c;
      else if (c === '{') depth++; else if (c === '}') depth--; else if (c === '>' && !depth) break;
    }
    out.push(text.slice(m.index, i + 1));
  }
  return out;
}

test('no plain button carries both its own action and a choice', () => {
  assert.equal(buttons('<button formAction={(f) => go(f)} name="op" value="lock">x</button>').filter((t) => /formAction=/.test(t) && /\sname=/.test(t)).length, 1, 'the search itself works');
  const lost = files.flatMap((f) => buttons(readFileSync(`src/${f}`, 'utf8')).filter((t) => /\sformAction=/.test(t) && /\sname=/.test(t)).map((t) => `${f}: ${t.slice(0, 120)}`));
  assert.deepEqual(lost, []);
});

test('the pressed button switches on its own hidden field only', () => {
  const code = readFileSync('src/components/ActionButton.tsx', 'utf8');
  assert.match(code, /type="hidden" name=\{name\} value=\{value\} disabled/);
  assert.match(code, /f\.disabled = false/);
});
