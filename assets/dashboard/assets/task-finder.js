(function(){
  'use strict';
  const S=window.SkillCenter,E=S.esc,$=s=>document.querySelector(s);
  let options=null,candidates=[],lastQuery='',libraryScroll=0,rendered=false;
  let catalog = [], choices = [], revision = 0, changingChoice = false;
  function show(){
    $('#library-view').hidden=true;$('#task-finder').hidden=false;
    $('#workspace-label').textContent='按任务找能力';document.title='按任务找能力 · Skill Center';
  }
  function close(){
    revision++;
    $('#task-finder').hidden=true;$('#library-view').hidden=false;
    $('#workspace-label').textContent='能力库';document.title='能力库 · Skill Center';
    options.onLibraryReturn();
    window.scrollTo(0,libraryScroll);$('#open-task-finder').focus({preventScroll:true});
  }
  function clearResults(){
    revision++;
    candidates=[];lastQuery='';$('#finder-results').innerHTML='';$('#finder-result-status').textContent='';
    $('#finder-choice-actions').replaceChildren();
    $('#phrase-editor').hidden = true;
    $('#phrase-error').textContent = '';
  }
  function updateChoices() {
    const history = $('#remembered-phrases');
    history.hidden = !choices.length;
    history.querySelector('summary').textContent = '记住的叫法（' + choices.length + '）';
    $('#remembered-list').innerHTML = choices.map((choice, index) =>
      `<li><button class="text-action" type="button" data-recall="${index}">${E(choice.phrase)}</button> <small>${E(choice.skill_name)}</small></li>`
    ).join('');
    options.onChoices(choices);
  }
  async function run({listOnly = false} = {}){
    const input=$('#finder-goal'),query=input.value.trim();clearResults();
    $('#finder-error').textContent='';input.removeAttribute('aria-invalid');
    if(!listOnly && !query){$('#finder-error').textContent='先写下你想完成的具体任务。';input.setAttribute('aria-invalid','true');input.focus();return false;}
    const request = revision;
    if (!listOnly) $('#finder-result-status').textContent = '正在查找…';
    try {
      // Ordinary searches stay in the browser. Only an explicit save sends a phrase.
      const data = await S.api('/api/task-finder');
      if (request !== revision) return false;
      catalog = data.skills;
      choices = data.choices;
      updateChoices();
      if (!listOnly) { lastQuery = query; renderResults(); }
      return true;
    } catch (error) {
      if (request === revision) $('#finder-result-status').textContent = '无法读取本机能力和叫法，请重试。' + error.message;
      return false;
    }
  }
  function renderResults() {
    const choice = choices.find(item => item.phrase === lastQuery);
    candidates = window.TaskMatch.recommend(catalog, lastQuery, choices);
    const similar = candidates.filter(item => item.memoryKind === 'similar');
    $('#phrase-editor').hidden = true;
    const selected = choice && catalog.find(s => s.id === choice.skill_id && s.name === choice.skill_name);
    const actions = $('#finder-choice-actions');
    if (choice) {
      actions.innerHTML = `${selected ? '' : `<p>上次选择的 <code>${E(choice.skill_name)}</code> 已不在当前安装列表。</p>`}
        ${catalog.length ? '<button class="button" type="button" data-correct>改选 Skill</button>' : ''}
        <button type="button" class="text-action" id="forget-phrase">删除这条叫法</button>`;
    } else if (candidates.length) {
      const label = similar.length ? '为这句新说法选择 Skill' : '记住这句话要用的 Skill';
      actions.innerHTML = `<button class="button" type="button" data-correct>${label}</button>`;
    } else {
      actions.replaceChildren();
    }
    $('#finder-result-status').textContent=candidates.length?`找到 ${candidates.length} 项可先了解的能力`:'暂时没有找到合适的能力';
    if(!candidates.length){
      $('#finder-results').innerHTML=`<div class="finder-empty"><h2>${catalog.length ? '没有匹配这句话的 Skill' : '还没有可选的 Skill'}</h2><p>${catalog.length ? '如果你知道要用哪项能力，可以从已安装的 Skills 中选择，并记住这句叫法。' : '安装 Skill 后，返回能力库刷新本地索引。'}</p>
        ${!choice && catalog.length ? '<button type="button" class="button button-primary" data-correct>我想用的是这个 Skill</button>' : ''}
        <button type="button" class="button" id="finder-edit">修改任务描述</button><button type="button" class="button" data-finder-back>浏览全部能力</button></div>`;return;
    }
    const note = similar.length > 1 ? '你为几句相近的话选过不同的 Skill，请选这次想用的一个。' : '先选最适合当前这一步的能力。多个候选可能负责不同环节，请按用途选择。';
    $('#finder-results').innerHTML=`<p class="finder-result-note">${note}</p><div class="finder-candidates">${candidates.map((c,i)=>{
      const g=window.TaskBrief.guideFor(c.skill),name=options.title(c.skill);
      return `<article class="finder-candidate" aria-labelledby="finder-title-${i}"><div class="finder-candidate-main"><h2 id="finder-title-${i}">${E(name)}</h2><p class="finder-skill-name">${E(c.skill.name)}</p><p class="finder-reason">${E(c.reason)}</p><p class="finder-basis">依据：${E(c.basis)} · 当前本地索引</p><details><summary>核对适用场景与交付</summary><p>${E(g.when.join('；'))}</p><ul>${g.outputs.map(x=>`<li>${E(x)}</li>`).join('')}</ul></details></div><div class="finder-preparation"><h3>开始前准备</h3><ul>${g.inputs.map(x=>`<li>${E(x)}</li>`).join('')}</ul><p class="finder-guide-note">${g.kind==='curated'?'按本地说明整理；可在下一步补充材料。':'通用准备建议，具体要求以原始说明为准。'}</p><button type="button" class="button ${i===0?'button-primary':''}" data-finder-choose="${i}" aria-label="使用${E(name)}准备任务">准备这个任务 ${S.icon('arrow')}</button></div></article>`;
    }).join('')}</div>`;
  }
  function editChoice() {
    if (!lastQuery || !catalog.length) return;
    const editor = $('#phrase-editor'), select = $('#phrase-skill');
    const names = new Set(), duplicates = new Set();
    for (const skill of catalog) {
      if (names.has(skill.name)) duplicates.add(skill.name);
      names.add(skill.name);
    }
    select.replaceChildren(new Option('请选择已安装的 Skill', ''));
    for (const skill of [...catalog].sort((a, b) => a.name.localeCompare(b.name))) {
      const title = options.title(skill);
      const location = duplicates.has(skill.name) ? ' · ' + skill.path : '';
      select.add(new Option(skill.name + (title === skill.name ? '' : ' · ' + title) + location, skill.id));
    }
    $('#phrase-text').textContent = lastQuery;
    $('#phrase-save').disabled = true;
    editor.hidden = false;
    select.focus();
  }
  function prepare(skill) {
    const goal = lastQuery, scroll = window.scrollY;
    $('#task-finder').hidden = true;
    window.TaskWorkspace.open(skill, window.TaskBrief.guideFor(skill), options.title(skill), {
      goal, backLabel: '返回任务候选',
      onClose: () => {
        show(); window.scrollTo(0, scroll);
        ($('#task-finder [data-finder-choose]') || $('#finder-goal')).focus({preventScroll:true});
      }
    });
  }
  async function changeChoice(remove) {
    const phrase = lastQuery, request = revision;
    const selected = catalog.find(skill => skill.id === $('#phrase-skill').value);
    if (!phrase || phrase !== $('#finder-goal').value.trim() || (!remove && !selected)) return;
    const action = $(remove ? '#forget-phrase' : '#phrase-save');
    if (changingChoice) return;
    changingChoice = true;
    action.disabled = true;
    $('#phrase-skill').disabled = true;
    $('#phrase-cancel').disabled = true;
    $('#phrase-error').textContent = '';
    try {
      const record = await S.api(remove ? '/api/task-phrases/delete' : '/api/task-phrases', {
        method: 'POST', body: JSON.stringify(remove ? {phrase} : {phrase, skill_id: selected.id, skill_name: selected.name})
      });
      if (request !== revision) return;
      choices = choices.filter(choice => choice.phrase !== phrase);
      if (!remove) choices.push(record);
      updateChoices();
      if (remove) {
        await run();
        S.toast('已删除这条叫法。');
        $('#finder-goal').focus();
      } else {
        renderResults();
        S.toast('已在本机记住这句话。');
        prepare(selected);
      }
    } catch (error) {
      if (request !== revision) return;
      $('#phrase-error').textContent = (remove ? '未能删除。' : '未能保存。') + error.message;
      action.disabled = false;
    } finally {
      changingChoice = false;
      $('#phrase-skill').disabled = false;
      $('#phrase-cancel').disabled = false;
    }
  }
  function render(){
    $('#task-finder').innerHTML=`<div class="task-backline"><button type="button" class="task-back" data-finder-back>返回能力库</button><span>从目标找到适合当前这一步的能力</span></div>
      <header class="finder-heading"><h1 id="finder-heading" tabindex="-1">按任务找能力</h1><p>不用先记住 Skill 名称，写下你想完成的事。</p></header>
      <form id="finder-form" class="finder-form" novalidate><label for="finder-goal">你想完成什么</label><textarea id="finder-goal" rows="3" maxlength="2000" aria-describedby="finder-help finder-error" placeholder="例如：帮我整理学习工具项目，完善 README，准备发布到 GitHub。"></textarea><p id="finder-error" class="task-error" role="alert"></p><div class="finder-form-footer"><p id="finder-help">在本机按用途与文字匹配，不调用外部模型。</p><button type="submit" class="button button-primary">找适合的能力</button></div></form>
      <div class="finder-examples"><span>试一个任务</span><button type="button" data-finder-example="整理学习工具项目，完善 README，准备发布到 GitHub。">发布项目</button><button type="button" data-finder-example="检查网页的手机布局和键盘操作。">检查网页</button><button type="button" data-finder-example="调研项目管理工具市场，比较竞品与替代方案。">比较竞品</button></div>
      <p id="finder-result-status" class="finder-result-status" role="status" aria-live="polite"></p><div id="finder-results"></div>
      <div id="finder-choice-actions" class="finder-choice-actions"></div>
      <form id="phrase-editor" class="phrase-editor" hidden>
        <h2>我想用的是这个 Skill</h2><p id="phrase-text" class="phrase-text"></p>
        <label for="phrase-skill">已安装的 Skill</label><select id="phrase-skill" class="field" required></select>
        <p class="task-help">保存到这台电脑。下次输入原句，这项 Skill 会排第一。换个相近的说法，也会参考这次选择。</p>
        <button type="submit" class="button button-primary" id="phrase-save" disabled>保存并准备任务</button>
        <button type="button" class="text-action" id="phrase-cancel">取消</button>
      </form>
      <p id="phrase-error" role="alert" class="task-error"></p>
      <details id="remembered-phrases" class="remembered-phrases" hidden><summary>记住的叫法</summary><ul id="remembered-list"></ul></details>`;
    $('#finder-form').addEventListener('submit',e=>{e.preventDefault();run();});
    $('#finder-goal').addEventListener('input',()=>{
      // Invalidate old choices immediately when the task changes.
      clearResults();$('#finder-error').textContent='';$('#finder-goal').removeAttribute('aria-invalid');
    });
    $('#phrase-skill').addEventListener('change', () => { $('#phrase-save').disabled = !$('#phrase-skill').value; });
    $('#phrase-editor').addEventListener('submit', e => { e.preventDefault(); changeChoice(false); });
    $('#task-finder').addEventListener('click',async e=>{
      if(e.target.closest('[data-finder-back]')){close();return;}
      const example=e.target.closest('[data-finder-example]');if(example){$('#finder-goal').value=example.dataset.finderExample;run();$('#finder-goal').focus();return;}
      if(e.target.closest('#finder-edit')){$('#finder-goal').focus();return;}
      const recall = e.target.closest('[data-recall]');
      if (recall) {
        $('#finder-goal').value = choices[Number(recall.dataset.recall)].phrase;
        run(); $('#finder-goal').focus(); return;
      }
      if (e.target.closest('[data-correct]')) { editChoice(); return; }
      if (e.target.closest('#phrase-cancel')) {
        $('#phrase-editor').hidden = true; $('#phrase-error').textContent = '';
        $('#task-finder [data-correct]')?.focus(); return;
      }
      if (e.target.closest('#forget-phrase')) { changeChoice(true); return; }
      const button=e.target.closest('[data-finder-choose]');if(!button)return;
      const c=candidates[Number(button.dataset.finderChoose)];if(!c||$('#finder-goal').value.trim()!==lastQuery)return;
      if (!await run()) return;
      const skill = catalog.find(s => s.id === c.skill.id && s.name === c.skill.name);
      if (skill) prepare(skill);
    });
    rendered=true;
  }
  function open(query=''){
    libraryScroll=window.scrollY;if(!rendered)render();show();
    if(query.trim()) $('#finder-goal').value=query.slice(0,2000);
    run({listOnly: !$('#finder-goal').value.trim()});
    $('#finder-heading').focus({preventScroll:true});window.scrollTo(0,0);
  }
  window.TaskFinder={configure:config=>{options=config;},open};
})();
