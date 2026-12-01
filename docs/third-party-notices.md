# 来源与许可说明

本项目源码、三个 `examples/skills/` 示例以及自制演示素材按仓库 MIT 许可提供。应用运行使用 Python 标准库与浏览器原生能力，没有打包第三方模型、个人音色或第三方 Skill 正文。

近义叫法使用 Francis Bond 和 Shan Wang 的 Chinese Open Wordnet（2013、2014）。项目从固定版本的简体中文数据中提取同一词义下的词组，去除单字和歧义过多的词。生成的 `cow-synonyms.js` 开头保留上游版权、许可条件和免责声明。维护者可以下载该版本的 `wn-data-cmn.tab` 与 `LICENSE`，再运行 `python scripts/build_phrase_lexicon.py 词库目录` 重建文件。[上游数据与许可](https://github.com/omwn/omw-data/tree/406bf83b3c507a3d1f26e88252d5d66893fd36bf/wns/cow) · [Chinese Open Wordnet 论文](https://aclanthology.org/W13-4302/) · [随附词表与完整许可](../assets/dashboard/assets/cow-synonyms.js)

`package.json` 的 Playwright 是可选测试依赖，按其上游 Apache-2.0 许可分发；不随源码仓库复制其依赖目录或浏览器二进制。[Playwright 来源](https://github.com/microsoft/playwright)。

探索页中的 Skills Manager、SkillBuddy、Skills Desktop、skills.sh 等链接是外部项目参考；没有将它们的源码或徽标复制到本项目。它们各自维护自己的许可与兼容性声明。

扫描到的第三方 Skill 仍受其原始许可约束。本项目的 MIT 不会授予第三方 Skill 的再分发权限。“公开安装”“来源已验证”等界面标签不是许可授权证明。
