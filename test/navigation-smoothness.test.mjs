import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const tick = (ms = 10) => new Promise(resolve => setTimeout(resolve, ms));

for (const dir of ['src', 'mobile-src']) {
  test(`${dir}: preloaded views render without suspending`, async () => {
    const { preloadable } = await import(`../${dir}/page-cache.mjs`);
    let calls = 0;
    const View = preloadable(async () => { calls += 1; return { default: ({ text }) => createElement('p', null, text) }; });
    assert.equal(View.isReady(), false);
    await Promise.all([View.preload(), View.preload()]);
    assert.equal(calls, 1);
    assert.equal(View.isReady(), true);
    assert.equal(renderToString(createElement(View, { text: 'ready' })), '<p>ready</p>');
  });

  test(`${dir}: a failed preload can be retried`, async () => {
    const { preloadable } = await import(`../${dir}/page-cache.mjs`);
    let fail = true;
    const View = preloadable(async () => {
      if (fail) throw new Error('offline');
      return { default: () => null };
    });
    await assert.rejects(View.preload(), /offline/);
    fail = false;
    await View.preload();
    assert.equal(View.isReady(), true);
  });

  test(`${dir}: navigation waits for the next view and keeps only the latest request`, async () => {
    const { createNavigator } = await import(`../${dir}/page-cache.mjs`);
    const committed = [];
    const pending = {};
    const go = createNavigator(target => (target === 'home' ? null : new Promise(resolve => { pending[target] = resolve; })),
      target => committed.push(target));
    const first = go('papers', () => committed.push('before-papers'));
    const second = go('notes', () => committed.push('before-notes'));
    assert.deepEqual(committed, []);
    pending.notes();
    pending.papers();
    await Promise.all([first, second]);
    assert.deepEqual(committed, ['before-notes', 'notes']);
    void go('home');
    assert.equal(committed.at(-1), 'home');

    const stalled = [];
    await createNavigator(() => new Promise(() => {}), target => stalled.push(target), { timeout: 5 })('studio');
    await createNavigator(() => Promise.reject(new Error('x')), target => stalled.push(target))('tasks');
    assert.deepEqual(stalled, ['studio', 'tasks']);
  });

  test(`${dir}: page cache warms once and keeps fresher writes`, async () => {
    const cache = await import(`../${dir}/page-cache.mjs`);
    cache.clearPageCache();
    let fetches = 0;
    const fetcher = async () => { fetches += 1; await tick(); return ['old']; };
    const warm = cache.warmPageCache('notes', fetcher);
    assert.equal(cache.warmPageCache('notes', fetcher), warm);
    cache.writePageCache('notes', ['new']);
    await warm;
    assert.equal(fetches, 1);
    assert.deepEqual(cache.readPageCache('notes'), ['new']);
    assert.equal(await cache.warmPageCache('broken', () => { throw new Error('nope'); }), undefined);
    assert.equal(cache.hasPageCache('broken'), false);
    cache.clearPageCache();
  });

  test(`${dir}: routes and pages no longer flash loading text`, async () => {
    const routes = await import(`../${dir}/route-loaders.mjs`);
    assert.equal(routes.prepareRoute('inbox'), null);
    assert.deepEqual(Object.keys(routes.prefetchProps('notes')).sort(), ['onFocus', 'onPointerDown', 'onPointerEnter', 'onTouchStart']);
    const main = read(`${dir}/main.jsx`);
    assert.match(main, /createNavigator\(prepareRoute, commitMode\)/);
    assert.doesNotMatch(main, /正在加载…|正在读取偏好设置…/);
    for (const file of ['paper-library.jsx', 'notes-library.jsx', 'research-dashboard.jsx', 'studio.jsx', 'agent-workbench.jsx', 'preferences.jsx']) {
      const code = read(`${dir}/${file}`);
      assert.match(code, /export (async )?function warmPage\(/, file);
      assert.doesNotMatch(code, /正在加载…|正在读取任务…|正在加载笔记…|正在读取文献…/, file);
    }
    assert.doesNotMatch(read(`${dir}/paper-library.jsx`), /\blazy\(/);
  });

  test(`${dir}: startup data is requested before the workspace mounts`, async () => {
    const { earlyRequest } = await import(`../${dir}/page-cache.mjs`);
    const entry = earlyRequest(async () => ['idea']);
    assert.equal(entry.done, false);
    await entry.promise;
    assert.equal(entry.done, true);
    assert.deepEqual(entry.value, ['idea']);
    const failed = earlyRequest(() => { throw new Error('offline'); });
    await assert.rejects(failed.promise, /offline/);
    assert.equal(failed.done, false);
    const main = read(`${dir}/main.jsx`);
    assert.match(main, /ideas: earlyRequest\(\(\) => api\.list\(\)\)/);
    assert.match(main, /useLayoutGlide\(workbenchRef/);
    assert.match(main, /useClosingPanel\(inspector, dockRef\)/);
  });

  test(`${dir}: switches and comparisons avoid mount-time layout work and loading flashes`, () => {
    assert.doesNotMatch(read(`${dir}/ui/motion-switch.jsx`), /layoutId/);
    assert.doesNotMatch(read(`${dir}/paper-compare.jsx`), /compare-loading/);
    assert.match(read(`${dir}/latex-writing.jsx`), /readPageCache\('latex-pdf'\)/);
  });
}

test('mobile comparison and LaTeX layouts stay stable on narrow screens', () => {
  const compare = read('mobile-src/paper-compare.jsx');
  assert.match(compare, /compare-tool" disabled=\{!shown\}/);
  assert.doesNotMatch(compare, /\{shown && <button/);
  assert.match(read('mobile-src/paper-library.css'), /grid-template-rows: auto minmax\(0, 1fr\);/);
  assert.match(read('mobile-src/latex-writing.css'), /@container workspace \(max-width: 780px\) \{\s*\.latex-writing/);
});

test('navigation helpers stay identical across desktop and mobile', () => {
  for (const file of ['page-cache.mjs', 'route-loaders.mjs', 'ui/page-skeleton.jsx', 'workspace-motion.css', 'layout-glide.mjs', 'ui/motion-switch.jsx']) {
    assert.equal(read(`mobile-src/${file}`), read(`src/${file}`), file);
  }
});
