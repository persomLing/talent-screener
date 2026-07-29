# 开源人才筛选台

面向金融与 AI 方向的人才搜索、公开证据核验和 AI 审核工具。

## 功能

- 从 GitHub、GitLab、Codeberg、Gitee、稀土掘金和 CSDN 搜索个人贡献者。
- 使用金融底层词库、语言、活跃时间和中文信息进行筛选。
- 从个人项目及组织项目贡献记录中识别自然人候选人。
- 使用 OpenAI 兼容接口审核公开来源、原创贡献和岗位匹配度。
- 在浏览器本地缓存搜索结果、筛选条件和审核记录；不缓存 API Key。

## 页面

- `/search`：默认人才搜索页面。
- `/audit`：AI 审核页面。
- `/`：自动跳转到 `/search`。

## 本地运行

需要 Node.js 22.13 或更高版本。

```bash
npm install
npm run dev
```

构建与生产运行：

```bash
npm run build
npm run start
```

## 主要目录

- `app/`：页面、交互和 API。
- `public/`：图标和分享图片。
- `worker/`：Vinext/Cloudflare Worker 入口。
- `build/`：Sites 构建插件。
- `packaging/`：Windows 便携版启动与停止脚本。
- `dist/`：构建生成的运行产物。

## 数据与安全

- 搜索和审核只使用公开信息。
- API Key 仅随当次审核请求使用，不写入浏览器缓存。
- 浏览器缓存只保存在当前设备，可通过清理站点数据删除。
