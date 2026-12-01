'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const {execFileSync, spawn} = require('node:child_process');
const {setTimeout: delay} = require('node:timers/promises');
const {chromium} = require('playwright');

const repo = path.resolve(__dirname, '..');
const formal = '调研项目管理工具市场，比较竞品与替代方案';
const phrase = '看看别人都怎么做、怎么收费';
const paraphrase = '想知道同行是怎样做的、价格怎么定';

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  return port;
}

async function main() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-center-phrases-'));
  const profile = path.join(directory, 'demo');
  const skills = path.join(profile, '.codex', 'skills');
  const env = {...process.env, CODEX_HOME: path.dirname(skills), SKILL_CENTER_HOME: path.join(profile, 'center'), PYTHONIOENCODING: 'utf-8'};
  delete env.SKILL_PROJECT_ROOTS;
  const port = await freePort();
  const origin = 'http://127.0.0.1:' + port;
  const requests = new Set();
  const errors = [];
  const capture = process.argv.includes('--capture') && env.SKILL_CAPTURE_DIR;
  let demo, demoExit, browser, page;

  function cli(...args) {
    execFileSync(env.PYTHON || 'python', [path.join(repo, 'scripts', 'skill_center.py'), ...args], {env, windowsHide: true, timeout: 25000});
  }
  async function start() {
    demo = spawn(env.PYTHON || 'python', [path.join(repo, 'scripts', 'demo.py'), '--profile', profile, '--port', String(port)],
      {env, windowsHide:true, stdio:['ignore', 'ignore', 'inherit']});
    demoExit = new Promise(resolve => {
      demo.once('error', resolve);
      demo.once('close', resolve);
    });
    let ready = false;
    for (let i = 0; i < 100 && demo.exitCode === null; i++) {
      try { ready = (await fetch(origin + '/api/health', {signal: AbortSignal.timeout(500)})).ok; } catch {}
      if (ready) break;
      await delay(100);
    }
    assert.ok(ready, 'the isolated demo must start');
    browser = await chromium.launch({channel: env.PLAYWRIGHT_CHANNEL || undefined});
    page = await browser.newPage({viewport: {width: 1024, height: 800}});
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => requests.add(request.method() + ' ' + request.url()));
    await page.goto(origin + '/my-skills.html');
    await page.locator('.cap-row').first().waitFor();
    await page.getByRole('button', {name: '按任务找能力', exact: true}).click();
  }
  async function stop() {
    if (browser) { await browser.close(); browser = undefined; }
    if (!demo) return;
    if (demo.exitCode === null) cli('stop');
    const status = await Promise.race([demoExit, delay(8000, 'timeout', {ref:false})]);
    assert.equal(status, 0, 'the demo must stop before reopening this profile');
    demo = undefined;
  }
  async function search(text) {
    await page.getByLabel('你想完成什么').fill(text);
    await page.getByRole('button', {name: '找适合的能力'}).click();
    await page.locator('.finder-candidate, .finder-empty').first().waitFor();
    return page.locator('.finder-skill-name').allTextContents();
  }
  async function choose(name, button = '我想用的是这个 Skill', wording = phrase) {
    await page.getByRole('button', {name: button, exact: true}).click();
    assert.equal(await page.locator('#phrase-text').textContent(), wording);
    const option = page.locator('#phrase-skill option').filter({hasText: name});
    await page.getByLabel('已安装的 Skill', {exact: true}).selectOption(await option.getAttribute('value'));
    await page.getByRole('button', {name: '保存并准备任务'}).click();
    await page.locator('#task-preview').waitFor();
    if (await page.locator('#task-incoming').isVisible()) {
      assert.ok((await page.locator('#task-incoming').innerText()).includes(wording));
      await page.locator('#task-use-incoming').click();
    }
    assert.equal(await page.locator('#task-goal').inputValue(), wording);
    const brief = await page.locator('#task-preview').inputValue();
    assert.ok(brief.includes('$' + name) && brief.includes(wording));
    await page.locator('#task-back').click();
  }
  async function rescan(count) {
    await page.locator('[data-finder-back]').first().click();
    await page.locator('#search').fill('');
    const scan = page.waitForResponse(response => response.url() === origin + '/api/scan' && response.request().method() === 'POST');
    await page.getByRole('button', {name: '刷新本地索引'}).click();
    assert.equal((await scan).status(), 200);
    await page.waitForFunction(expected => !document.querySelector('#scan').disabled && document.querySelectorAll('.cap-row').length === expected, count);
    await page.getByRole('button', {name: '按任务找能力', exact: true}).click();
  }
  try {
    await start();
    const control = await search(formal);
    const saveKnown = '记住这句话要用的 Skill';
    assert.equal(await page.getByRole('button', {name:saveKnown, exact:true}).count(), 1);
    await choose('market-research', saveKnown, formal);
    assert.deepEqual(await search(formal), ['market-research']);
    await page.getByRole('button', {name:'删除这条叫法'}).click();
    await page.getByRole('button', {name:saveKnown, exact:true}).waitFor();
    const empty = await search(phrase);
    assert.deepEqual(control, ['market-research']);
    assert.deepEqual(empty, []);
    console.log(JSON.stringify({formal, control, phrase, empty}));
    const before = await search(paraphrase);
    assert.deepEqual(before, []);
    await search(phrase);
    await page.setViewportSize({width:390, height:844});
    await page.getByRole('button', {name: '我想用的是这个 Skill', exact: true}).click();
    assert.equal(await page.locator('#phrase-save').isDisabled(), true);
    assert.deepEqual((await page.locator('#phrase-skill option').allTextContents()).slice(1).map(text => text.split(' · ')[0]),
      ['market-research', 'project-readme', 'web-ui-review']);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    if (capture) {
      fs.mkdirSync(capture, {recursive:true});
      await page.locator('#phrase-editor').screenshot({path:path.join(capture, 'phrase-picker.png')});
    }
    await page.getByRole('button', {name: '取消', exact: true}).click();
    assert.deepEqual(await search(phrase), []);
    await choose('market-research');

    // Close both processes. The next page has a fresh browser profile and the same local database.
    await stop();
    await start();
    const afterRestart = await search(phrase);
    assert.deepEqual(afterRestart, ['market-research']);
    const reason = await page.locator('.finder-reason').first().innerText();
    assert.equal(reason, '这是你上次为这句话选的 Skill');
    if (capture) await page.locator('.finder-candidate').first().screenshot({path:path.join(capture, 'phrase-after-restart.png')});
    const similar = await search(paraphrase);
    assert.deepEqual(similar, ['market-research']);
    const similarReason = await page.locator('.finder-reason').first().innerText();
    assert.ok(similarReason.includes(phrase));
    assert.notEqual(similarReason, reason);
    if (capture) await page.locator('.finder-candidate').first().screenshot({path:path.join(capture, 'similar-phrase.png')});
    await page.locator('[data-finder-choose]').first().click();
    await page.locator('#task-workspace').waitFor({state:'visible'});
    assert.equal(await page.locator('#task-goal').inputValue(), paraphrase);
    assert.ok((await page.locator('#task-preview').inputValue()).includes('$market-research'));
    await page.locator('#task-back').click();
    assert.deepEqual(await page.locator('#remembered-list button').allTextContents(), [phrase]);
    const ownPricing = await search('帮我给自己的网店定价');
    assert.deepEqual(ownPricing, []);
    console.log(JSON.stringify({afterRestart, reason, paraphrase, recommendations:similar, similarReason, ownPricing}));

    // An inferred suggestion can be corrected without changing the original phrase.
    await search(paraphrase);
    await choose('web-ui-review', '为这句新说法选择 Skill', paraphrase);
    assert.deepEqual(await search(paraphrase), ['web-ui-review']);
    assert.equal(await page.locator('.finder-reason').innerText(), reason);
    assert.deepEqual(await search(phrase), ['market-research']);
    const ambiguous = await search('别家的价格和做法');
    assert.deepEqual(new Set(ambiguous), new Set(['market-research', 'web-ui-review']));
    assert.match(await page.locator('.finder-result-note').innerText(), /选过不同的 Skill/);
    await search(paraphrase);
    await page.getByRole('button', {name:'删除这条叫法'}).click();
    await page.getByRole('button', {name:'为这句新说法选择 Skill'}).waitFor();
    assert.deepEqual(await search(paraphrase), ['market-research']);
    await page.locator('[data-finder-back]').first().click();
    await page.locator('#search').fill(paraphrase);
    assert.ok((await page.locator('.cap-row').first().innerText()).includes(similarReason));
    await page.locator('#search').fill(phrase);
    assert.ok((await page.locator('.cap-row').first().innerText()).includes(reason));
    await page.locator('#search').press('Enter');
    await page.locator('.finder-candidate').waitFor();
    await choose('web-ui-review', '改选 Skill');
    assert.deepEqual(await search(paraphrase), ['web-ui-review']);
    assert.deepEqual(await search(phrase), ['web-ui-review']);
    await page.getByRole('button', {name: '删除这条叫法'}).click();
    await page.locator('.finder-empty').waitFor();
    await stop();
    await start();
    assert.deepEqual(await search(phrase), []);
    assert.deepEqual(await search(paraphrase), []);
    await search(phrase);
    console.log(JSON.stringify({reassigned: 'web-ui-review', afterDeleteAndRestart: []}));

    await choose('market-research');
    const challenger = path.join(skills, 'pricing-notes');
    fs.mkdirSync(challenger);
    fs.writeFileSync(path.join(challenger, 'SKILL.md'),
      '---\nname: pricing-notes\ndescription: 看看别人都怎么做、怎么收费，记录收费方式。\n---\n');
    await rescan(4);
    const afterInstall = await search(phrase);
    assert.deepEqual(afterInstall, ['market-research', 'pricing-notes']);
    assert.equal(await page.locator('.finder-reason').first().innerText(), reason);

    fs.unlinkSync(path.join(skills, 'market-research', 'SKILL.md'));
    assert.ok(!(await search(paraphrase)).includes('market-research'));
    await page.locator('[data-finder-back]').first().click();
    await page.locator('#search').fill(phrase);
    await page.waitForFunction(() => document.querySelector('#skills-list').getAttribute('aria-busy') === 'false');
    assert.ok(!(await page.locator('#skills-list').innerText()).includes(reason));
    await page.locator('#search').press('Enter');
    assert.deepEqual(await search(phrase), ['pricing-notes'], 'an open page must not recommend an uninstalled target');
    await rescan(3);
    await stop();
    await start();
    assert.ok(!(await search(paraphrase)).includes('market-research'));
    const afterUninstall = await search(phrase);
    assert.deepEqual(afterUninstall, ['pricing-notes']);
    assert.ok(!(await page.locator('.finder-reason').innerText()).includes(reason));
    assert.ok((await page.locator('#finder-choice-actions').innerText()).includes('已不在当前安装列表'));
    await page.getByRole('button', {name:'改选 Skill'}).click();
    assert.equal(await page.locator('#phrase-skill option').filter({hasText:'market-research'}).count(), 0);
    await page.getByRole('button', {name:'取消', exact:true}).click();
    await page.getByRole('button', {name:'删除这条叫法'}).click();
    await page.locator('#remembered-phrases').waitFor({state:'hidden'});
    assert.deepEqual(await search(phrase), ['pricing-notes']);
    const usage = await page.evaluate(async () => (await (await fetch('/api/usage')).json()).events.length);
    assert.equal(usage, 0);
    console.log(JSON.stringify({afterInstall, afterUninstall, recordedInvocations: usage}));
    assert.deepEqual(errors, []);
    const external = [...requests].filter(entry => !entry.split(' ')[1].startsWith(origin + '/'));
    assert.deepEqual(external, []);
    assert.equal(requests.has('POST ' + origin + '/api/usage'), false);
    console.log('Browser handoff only. No external requests or recorded invocations.');
  } finally {
    await stop();
    if (path.dirname(directory) === path.resolve(os.tmpdir()) && path.basename(directory).startsWith('skill-center-phrases-')) {
      fs.rmSync(directory, {recursive: true, force: true, maxRetries: 3});
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
