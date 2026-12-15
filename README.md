# HTML5VE (HTML5 视频增强)

面向全站点的 HTML5 视频增强脚本：保留全部核心功能与 10 个主流视频站点适配，采用零外部依赖的原生 ES Module 分层架构，并通过自研零依赖打包压缩脚本构建出极简、低体积的最终产物。

## 架构概览

```text
src/
├── meta.user.js          # Userscript 元信息头
├── main.js               # 启动入口与生命周期编排
├── core/                 # 基础能力：声明式配置、键位编码、DOM/焦点检测、上下文、双语文案、视频发现
├── player/               # 播放子系统：会话协调、提示层、全屏/网页全屏、WebAudio 音量增益、站点记忆、旋转、跳转恢复
├── input/                # 输入引擎：动作注册表、短按/长按快捷键调度、鼠标手势与控件识别、跨 iframe 桥接
├── ui/                   # 设置侧栏面板与独立样式
└── adapters/             # 按站点拆分适配器
scripts/
└── build.mjs             # 双产物 ESM 打包器：输出可读版及 esbuild+terser 极致压缩版
tests/                    # node:test 自动化测试
dist/
├── HTML5VE.user.js       # 可读版（保留模块索引与格式，适合 GreasyFork / 审阅）
└── HTML5VE.min.user.js   # 极致压缩版（作用域打平 + CSS 压缩 + 安全内部属性混淆）
```

## 常用命令

```bash
# 安装开发依赖（esbuild / terser，用于极简压缩产物；未安装时自动回退内置压缩器）
npm install

# 双产物构建：同时生成 dist/HTML5VE.user.js 与 dist/HTML5VE.min.user.js
npm run build

# 仅构建极致压缩版 dist/HTML5VE.min.user.js
npm run build:min

# 构建未压缩源码格式（可读调试版 + 压缩版）
npm run build:pretty

# 运行自动化测试（ESM 源码单元测试 + 双产物端到端测试）
npm test

# 校验双产物同步、语法检查并执行全部测试
npm run check
```
