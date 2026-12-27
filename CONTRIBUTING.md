# 贡献指南

感谢你关注东秦校园。这是一个个人项目，欢迎通过 Issue 反馈问题或提交 Pull Request。

## 开发环境

请先阅读 [README.md](README.md) 的“构建”部分。项目要求 JDK 17 与 Android SDK 34。

```bash
./gradlew assembleDebug
```

提交代码前至少确认 debug 构建成功。

## 提交内容

- 修改应聚焦于问题本身，避免无关的格式化或大规模重排。
- 修改网页资源时，请保留 `app/src/main/assets/www/` 的现有目录位置。
- 不要提交 `local.properties`、`.gradle/`、构建输出、APK、签名 keystore 或本地调试数据。
- 不要提交真实学号、手机号、Cookie、账号密码，或包含个人信息的抓取页面与截图。测试数据请使用明显的虚构内容。

## 安全问题

如果发现安全问题，请不要公开提交 Issue，先按 [SECURITY.md](SECURITY.md) 的说明处理，并在相关材料中隐藏真实账号与个人信息。
