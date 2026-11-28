import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatSummaryMarkdown } from '../../src/report/summary.js';

const finding = (subject, reasons) => ({ kind: 'new-origin', key: `new-origin|${subject}|*`, severity: 'high', site: 'https://shop.example', page: '*', profiles: ['desktop'], subject, reasons, evidence: [], seenOn: ['/checkout'] });

test('the job summary shows page text as text: no links, mentions, HTML or broken table cells', () => {
  const evil = 'https://evil.example/a.js|[x](https://phish.example)';
  const md = formatSummaryMarkdown({ findings: [finding(evil, ['a script from https://evil.example, ping @octocat <img src=x onerror=alert(1)>'])], held: [], info: [], inconclusive: [{ page: '/x', profile: 'desktop', reason: '<b>hi</b>' }], drill: null, notes: ['see https://evil.example/note'] }, { diffs: [{ subject: '<script>x</script>', full: '```diff\n+x\n```' }] });
  const row = md.split('\n').find((l) => l.startsWith('| high'));
  assert.equal(row.split(/(?<!\\)\|/).length - 2, 5, row);
  const outside = md.replace(/(`+)[\s\S]*?\1/g, '');
  assert.ok(!/https:\/\/(evil|phish)/.test(outside), outside);
  assert.ok(!/(^|[^\w])@octocat/.test(outside));
  assert.ok(!/<img|<b>|<script>/.test(outside));
});

test('the job summary stays under GitHub\'s 1 MiB limit, leaving out whole code sections', () => {
  const report = { findings: [finding('https://shop.example/a.js', ['x'])], held: [], info: [], inconclusive: [], drill: null, notes: [] };
  const big = (i) => ({ subject: `https://shop.example/${i}.js`, full: `\`\`\`js\n${`var x${i} = "é";\n`.repeat(20000)}\`\`\`` });
  const md = formatSummaryMarkdown(report, { diffs: Array.from({ length: 30 }, (_, i) => big(i)) });
  assert.ok(Buffer.byteLength(md) <= 1024 * 1024, `${Buffer.byteLength(md)} bytes`);
  assert.match(md, /\| high \|/, 'the findings table is kept');
  assert.equal((md.match(/<details>/g) ?? []).length, (md.match(/<\/details>/g) ?? []).length, 'no code section is cut in half');
  assert.match(md, /\d+ code sections? left out/);
  const small = formatSummaryMarkdown(report, { diffs: [big(1)].map((d) => ({ ...d, full: '```js\nx\n```' })) });
  assert.doesNotMatch(small, /left out/);
});
