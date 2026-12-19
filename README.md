# HTML5VE (HTML5 视频增强)

面向全站点的 HTML5 视频增强脚本：保留全部核心功能与 10 个主流视频站点适配，采用零外部依赖的原生 ES Module 分层架构，并通过 Python 标准库构建单一可读版用户脚本。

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
├── build.py              # Python 标准库可读版构建器
└── test.py               # Python 标准库构建与关键代码结构校验
dist/
└── HTML5VE.user.js       # 可读版（保留模块索引与格式，适合安装、审阅和调试）
```

## 常用命令

构建和自动化校验只需要 Python 3.10 及以上版本的标准库。

```bash
# 构建 dist/HTML5VE.user.js
python scripts/build.py

# 校验可读版产物同步
python scripts/build.py --check

# 校验元数据、产物完整性和 B 站滚轮监听约束
python scripts/test.py
```
