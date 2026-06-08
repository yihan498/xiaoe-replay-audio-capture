# 小鹅通直播回放转本地 MP3 工作流

## 版本说明 v01

本版把一次实际验证过的“小鹅通授权回放 -> 本地 MP3”流程整理成可复用仓库。仓库只包含通用脚本、占位示例和操作说明；不包含任何具体课程链接、课程标题、下载音频、登录 Cookie、转录稿或个人数据。

[English README](README.en.md)

---

## 这个项目做什么

把你已经有权限观看的小鹅通课程/直播回放，批量提取为本地 `.mp3` 文件，并用清单记录进度，方便后续新增课程内容时继续跑、不重复下载。

它只负责“抓取回放音频并保存为本地 MP3”。如果你还要把 MP3 转成文字稿，可以把输出文件夹交给单独的转录项目处理。

---

## 核心流程

1. 用本机 Chrome 登录小鹅通，并确认课程回放能正常播放。
2. 用远程调试模式启动 Chrome。
3. 捕获课程某个章节或分组的目录 API，生成本地 `_manifest.json`。
4. 按清单逐个打开回放页面，捕获 `.m3u8` 或直接 `.mp3` 媒体地址。
5. 用 ffmpeg 转为单声道 16 kHz MP3。
6. 对已完成文件做解码校验，生成 `_validation.json`。
7. 后续重复运行同一文件夹，会跳过已完成条目，只处理新增或失败项。

---

## 适用场景

适合：

- 你拥有观看权限的小鹅通课程、直播课、回放课
- 课程按 PART、章节、小节分组，需要批量保存本地音频
- 内容会持续更新，需要增量抓取
- 想在后续单独做转录、笔记或总结

不适合：

- 没有授权访问的课程或回放
- 需要绕过平台权限、付费限制或 DRM 的场景
- 把私人课程音频或转录稿公开发布
- 只根据标题生成总结但没有音频、字幕或转录来源

---

## 目录结构

```text
xiaoe-replay-audio-capture/
  scripts/
    capture_catalog.js          # 捕获章节/分组目录
    init_manifest.py            # 根据目录生成增量清单
    capture_audio_batch.js      # 批量捕获媒体并转 MP3
    extract_m3u8_audio.py       # HLS playlist -> MP3
    extract_direct_audio.py     # direct MP3/M4A/AAC URL -> MP3
    validate_mp3_dir.py         # 校验 MP3 可解码
  examples/
    env.example.ps1             # PowerShell 环境变量示例
  README.zh-CN.md
  README.en.md
```

运行后会生成类似：

```text
jobs/
  course-audio-YYYYMMDD-v01/
    api-part-a/
      catalog.json
      page-state.json
    PART-A-audio/
      01. lesson-title.mp3
      02. lesson-title.mp3
      _manifest.json
      _validation.json
    media-cache/
      <resource-id>/
```

`jobs/` 默认不进 Git。

---

## 前提条件

- Node.js 18+
- Python 3.10+
- Chrome 或 Chromium
- 已经能在浏览器里登录并播放小鹅通回放

安装依赖：

```powershell
npm install
python -m pip install -r requirements.txt
npx playwright install chromium
```

---

## 快速开始

### 1. 启动带调试端口的 Chrome

关闭其它正在占用调试端口的 Chrome 后运行：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\launch_chrome_debug.ps1 `
  -UserDataDir ".\.chrome-xiaoe-auth" `
  -Port 9222
```

在打开的 Chrome 里登录小鹅通，并进入你有权限的课程页面。

### 2. 设置任务变量

复制示例：

```powershell
Copy-Item .\examples\env.example.ps1 .\env.local.ps1
notepad .\env.local.ps1
```

把里面的占位符改成你的课程链接、章节名和输出目录，然后加载：

```powershell
. .\env.local.ps1
```

### 3. 捕获章节目录

```powershell
npm run capture:catalog
```

脚本会在 `$env:CATALOG_DIR` 里写入目录 JSON 和页面状态。

### 4. 生成增量清单

```powershell
python .\scripts\init_manifest.py `
  --catalog "$env:CATALOG_JSON" `
  --audio-dir "$env:AUDIO_DIR" `
  --course "$env:COURSE_NAME" `
  --part "$env:PART_LABEL"
```

### 5. 批量提取 MP3

```powershell
npm run capture:audio
```

如果中途断了，重新运行同一条命令即可。已完成的 MP3 会按 `_manifest.json` 自动跳过。

### 6. 校验 MP3

```powershell
python .\scripts\validate_mp3_dir.py --audio-dir "$env:AUDIO_DIR"
```

如果输出里 `bad` 为 `0`，说明所有 MP3 都能被 ffmpeg 正常解码。

---

## 增量与去重

清单 `_manifest.json` 以小鹅通 `resource_id` 作为稳定键，而不是只看标题。这样即使标题有轻微变化，也能减少重复处理。

常见状态：

| 状态 | 含义 |
|------|------|
| `pending` | 已在目录里发现，但尚未处理 |
| `capturing` | 正在打开页面并捕获媒体 |
| `extracting` | 已拿到媒体地址，正在转 MP3 |
| `done` | MP3 已生成 |
| `failed` | 本轮没有成功，后续可重试 |
| `source_unavailable` | 源页面停止访问或被平台替换 |
| `no_audio_stream` | 捕获到的媒体没有音频轨 |

---

## 常见情况

### 页面能播放，但脚本没捕到 `.m3u8`

有些回放只暴露 `.ts` 分片或直接 `.mp3`。本项目会同时检查网络响应、页面 performance 记录、`audio/video.currentSrc`，并支持直接 MP3 链接。

### 某节直播显示停止访问

不要把它当作“内容不存在”。清单应标成 `source_unavailable`，并记录页面提示。如果课程提供补档音频或补档视频，可以提取补档，但不要伪装成原直播源。

### 中文标题在终端里乱码

先区分“文件内容损坏”和“终端显示问题”。Windows 控制台可能显示乱码，但 UTF-8 JSON、MP3 文件名和 Markdown 文件本身通常是正常的。

---

## 隐私与合规

- 只处理你已授权访问的内容。
- 不要提交登录目录、Cookie、课程链接、媒体 URL、音频文件、转录稿或日志。
- 仓库默认通过 `.gitignore` 排除 `jobs/`、`outputs/`、`media/`、`.chrome-*` 和常见音视频文件。
- 如果要公开仓库，先运行 `git status` 和 `git diff --cached`，确认没有私人内容。

---

## 后续转文字

本项目到 MP3 为止。拿到音频后，可以用任何本地或云端 ASR 工具继续转录。建议保留两层产物：

```text
audio/
  lesson.mp3
transcripts/
  lesson.raw.md       # 忠实转录
  lesson.cleaned.md   # 清理稿
  notes.md            # 阅读笔记
```

在写总结或笔记前，应先确认拿到了原始音频、字幕或转录稿，不要只凭标题生成“原内容总结”。

