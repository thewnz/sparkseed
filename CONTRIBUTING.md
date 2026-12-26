# Contributing to Sparkseed / 贡献指南

Sparkseed is a local-first research workbench. Contributions that improve reproducibility, accessibility, privacy, reliability and research workflows are welcome.

## Getting started / 本地开发

Use Node.js 22 or later. Clone the repository and run:

```sh
npm ci
npm test
npm run build
npm start
```

Use a temporary workspace and synthetic or publicly licensed sample documents. Do not put personal papers, notes, local databases, API keys or model credentials in the repository.

## Reporting bugs / 报告问题

For ordinary bugs, use [GitHub Issues](https://github.com/thewnz/sparkseed/issues). Include the app version, OS and architecture, steps to reproduce, expected and actual behavior, and a redacted error message or synthetic sample. For security issues, see [SECURITY.md](SECURITY.md).

## Pull requests / 提交修改

- Open an issue for substantial design changes; explain the problem before proposing a large rewrite.
- Keep changes focused. Explain the user-visible behavior, affected modules and any migration or compatibility considerations.
- Add regression tests for fixes and new behavior where feasible. Run `npm test` and `npm run build`; state what was actually run and any checks still needed. For desktop-specific changes, include the platform and manual test steps.
- Preserve existing user data and rollback paths; document any changes to SQLite, IPC, file access, AI provider requests or the updater.
- Respect the original licenses of dependencies, borrowed code and assets. Do not submit AI-generated material that you have no right to contribute.
- A maintainer reviews changes before merging. Avoid claiming that an untested feature or platform works.

## 中文简要流程

1. 使用 Node.js 22+，执行 npm ci、npm test、npm run build；npm start 启动桌面应用。
2. 普通问题提交 Issue，附版本、系统、复现步骤、预期与实际结果。安全问题按 SECURITY.md 处理。
3. PR 保持小范围，说明改动、测试证据、数据兼容与风险；敏感数据使用脱敏或合成样例。
4. 保留第三方许可，不上传密钥、真实个人文献或本地数据库。
