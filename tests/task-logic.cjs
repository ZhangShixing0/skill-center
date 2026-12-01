const assert=require('node:assert/strict');
const M=require('../assets/dashboard/assets/task-match.js');
const B=require('../assets/dashboard/assets/task-brief.js');
const skills=['project-readme','web-ui-review','market-research'].map((name,i)=>({id:String(i),name,is_present:1}));
let count=0;const check=(name,run)=>{run();count++;};
for(const [query,expected] of [['完善项目 README','project-readme'],['检查网页手机布局','web-ui-review'],['研究市场和竞品','market-research']])check(query,()=>assert.equal(M.recommend(skills,query)[0]?.skill.name,expected));
check('empty',()=>assert.deepEqual(M.recommend(skills,''),[]));
check('unknown',()=>assert.deepEqual(M.recommend(skills,'火星瞬间传送'),[]));
check('removed',()=>assert.deepEqual(M.recommend([{id:'gone',name:'project-readme',is_present:0}],'README'),[]));
check('deduplicate',()=>assert.equal(M.recommend([...skills,{id:'copy',name:'plugin:project-readme',is_present:1}],'README').length,1));
check('negative clause',()=>assert.equal(M.recommend(skills,'不要网页检查，只要完善 README')[0].skill.name,'project-readme'));
check('unavailable route falls back to user skills',()=>assert.equal(M.recommend([{id:'custom',name:'custom-market-analysis',description:'市场研究与竞品对比',is_present:1}],'市场研究竞品对比')[0]?.skill.id,'custom'));
check('adding a routed skill keeps an evidenced custom alternative', () => {
  const query = 'market pricing benchmark';
  const custom = {id: 'rates', name: 'rate-check', description: 'Compare pricing benchmark data from vendors.', is_present: 1};
  const market = skills[2];
  const names = results => results.map(match => match.skill.name);
  const beforeInstall = names(M.recommend([custom], query));
  assert.deepEqual(beforeInstall, ['rate-check']);
  for (const list of [[custom, market], [market, custom]]) {
    const results = M.recommend(list, query);
    assert.deepEqual(names(results), ['market-research', 'rate-check']);
    assert.equal(results[1].basis, '名称与用途文字匹配');
    assert.match(results[1].reason, /pricing、benchmark/);
  }
  if (process.argv.includes('--show-install-case')) {
    console.log('Query:', query);
    console.log('Custom skill only:', beforeInstall.join(', '));
    console.log('After adding market-research:', names(M.recommend([custom, market], query)).join(', '));
  }
  assert.deepEqual(names(M.recommend([market, custom], 'market, without pricing benchmark')), ['market-research']);
});
check('single weak words and partial English words do not fill routed results', () => {
  const tools = [
    skills[2],
    {id: 'one', name: 'invoice-totals', description: 'Compare vendor pricing.', is_present: 1},
    {id: 'partial', name: 'supermarket-map', description: 'Run benchmarking exercises.', is_present: 1},
    {id: 'repeated', name: 'pricing-tool', description: 'Show pricing.', is_present: 1},
    {id: 'filler', name: 'invoice-file', description: 'File the pricing report and archive it for next year.', is_present: 1},
  ];
  assert.deepEqual(M.recommend(tools, 'market pricing benchmark').map(x => x.skill.name), ['market-research']);
  assert.deepEqual(M.recommend(tools, 'the market pricing and benchmark for me').map(x => x.skill.name), ['market-research']);
  assert.deepEqual(M.recommend(tools, 'market pricing-tool').map(x => x.skill.name), ['market-research', 'pricing-tool']);
  const exact = {id: 'custom-market', name: 'market-pricing', is_present: 1};
  assert.deepEqual(M.recommend([skills[2], exact], 'market-pricing').map(x => x.skill.name), ['market-pricing', 'market-research']);
});
check('Chinese purpose terms keep a custom skill beside the market route', () => {
  const custom = {id: 'price', name: 'rate-check', description_zh: '核对收费方案。', is_present: 1};
  assert.deepEqual(M.recommend([skills[2], custom], '比较竞品收费方案').map(x => x.skill.name), ['market-research', 'rate-check']);
});
check('a busy query keeps curated results first and caps the list', () => {
  const tags = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa';
  const tools = ['analysis', 'planner', 'auditor', 'scorer'].map((name, i) => ({
    name, id: String(i + 10), display_name: tags, description: 'Vendor pricing benchmark', is_present: 1,
  }));
  const results = M.recommend([skills[2], ...tools], 'market pricing benchmark ' + tags);
  assert.equal(results[0].skill.name, 'market-research');
  assert.equal(results.length, 3);
  assert.equal(new Set(results.map(r => r.skill.name)).size, 3);
});
check('maximum three',()=>assert.ok(M.recommend(skills,'README 网页 市场').length<=3));
check('saved wording pins its current installation and keeps two ordinary alternatives', () => {
  const target = {name: 'custom-review', id: 'chosen', is_present: 1};
  const catalog = [...skills, target, {...target, id:'other-copy'}];
  const phrase = 'README 网页 市场';
  const choice = {phrase, skill_id: target.id, skill_name: target.name};
  const plain = M.recommend(catalog, phrase);
  const pinned = M.recommend(catalog, ' ' + phrase + ' ', choice);
  assert.deepEqual(pinned.map(c => c.skill.id), [target.id, ...plain.slice(0, 2).map(c => c.skill.id)]);
  assert.equal(pinned[0].reason, M.rememberedReason);
  assert.deepEqual(M.recommend(catalog.filter(s => s.id !== target.id), phrase, choice), plain);
  assert.deepEqual(M.recommend([...skills, {...target, name:'replacement'}], phrase, choice), plain);
});
const savedPhrase = '看看别人都怎么做、怎么收费';
const asChoice = (phrase, skill) => ({phrase, skill_id:skill.id, skill_name:skill.name, available:true});
const saved = asChoice(savedPhrase, skills[2]);
const paraphrase = '想知道同行是怎样做的、价格怎么定';
check('a saved task can be found without repeating its words', () => {
  assert.deepEqual(M.recommend(skills, paraphrase), []);
  for (const query of [paraphrase, '别家的做法和报价是怎样的', '打听一下其他公司都收多少钱', '对比一下其他商家的收费模式', '同行的商业模式和报价', 'How much do competitors charge?']) {
    const first = M.recommend(skills, query, [saved])[0];
    assert.equal(first?.skill.id, saved.skill_id, query);
    assert.equal(first.memoryKind, 'similar');
    assert.ok(first.reason.includes(savedPhrase));
    assert.notEqual(first.reason, M.rememberedReason);
  }
});
check('partial, negated, or differently directed tasks do not borrow the old choice', () => {
  for (const query of ['价格', '帮我给自己的网店定价', '看看别人都怎么做饭', '不想知道同行如何收费', '帮我写同行的价格说明', '做个同行定价的表格', '把同行的做法和价格翻译成英文', '检查手机上的排版']) {
    assert.ok(!M.recommend(skills, query, [saved]).some(row => row.memoryKind), query);
  }
});
check('the same words in a reversed conversion describe a different task', () => {
  const choice = asChoice('把 PDF 转成 Word', skills[1]);
  assert.equal(M.recommend(skills, '将 PDF 转为 Word', [choice])[0]?.memoryKind, 'similar');
  assert.ok(!M.recommend(skills, '把 Word 转成 PDF', [choice]).some(row => row.memoryKind));
});
check('user-installed skills and ordinary Chinese synonyms also work', () => {
  const custom = {id:'personal', name:'my-kit', is_present:1};
  const choice = asChoice('整理自行车的照片', custom);
  assert.equal(M.recommend([custom], '帮忙整理脚踏车的相片', [choice])[0]?.skill.id, custom.id);
  assert.equal(M.recommend([custom], '脚踏车相片', [asChoice('自行车照片', custom)])[0]?.skill.id, custom.id);
  assert.equal(M.recommend([custom], '相片', [asChoice('照片', custom)])[0]?.skill.id, custom.id);
  assert.deepEqual(M.recommend([{...custom,id:'other'}], '帮忙整理脚踏车的相片', [choice]), []);
});
check('similar memories preserve distinct choices, exact override wins, and removal takes effect', () => {
  const alternate = asChoice('打听同行的报价和做法', skills[1]);
  const query = '别家的价格和做法';
  const recalled = choices => M.recommend(skills, query, choices).filter(item => item.memoryKind);
  assert.deepEqual(new Set(recalled([saved, alternate]).map(item => item.skill.id)), new Set([skills[1].id, skills[2].id]));
  assert.deepEqual(recalled([saved, alternate]), recalled([alternate, saved]));
  assert.equal(recalled([alternate, saved, asChoice(query, skills[0])])[0].reason, M.rememberedReason);
  assert.equal(recalled([{...saved, available:false}]).length, 0);
  assert.deepEqual(recalled([]), []);
});
check('curated source',()=>assert.equal(B.guideFor(skills[0]).kind,'curated'));
check('generic source',()=>assert.equal(B.guideFor({name:'custom'}).kind,'generic'));
check('required goal',()=>assert.equal(B.build(skills[0],{}),''));
check('exact text',()=>assert.ok(B.build(skills[0],{goal:'先检查 <真实内容>'}).includes('先检查 <真实内容>')));
check('missing materials',()=>assert.ok(B.build(skills[0],{goal:'文档'}).includes('尚未提供')));
check('field bounds',()=>assert.equal(B.normalize({goal:'a'.repeat(2500)}).goal.length,2000));
console.log(`${count} task logic checks passed`);
