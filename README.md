# 手书 Tekaku · 官网

手书 Windows 与 Android 编辑器的中文产品官网。

**Windows 0.13.0 已发布，安全核查仍在进行。** 本版更新标题编辑，新增多光标和可选行号。此前“检测到病毒”的报告尚未确认具体威胁名称与涉事版本。保留防护，不应绕过拦截。见 [核查记录](https://github.com/Linkyyy/tekaku/blob/main/docs/SECURITY-ALERT-0.10.md)。

纯静态 HTML / CSS / JavaScript，**没有构建步骤、运行依赖、外部字体、追踪脚本或账号功能**。图片均随站点提供；五种桌面编辑器皮肤预览来自实际软件界面的浏览器渲染截图。界面功能示意已明确标注。

## 预览

![官网桌面预览](./assets/website-desktop.webp)

直接打开 `index.html`，或在本目录运行任意静态文件服务器：

```sh
python3 -m http.server 8080
```

打开 `http://localhost:8080`。适配桌面、平板、手机，支持键盘访问和减少动态效果设置。不需要 npm install。

## 部署到 Vercel

[一键部署到 Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FLinkyyy%2Ftekaku%2Ftree%2Fgh-pages&project-name=tekaku-website&repository-name=tekaku-website)

链接明确使用 **gh-pages 官网分支**，避免导入仓库默认的旧版 Windows 下载分支。登录 Vercel 后，按页面提示创建你账户下的 `tekaku-website` 仓库和项目，再点击 Deploy。部署成功后，Vercel 会显示实际的 `.vercel.app` 访问地址。

已提供 `vercel.json`：不安装依赖、不执行构建，直接发布当前目录的静态文件。无需配置环境变量或密钥。

如果希望直接关联原仓库而不创建新仓库，在 Vercel 导入 `Linkyyy/tekaku`，将生产分支设为 **gh-pages**，Root Directory 保持仓库根目录，Framework Preset 使用 **Other**，然后部署。这里的仓库根目录已经是官网，不要再填写 `website`。

本地开发仓库中的 `website/` 对应远程 gh-pages 分支的根目录；如果用 Vercel CLI 从本地部署，请在 `website/` 目录运行 `vercel --prod`，并使用你自己的 Vercel 登录授权。

## GitHub Pages（可选）

官网文件位于仓库的 **gh-pages 分支根目录**，可直接作为 Pages 发布目录：

1. 打开 [仓库 Settings → Pages](https://github.com/Linkyyy/tekaku/settings/pages)。
2. Source 选择 **Deploy from a branch**。
3. Branch 选择 **gh-pages**，目录选择 **/ (root)**，保存。

启用并部署成功后的标准地址为 `https://linkyyy.github.io/tekaku/`。仅推送分支不代表 GitHub Pages 已启用；以 Pages 设置页的部署状态为准。

网站全部资源使用相对路径，支持 `/tekaku/` 项目子路径，也可部署至其他静态托管服务。

## 下载与维护

- [Windows 0.13.0 便携包](https://github.com/Linkyyy/tekaku/raw/refs/heads/downloads/windows-v0.13.0/Tekaku-0.13.0-windows-x64.zip)（安全报告仍在核查）
- [版本说明](https://github.com/Linkyyy/tekaku/tree/downloads/windows-v0.13.0)
- 下载 ZIP 的 SHA-256：`91594ad39ad117e54f5dd32329ea5317a642937b90d1810e2297af67046699bc`

新版本发布时，更新 `index.html` 中的版本号、下载链接、体积、最近更新内容和 SHA-256，以及本说明。替换皮肤截图时保留 `assets/editor-{slate,white,paper,sage,night}.webp` 文件名。分享预览图使用 gh-pages 分支上的公开图片地址，不依赖 GitHub Pages 域名；确定正式域名后也可换成站点自身的绝对地址。

桌面端使用系统 WebView2，支持 Windows 10 / 11 x64。1.9 MB 是 ZIP 体积，非内存占用；官网 FAQ 已注明依赖、图片附件移动方式、未签名和 Markdown 支持范围。

## 当前安全核查（未解决）

新截图明确显示“检测到病毒”，不能按此前“下载不常见”的信誉提示处理。下载入口提供 Windows 0.13.0，尚待具体威胁名称，不能认定误报或声称已解除拦截。EXE 仍未签名，不能承诺提示消失。本版核查和校验记录见 [安全检查说明](https://github.com/Linkyyy/tekaku/blob/downloads/windows-v0.13.0/SECURITY-CHECK.md)。[应用源码](https://github.com/Linkyyy/tekaku/tree/main)可复核。下载包应完整解压，保留 EXE 和 WebView2Loader.dll 在同一目录。

## Android 手机版

官网已新增 Android 版介绍、真实编辑界面截图及 [APK 下载](https://github.com/Linkyyy/tekaku/raw/refs/heads/downloads/android-v0.2.0/Tekaku-0.2.0-android.apk)。APK 约 240 KB，支持 Android 8.0+ 和较新的系统 WebView。[使用与构建说明](https://github.com/Linkyyy/tekaku/blob/downloads/android-v0.2.0/ANDROID.md)。

Vercel 一键创建的独立仓库 `Linkyyy/tekaku-website` 以 main 为网站源；上游官网源为本仓库 gh-pages。发布时两者同步，网站无需 npm 构建。

Windows 0.10.0：仅内容保留可见滚动条、滚动条位于大纲右侧、内容区悬浮按钮、可见宽度动画、蓝色图标与 Windows 原生边框缩放。Android APK 保持 0.1.0 不变。

## 0.11 官网同步

主站、导航、下载插画和 favicon 使用与程序一致的蓝色 SVG 标识；favicon 带版本参数刷新旧缓存。默认网站配色和真实软件预览为灰蓝，另外提供四种桌面皮肤切换。Windows 新增多 Tab；Android APK 保持不变。

Windows 0.12.0 与 Android 0.2.0 打开文件默认进入阅读模式，点击“编辑”修改；空段落提示仅出现一次。Android 新增文档抽屉多标签，官网可切换阅读/抽屉的真实截图。Windows 保留单实例文件转交。升级时先完全退出旧版本，再启动本版一次；后续资源管理器打开文件会进入原窗口的标签。

## 0.12 / Android 0.2 官网同步

Windows 下载为 0.12.0，Android 为 0.2.0；五张桌面皮肤和手机版阅读/抽屉预览均更新为本版实际界面的浏览器截图（模拟原生文件桥接）。已有文件默认阅读、新建直接编辑，多标签的文件分别保存，Windows 安全核查提示保持可见。Android 沿用原证书，可覆盖升级。

## Windows 0.12.1 官网同步

更新 Windows 下载链接、校验值与大纲跳转说明。阅读和编辑时都可点击右侧大纲定位，从源码点击会返回正文。
