# 发布指南

本文是 BOQ Diff v0.1.0 的人工发布清单。工作流已经为计划仓库 `KanadeK/boq-diff` 和 Pages 子路径 `/boq-diff/` 准备，但本地开发过程不会创建远程仓库、添加远程、推送、发布 Pages 或创建 GitHub Release。

## 1. 发布前条件

- 使用 Node.js 24 LTS 和仓库锁定的 npm 依赖。
- `package.json` 版本、README、CHANGELOG 和应用内版本信息一致。
- 仓库名称保持 `boq-diff`；如果名称变化，先同步修改 Vite `base`、演示地址和工作流文档。
- `docs/screenshots/home.png` 与 `docs/screenshots/results.png` 必须来自当前提交实际运行的页面。
- 演示和测试数据必须完全虚构且可由脚本重复生成。
- 不存在密钥、真实项目文件、商业软件模板、受版权保护的计价数据库或硬编码绝对路径。

## 2. 在干净环境验证

在计划发布的提交上记录每条命令的真实结果，不要沿用旧记录：

```bash
npm ci
npm run generate:fixtures
npm run verify
npx playwright install chromium
npm run test:e2e
npm run build
npm run preview
```

`npm run verify` 应依次覆盖 lint、格式检查、TypeScript 检查、单元测试和生产构建。单独再次执行 `npm run build` 是发布前的明确产物检查，不代表可以省略 `verify`。

使用 `npm run preview` 人工检查：

- 首页和四步工作台能够打开；
- 加载虚构演示数据可以完成比较；
- 待确认项可以处理和撤销；
- 新增、删除、修改和字段筛选正常；
- 详情面板显示来源行号、理由和原始值；
- Excel 报告可以下载并包含规定工作表；
- 清空数据回到初始状态；
- 浏览器网络面板没有用户文件上传请求。

## 3. 生成真实截图

先从当前提交启动实际页面，再使用仓库中的 Playwright 截图用例生成：

- `docs/screenshots/home.png`
- `docs/screenshots/results.png`

结果页截图必须由虚构演示数据跑通后的真实界面产生。不要用设计稿、手工拼接图、其他项目页面或 AI 生成的界面代替。生成后在 README 的 GitHub 渲染预览中检查清晰度、裁切、隐私信息和相对路径。

若页面结构改变，应重新生成两张截图并将变化与 UI 提交一起评审。

## 4. 检查构建与 Pages 子路径

生产站点预期地址是：

<https://kanadek.github.io/boq-diff/>

确认 Vite `base` 是 `/boq-diff/`，并检查 `dist/index.html` 中的本地脚本、样式和图标 URL 都带有正确子路径。通过本地预览和 Playwright 的 Pages base-path 用例确认刷新、Worker、演示静态资源和下载流程没有根路径假设。

不要把 `dist` 提交到仓库。Pages 工作流会从受检提交重新构建并上传该目录。

## 5. 依赖与安全审计

至少执行并记录：

```bash
npm audit --omit=dev
npm audit
```

生产依赖不能保留已知 High 或 Critical 漏洞。开发工具链告警需要逐项确认可利用范围、是否进入生产构建、可用升级和临时缓解，并在发布说明中如实披露，不能隐藏或把 `npm audit fix --force` 当作无条件解决方案。

同时复查：

- `git diff --check`；
- `git status --short`；
- `.gitignore` 是否排除缓存、测试报告和本地环境文件；
- `git grep` 是否出现 token、密码、私钥、真实公司或项目名称；
- 生产构建是否存在 analytics、telemetry、外部 API 或上传端点；
- LICENSE、SECURITY、行为准则和贡献指南是否可访问。

## 6. 创建远程仓库并首次推送

以下步骤由仓库所有者手动执行，本文只记录流程：

1. 在 GitHub 创建空仓库 `KanadeK/boq-diff`，不要让 GitHub 生成会与本地冲突的初始文件。
2. 检查提交内容和作者信息。
3. 仅在确认目标仓库无误后添加远程并推送 `main`。
4. 在 **Settings > Pages > Build and deployment > Source** 选择 **GitHub Actions**。
5. 在分支保护规则中把 CI 的 `Quality checks` 和 `Playwright E2E` 状态设为合并前必要检查，并要求 pull request review。
6. 确认私有漏洞报告已启用，Issue 表单和 Dependabot 设置可用。

示例命令中的远程操作不得由自动化擅自执行：

```bash
git remote add origin https://github.com/KanadeK/boq-diff.git
git push -u origin main
```

## 7. Pages 首次部署

推送 `main` 会触发 `.github/workflows/pages.yml`。该工作流分离构建和部署权限：构建只读取仓库，部署工作才获得 Pages 和 OIDC 写权限。

在 Actions 中确认：

1. `npm ci` 使用锁文件成功安装。
2. `npm run verify` 的每项检查成功。
3. `dist` 作为 Pages artifact 上传。
4. 官方 `deploy-pages` 工作完成，并显示预期环境 URL。
5. 同一时间只保留受控的 Pages 部署队列。

部署后打开站点并强制刷新，检查 `/boq-diff/` 首页、脚本、样式、Web Worker、图标和演示数据均无 404。再完成一次演示比较和 Excel 下载。

## 8. 发布后必须检查

- README 中的在线演示链接确实打开当前版本。
- CI Badge 使用预期地址 `https://github.com/KanadeK/boq-diff/actions/workflows/ci.yml/badge.svg`，且工作流名称和默认分支匹配。
- README 的两张截图显示且来自已发布提交。
- Bug、功能建议和模板兼容性 Issue 表单能正常创建。
- 安全策略中的私密漏洞报告链接可用。
- Pages 环境只由官方 GitHub Actions 部署，没有第三方 `gh-pages` 分支发布。
- 浏览器网络面板仍未出现上传、分析、广告或外部 API 请求。

CI Badge 和演示地址在仓库发布前无法最终确认，因此这两项不能从发布后检查中省略。

## 9. 标记 v0.1.0

只有在预发布检查、CI、Pages 冒烟检查和安全审计均有真实结果后，才把 CHANGELOG 的 v0.1.0 状态改为实际发布日期、创建签名或受保护的 `v0.1.0` 标签，并由仓库所有者创建 GitHub Release。

发布说明应列出：

- v0.1.0 已实现范围；
- 实际执行的测试和数量；
- 构建结果；
- 生产与开发依赖审计结果；
- 当前限制和免责声明；
- 从源码校验与构建的方法。

不要在检查完成前创建标签，也不要声称未执行的测试已经通过。

## 10. 故障处理

- 如果 CI 失败，修复并重新运行，不要绕过必要检查。
- 如果 Pages 资源 404，优先检查 Vite `base`、生成资源路径和工作流上传目录。
- 如果部署内容有隐私或安全问题，立即停止后续发布，撤下受影响部署或回滚到已知安全提交，并按 [SECURITY.md](../SECURITY.md) 处理。
- 如果截图、Badge 或文档错误但应用安全，修复后重新运行完整发布检查，保持 CHANGELOG 与实际状态一致。
