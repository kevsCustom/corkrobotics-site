import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { PUBLIC_FILES } from './build-launch-pages.mjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const script = await read('assets/js/engineering.js');
const page = await read('engineering.html');

test('the service is published and linked from every main menu and the two discovery pages', async () => {
  assert.ok(PUBLIC_FILES.includes('engineering.html'));
  assert.match(await read('sitemap.xml'), /<loc>https:\/\/corkrobotics.com\/engineering<\/loc>/);
  const schema = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(schema['@type'], 'Service');
  assert.equal(schema.url, 'https://corkrobotics.com/engineering');
  for (const file of PUBLIC_FILES.filter(path => path.endsWith('.html'))) {
    const html = await read(file);
    const menu = html.match(/<nav id="site-nav"[^>]*>([\s\S]*?)<\/nav>/);
    if (menu) assert.equal(menu[1].match(/href="\/engineering"/g)?.length, 1, file);
    if (['index.html', 'projects.html'].includes(file)) {
      assert.match(html.match(/<main\b[\s\S]*?<\/main>/)[0], /href="\/engineering"/);
    }
  }
});

function fixture(clipboard) {
  const fields = {};
  for (const [, id] of page.matchAll(/\bid="([^"]+)"/g)) {
    const events = {};
    fields[id] = {
      events, value: '', addEventListener(name, listener) { events[name] = listener; },
      setCustomValidity(error) { this.error = error; }, focus() {}, select() {},
    };
  }
  const mail = page.match(/id="design-email" href="([^"]+)">([^<]+)</);
  fields['design-email'].href = mail[1];
  fields['design-email'].textContent = mail[2];
  fields.scope.value = 'A working prototype';
  const form = fields['design-brief'];
  form.reportValidity = () => !fields.task.error;
  const drafts = [];
  runInNewContext(script, {
    document: { getElementById: id => fields[id] },
    window: { location: { assign: url => drafts.push(new URL(url)) } },
    navigator: { clipboard },
  });
  const submit = () => {
    let prevented = false;
    form.events.submit({ preventDefault() { prevented = true; } });
    assert.ok(prevented);
  };
  return { fields, form, drafts, submit, copy: fields['copy-brief'].events.click };
}

test('email is available without JS, with no form data sent to launch or analytics', () => {
  assert.match(page, /<form id="design-brief" hidden/);
  assert.match(page, /<noscript>[\s\S]*?Email me/);
  assert.doesNotMatch(page, /\/api\/launch|<form[^>]+action=|<(?:input|textarea|select) [^>]*name=/);
  assert.doesNotMatch(script, /fetch\(|sendBeacon|localStorage|sessionStorage|gtag\(|dataLayer/);
});

test('only the body includes customer details and special characters cannot change the recipient', () => {
  const { fields, drafts, submit } = fixture();
  fields.task.value = '   ';
  submit();
  assert.equal(drafts.length, 0);
  fields.task.value = 'Rotate 90° &bcc=elsewhere@example.invalid?\n#2 + 10%';
  fields.timing.value = 'Before July';
  submit();
  assert.equal(drafts.length, 1);
  const [link] = drafts;
  assert.equal(link.protocol, 'mailto:');
  assert.equal(link.pathname, 'support@corkrobotics.com');
  assert.deepEqual([...link.searchParams.keys()], ['subject','body']);
  assert.equal(link.searchParams.get('subject'), 'Machine design inquiry');
  const text = link.searchParams.get('body');
  assert.ok(text.includes(fields.task.value.replace('\n','\r\n')));
  assert.match(text, /A working prototype\r\nTiming: Before July/);
  assert.doesNotMatch(text, /Budget:/);
});

test('copy supports webmail, preserves the budget and offers manual selection without clipboard access', async () => {
  let copied;
  const clipboard = { writeText: async text => { copied = text; } };
  const { fields, copy, form } = fixture(clipboard);
  fields.task.value = 'Hold this part in place';
  fields.budget.value = 'USD 2000';
  await copy();
  assert.match(copied, /Budget: USD 2000/);
  clipboard.writeText = async () => { throw new Error('denied'); };
  await copy();
  assert.equal(fields['manual-copy'].hidden, false);
  assert.equal(fields['brief-text'].value, copied);
  form.events.input();
  assert.equal(fields['manual-copy'].hidden, true);
  assert.equal(fields['brief-text'].value, '');
});

test('a long international brief stays intact when the encoded mail link would be oversized', () => {
  const { fields, drafts, submit } = fixture();
  fields.task.value = '旋转'.repeat(500);
  submit();
  assert.equal(drafts.length, 0);
  assert.equal(fields['manual-copy'].hidden, false);
  assert.ok(fields['brief-text'].value.includes(fields.task.value));
});
