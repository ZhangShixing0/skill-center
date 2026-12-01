(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./cow-synonyms.js'));
  else root.PhraseMemory = factory(root.ChineseSynonymGroups || '');
})(globalThis, function (wordGroups) {
  'use strict';

  const exactReason = '这是你上次为这句话选的 Skill';
  // Common task expressions that a dictionary of individual Mandarin words cannot segment reliably.
  // These describe wording only. No group points to a Skill.
  const expressions = {
    peers: '其他公司|其他品牌|其他商家|同类产品|同类公司|竞争对手|同行|同业|竞品|对手|人家|别人|别家|其他家|其他人|other companies|competitors|competitor|peers|rivals',
    pricing: '怎么收钱|如何收费|收多少钱|要多少钱|卖多少钱|多少钱|卖什么价|怎么收的|收费|定价|价格|价钱|价位|售价|报价|收费标准|收费模式|收费方式|定价方式|how much|pricing|prices|price|charge|charges|rates',
    practice: '怎么操作|怎么做的|咋做的|怎样做的|如何做的|做法|作法|做事方式|操作方式|商业模式|经营模式|approaches|approach|practices|methods',
    mobile: '移动端|手机端|小屏幕|手机|mobile|phones|phone',
    page: '网页|页面|网站|web pages|web page|webpage|website',
    layout: '排版|布局|版式|布局方式|layout|layouts',
    document: '文档|文件|documents|document|files|file',
    transcript: '听写|转文字|转录|转写|transcribe|transcription',
    image: '图片|图像|images|image',
    review: '复核|检查|审查|核对|排查|检视|检验|check|review|inspect|audit',
    fix: '修正|修复|修理|修补|修好|repair|fix',
    draft: '撰写|起草|编写|拟写|写一篇|写一封|写一份|帮我写|给我写|替我写|写个|draft|write',
    create: '做一张|做一份|做一个|做个|制作|新建|创建|生成|create|generate',
    translate: '翻成|译成|翻译|translate|translation',
    summarize: '总结|概括|归纳|提炼|summarize|summarise',
    organize: '整理|归整|归类|分类|organize|organise|categorize',
    delete: '删掉|删除|移除|清除|去掉|delete|remove',
    backup: '备份|备份一下|留个备份|back up|backup',
    restore: '还原|恢复|restore',
    install: '安装|装上|install',
    export: '导出|export',
    import: '导入|import',
  };
  const actions = new Set(['fix','draft','create','translate','summarize','organize','delete','backup','restore','install','export','import','transcript']);
  const filler = new Set(('一下 一个 一份 一遍 一些 这个 那个 这些 那些 帮我 帮忙 麻烦 请问 帮助 我们 想要 想请 希望 需要 想看 想知道 知道 想了解 了解 看看 看下 看一看 打听 如何 怎样 怎么 什么 能否 能不能 是否 可以 能够 ' +
    'the a an and or to of in on as for at by from with into is are be do does did they their we our i me my please help would could can want know see look find out how what about').split(' '));
  const excluded = /不要|不想|不用|不必|无需|别再|(?:不|别)(?:看|查|比|管|做|含|包括|考虑|关注|分析|调查|研究|收费|定价)|排除|跳过|忽略|除了|\b(?:no|not|never|without|exclude|avoid|skip|don['’]t)\b/u;
  const aliases = new Map();
  for (const [group, entries] of Object.entries(expressions)) {
    for (const word of entries.split('|')) aliases.set(word, group);
  }
  const forms = [...aliases.keys()].sort((a, b) => b.length - a.length);
  const aliasPattern = new RegExp(forms.map(word => /^[a-z]/.test(word) ? '\\b' + word + '\\b' : word).join('|'), 'gu');
  const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', {granularity:'word'});
  const savedSignatures = new WeakMap();
  let senses;

  function wordSenses(word) {
    if (!senses) {
      senses = new Map();
      wordGroups.split('\n').forEach((line, id) => {
        for (const term of line.split(' ')) {
          if (!senses.has(term)) senses.set(term, []);
          senses.get(term).push(id);
        }
      });
    }
    return senses.get(word);
  }

  function splitWords(text) {
    const parts = segmenter ? Array.from(segmenter.segment(text), part => part.segment)
      : (text.match(/[\p{Script=Han}]|[a-z0-9]+|[^\p{Script=Han}a-z0-9]+/gu) || []);
    const result = [];
    for (let i = 0; i < parts.length; i++) {
      let word = parts[i], end = i;
      if (!/[\p{L}\p{N}]/u.test(word)) continue;
      // ICU may split 自行车 into 自行 and 车. Keep the longest known compound as one unit.
      if (/^\p{Script=Han}+$/u.test(word)) {
        let joined = word;
        for (let j = i + 1; j < parts.length && /^\p{Script=Han}+$/u.test(parts[j]); j++) {
          joined += parts[j];
          if (joined.length > 8) break;
          if (wordSenses(joined)) { word = joined; end = j; }
        }
      }
      result.push(word);
      i = end;
    }
    return result;
  }

  function contentUnits(text) {
    const units = new Set();
    // Only treat "how they do it" as a method when 做 has no following object (e.g. 做饭).
    let rest = text.replace(/(?:怎么|怎样|如何)做(?=$|[的啊呢，、。！？,;?!\s])/gu, () => { units.add('@practice'); return ' '; });
    rest = rest.replace(aliasPattern, word => { units.add('@' + aliases.get(word)); return ' '; });
    for (const word of splitWords(rest)) {
      if ((word.length > 1 || /^\d$/.test(word)) && !filler.has(word)) units.add(word);
      if (units.size >= 48) break;
    }
    return [...units];
  }

  function signature(phrase) {
    const text = phrase.slice(0, 2000).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
    const units = contentUnits(text);
    const conversion = /(?:转(?:换|化)?[成为]|换[成为]|变成|->|→)/.exec(text) ||
      (/\b(?:convert|transform|turn)\b/.test(text) && /\b(?:into|to)\b/.exec(text));
    const direction = conversion ? [
      contentUnits(text.slice(0, conversion.index)), contentUnits(text.slice(conversion.index + conversion[0].length)),
    ] : null;
    return {
      units, direction, surface: text.replace(/[^\p{L}\p{N}%+<>=→-]/gu, ''), excluded: excluded.test(text),
      actions: units.filter(unit => unit[0] === '@' && actions.has(unit.slice(1))).sort().join(' '),
      numbers: (text.match(/\d+(?:\.\d+)?/g) || []).sort().join(' '),
    };
  }

  function equivalent(left, right) {
    if (!/^\p{Script=Han}/u.test(left) || !/^\p{Script=Han}/u.test(right)) return false;
    const first = wordSenses(left), second = wordSenses(right);
    return first && second && first.some(id => second.includes(id));
  }

  function similarity(a, b) {
    if (!a.surface || !b.surface) return 0;
    if (a.surface === b.surface) return 1;
    if (a.excluded || b.excluded || a.actions !== b.actions || (a.numbers && b.numbers && a.numbers !== b.numbers)) return 0;
    if (a.direction || b.direction) {
      if (!a.direction || !b.direction) return 0;
      const sameObject = (one, two) => one.some(term => two.some(other => term === other || equivalent(term, other)));
      if (!a.direction.every((side, index) => sameObject(side, b.direction[index]))) return 0;
    }
    // A word can supply only one piece of evidence, even if it has several dictionary senses.
    const left = a.units.filter(word => !b.units.includes(word));
    const right = b.units.filter(word => !a.units.includes(word));
    const exact = a.units.length - left.length;
    let synonymous = 0;
    for (const word of left) {
      const index = right.findIndex(other => equivalent(word, other));
      if (index < 0) continue;
      synonymous++;
      right.splice(index, 1);
    }
    // A standalone dictionary synonym (照片 / 相片) can account for the entire task.
    // A single shared topic inside a longer request is too little evidence.
    if (exact + synonymous < 2 && !(a.units.length === 1 && b.units.length === 1 && synonymous === 1)) return 0;
    return 2 * (exact + 0.9 * synonymous) / (a.units.length + b.units.length);
  }

  function recall(query, choices) {
    const text = String(query || '').trim();
    if (!text || !choices?.length) return [];
    const exact = choices.find(choice => choice.phrase === text);
    if (exact) return exact.available === false ? [] : [{choice:exact, kind:'exact', strength:1, reason:exactReason}];
    const current = signature(text), scored = [];
    for (const choice of choices) {
      if (choice.available === false) continue;
      if (!savedSignatures.has(choice)) savedSignatures.set(choice, signature(choice.phrase));
      const strength = similarity(current, savedSignatures.get(choice));
      if (strength < 0.62) continue;
      scored.push({choice, kind:'similar', strength, reason:'这次说法和你保存的「' + choice.phrase + '」意思相近。'});
    }
    scored.sort((a, b) => b.strength - a.strength || a.choice.phrase.localeCompare(b.choice.phrase));
    const best = scored[0]?.strength, used = new Set();
    return scored.filter(hit => {
      if (hit.strength < best - 0.1 || used.has(hit.choice.skill_id)) return false;
      used.add(hit.choice.skill_id);
      return true;
    });
  }

  return {recall, exactReason};
});
