<p align="center">
  <img src="docs/icon.png" width="112" alt="东秦校园应用图标">
</p>

<h1 align="center">东秦校园</h1>

<p align="center">东北大学秦皇岛分校校园助手 · Android WebView App</p>

<p align="center">
  <img alt="version" src="https://img.shields.io/badge/version-1.0.1-2f6f4e?style=flat-square">
  <img alt="Android" src="https://img.shields.io/badge/Android-6.0%2B-3ddc84?style=flat-square">
  <img alt="Gradle" src="https://img.shields.io/badge/Gradle-8.7-02303a?style=flat-square">
  <a href="https://github.com/mamingyuan99-sketch/NEUQ-campus/releases/latest">
    <img alt="Download APK" src="https://img.shields.io/badge/Download-APK-2f6f4e?style=flat-square">
  </a>
</p>

> 非官方个人项目，与东北大学秦皇岛分校及各校内业务系统的官方无关。

## 下载安装

前往 [GitHub Releases](https://github.com/mamingyuan99-sketch/NEUQ-campus/releases/latest) 下载最新的 Android 安装包。当前正式版为 **v1.0.1**。

安装时如系统提示“未知来源”，请允许浏览器安装应用。应用最低支持 Android 6.0。

## 简介

东秦校园是一个面向东北大学秦皇岛分校学生的校园助手，整合课表、教务考试与成绩、学习通作业、校园通知、空闲教室、校园卡与校园网信息等常用功能。

应用使用原生 Android WebView 外壳 + 本地单页 Web 应用实现，直接连接学校相关系统，不经过自建后端。

本仓库对应 **1.0.1** 正式版源码（内容基于 0.9.5 最终美化版），已按 Android Studio / Gradle 的标准项目结构整理。

## 制作说明

本应用由 **DeepSeek AI 编程助手** 根据项目所有者的需求制作并迭代完成。

## 功能

### 课表

- 从教务系统同步课表，自动识别当前教学周，也支持手动设置开学日期
- 上一周 / 下一周 / 回到本周，支持左右滑动切换周，并带滑入动画
- 内置 2026、2027 年法定节假日安排：节假日日期标“休”，当天课程灰显提示停课

### 学习

- 教务考试安排、成绩、已修学分与绩点
- 学习通作业完整分页拉取，完整读取各页中的待办与已完成作业
- “显示已完成 / 只看待办”切换
- 学习通会话失效或返回异常作业页时，自动使用本机保存的凭据重新登录并重试；失败时提示到设置重新登录
- 学习通考试列表

### 校园

- 教务处与创新创业中心通知汇总，可在浏览器打开原文
- 空闲教室：课节按两节一组查询，并显示每个教室当天的全部空闲节次
- 校园卡余额、校园网连接信息
- 自定义未办事项、提醒时间与本地系统通知，支持开机 / 更新后恢复提醒

## 界面与个性化

- 课表、学习、校园三个页面共用整幅 NEUQ 校园插画页眉
- 课表页显示通用欢迎语，学习页显示“自强不息 知行合一”，校园页显示“NEUQ”
- 课表与学习页的顶部品牌文字使用内置开源手写字体 Ma Shan Zheng（OFL 1.1）
- 页面顶部的通用主标题已移除，底部导航保留用于切换页面
- 应用图标使用与页眉相同的 NEUQ 校园插画

## 技术栈

- Java、Android SDK：原生 `Activity` + `WebView`，没有 AndroidX 依赖
- HTML / CSS / 原生 JavaScript 单页应用，资源位于 `app/src/main/assets/www/`
- 页眉插画与手写字体均为本地资源，字体采用 SIL Open Font License
- Gradle 8.7、Android Gradle Plugin 8.5.2
- 最低 Android 6.0（API 23），targetSdk 29

## 项目结构

```text
.
├── .github/workflows/android.yml   GitHub Actions：构建 debug APK
├── app
│   ├── build.gradle                应用模块配置（版本、SDK、Java）
│   ├── proguard-rules.pro
│   └── src/main
│       ├── AndroidManifest.xml
│       ├── java/com/neuq/campus    WebView 外壳、JS Bridge、提醒服务
│       ├── res                     图标、字符串与主题
│       └── assets/www              课表 / 学习 / 校园的 HTML、CSS、JS、插画与字体
├── docs/icon.png
├── build.gradle
├── settings.gradle
├── gradle/wrapper                  固定版本的 Gradle Wrapper
├── CHANGELOG.md
├── CONTRIBUTING.md
├── SECURITY.md
└── README.md
```

## 构建

环境要求：

- JDK 17
- Android SDK Platform 34、Build-Tools 34.0.0
- 首次构建需要联网下载 Gradle / Android Gradle Plugin 依赖

克隆本仓库后，在根目录执行：

```bash
# 可以任选其一配置 SDK 路径
# export ANDROID_HOME=/path/to/Android/Sdk
echo "sdk.dir=/path/to/Android/Sdk" > local.properties

./gradlew assembleDebug
```

也可以直接用 Android Studio 打开项目并运行。调试 APK 输出到：

```text
app/build/outputs/apk/debug/app-debug.apk
```

`local.properties` 是机器本地配置，已被 `.gitignore` 忽略，不要提交。

### 中国大陆网络提示

如果本机访问 `services.gradle.org` 很慢，可以把 `gradle/wrapper/gradle-wrapper.properties` 中的 `distributionUrl` 临时替换为 Gradle 镜像，例如：

```text
https://mirrors.cloud.tencent.com/gradle/gradle-8.7-bin.zip
```

### ARM Linux 设备

Android Gradle Plugin 从 Maven 下载的 Linux `aapt2` 是 x86_64 版本。在 ARM Linux（例如通过 proot/Termux 构建）上，如果系统已提供 ARM 版 `aapt2`，可执行：

```bash
./gradlew assembleDebug -Pandroid.aapt2FromMavenOverride=/usr/bin/aapt2
```

普通 x86_64 电脑和 GitHub Actions 不需要该参数。

发布版（`assembleRelease`）需要自行配置签名。仓库不保存任何签名 keystore；请不要把 keystore、密码或导出凭据提交到 GitHub。

## 权限

| 权限 | 用途 |
| --- | --- |
| `INTERNET` | 访问教务、学习通、校园卡等校内系统 |
| `ACCESS_NETWORK_STATE` | 读取校园网连接状态 |
| `POST_NOTIFICATIONS` | 自定义待办的系统通知（Android 13+） |
| `RECEIVE_BOOT_COMPLETED` | 重启后恢复尚未触发的提醒 |

## 数据与隐私

- 应用没有自建服务器，也不包含统计或行为分析 SDK。
- 账号、密码、Cookie 与会话数据保存在本机。密码优先使用 Android Keystore 的 AES-GCM 加密后保存，具体实现见 `Api.java` 中的凭据存取逻辑。
- 应用只会在执行相关功能时访问学校官方系统或页面中给出的外部链接。
- 截图中可能包含学号、手机号、课程与作业信息；提交 Issue / PR 时请先打码。**不要提交密码、Cookie、抓取的个人页面或签名密钥。**
- 本项目是个人项目，尚未进行专业安全审计，请自行评估是否在教学楼、共享设备或重要账号上使用。

## 免责声明

- 本项目为非官方客户端，不代表学校立场，也不保证与学校系统的长期兼容性。
- 学校系统、页面结构或接口发生变化时，部分功能可能失效。
- 使用本项目产生的账号、数据与成绩等风险由使用者自行承担，请遵守学校相关系统与网络使用规定。

## 参与贡献

欢迎提交 Issue 和 Pull Request。提交前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)；安全问题请按 [SECURITY.md](SECURITY.md) 处理。

## 更新记录

见 [CHANGELOG.md](CHANGELOG.md)。

## 许可证

本仓库目前尚未添加开源许可证，默认保留所有权利。仓库所有者确定许可证（例如 MIT、Apache-2.0）后，可在此处补充说明。
