# Windows 试用安装

仓库现在是 **public**：

<https://github.com/anki7peng-png/dsh-lxhzj-skins>

不需要 GitHub 登录即可读取。仓库里包含按项目所有者确认“完全自用”处理的官方角色裁切与影视帧派生素材；公开可见不代表授权第三方商用或再分发。

## 1. 在 DSH 中安装

1. 打开 DSH →「插件」→「添加插件」。
2. 输入仓库地址或 pnpm GitHub spec：
   `https://github.com/anki7peng-png/dsh-lxhzj-skins`
   或 `github:anki7peng-png/dsh-lxhzj-skins`
   - 不要只输入 `dsh-lxhzj-skins`：安装器会把它当作 npm 包名，不会去 GitHub 查找。
3. 安装完成后重启 DSH。
4. 打开「设置 → 罗小黑皮肤与管理」，选择「小黑·森林」或「哪吒·电竞」。

如果安装器走 Git/pnpm，Windows 上需要先安装 Git；public 仓库不需要 `gh auth login`。

可选：先用 Git 验证仓库可访问：

```powershell
git ls-remote https://github.com/anki7peng-png/dsh-lxhzj-skins.git
```

## 2. 验收点

- 皮肤管理页显示「2/6 可用」，另外四张主题卡可见且禁用。
- 在「小黑·森林」和「哪吒·电竞」间切换，确认主区域显示所选主题的壁纸与角色。Windows 桌面壳的主框架应透明，侧栏保留自己的底色。
- 先在 DSH 通用设置选择浅色或跟随系统，启用皮肤并重启 DSH，再选「DSH 默认界面」，应恢复之前的外观设置。
- 右下角小黑标题只显示状态（巡林/等待/小憩/雾中），不再追加 `W9` 或其他版本标识。
- 如果确认仍是旧客户端，请完全退出 DSH 再重开，而不是只刷新页面。
- 输入栏右侧有小黑，输入栏与轮数/步数/token/上下文状态仍在底部。
- 鼠标移动时小黑瞳孔跟随；失焦回中。
- 等待提问时，标题旁出现 34px 琥珀头像。

## 3. 已知风险

- 悬浮定位依赖 DSH 0.2.2 的 composer CSS 模块类 `_composerStack`。如果 Windows 端 DSH 版本不同，小黑可能退回普通布局；请记录 DSH 版本。
- 0.1.21 已在 macOS 上用 DSH 0.2.2-rc.5 的隔离 Web 配置验证主题切换，并模拟 Windows 桌面壳验证背景。Windows 实机的壁纸亮度与缩放效果待复测。

## 4. 素材与公开说明

角色“罗小黑”及《罗小黑战记》相关形象版权归 MTJJ 木头 / 寒木春华 / 版权方所有。本仓库公开仅作项目所有者跨设备试用与备份，不商用、不冒充官方；如需公开分发或二次使用，请先处理素材授权。
