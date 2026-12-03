# Windows 0.13.0 安全核查

此前“检测到病毒”的报告仍缺少威胁名称、命中文件和版本。0.13.0 更新标题编辑、多光标与行号，EXE 尚未签名。若被拦截，请保留防护并记录提示。[历史核查](https://github.com/Linkyyy/tekaku/blob/main/docs/SECURITY-ALERT-0.10.md)

构建校验了 WebView2 SDK 加载器的固定 SHA-256。ZIP 完整性与包内 EXE、SDK DLL 的校验均通过。

ClamAV 1.5.4 在断网容器中扫描最终 EXE、DLL 和 ZIP，三个文件均未检出。使用病毒库 28164（2026-10-25），扫描提示病毒库已过期。Windows Defender 尚未实机复核。[扫描日志](checks/clamav-release.txt) · [本版检查](RELEASE-CHECK.md)
