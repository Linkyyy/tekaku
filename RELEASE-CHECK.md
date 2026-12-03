# Windows 0.13.0 发布检查

2026-12-03（日本时间）

| 检查 | 结果 |
| --- | --- |
| 界面回归 | Chromium 运行 83 项，82 项通过。标题编辑、多光标、中文输入法提交和行号测试通过。列表缩进测试偶发失败，在发布前的 0.12.1 源码（`fd4d9e3`）上也复现。 |
| 包内界面 | ZIP 内 EXE 嵌入的 HTML 与通过 Chromium 测试的内嵌页面逐字节一致。 |
| Go | Linux 上 18 项测试通过，启用 race detector。Windows x64 测试二进制交叉编译成功。 |
| Windows x64 构建 | Go 1.27.3，两次构建的 EXE 字节一致。文件和产品版本均为 0.13.0.0，SDK 加载器与源码指定的 SHA-256 一致。 |
| 便携 ZIP | 1,922,788 字节。ZIP 完整性及包内 EXE 和 DLL 校验通过。 |
| 官网 | 在 390、768、1440 像素宽度下验证版本及更新说明、Windows 和 Android 下载链接、校验值复制及页面宽度。 |
| 扫描 | ClamAV 1.5.4 使用 2026-10-25 的病毒库扫描 EXE、DLL 和 ZIP，3 个文件均未检出。病毒库存在过期提示。 |

Windows 实机启动、原生窗口和 Windows Defender 尚未验证。

[桌面测试](checks/desktop-tests.txt) · [列表复测](checks/list-indent-retry.txt) · [0.12.1 对照](checks/list-indent-baseline-repeat.txt) · [Go 测试](checks/go-tests.txt) · [官网检查](checks/website-tests.txt) · [完整扫描日志](checks/clamav-release.txt) · [SHA-256](SHA256SUMS.txt)
