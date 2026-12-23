# AnkleScopeApp · 踝界 R4

安卓训练端与康复师工作台。手机通过 Web Bluetooth 读取 ESP32 的 R4 帧，在本地记录装置姿态、触限及回中，经过训练者确认后与工作台同步。支持中英文、实时曲线、断网续传、训练对比、CSV 和打印为 PDF。没有样机时可以选择有明确标识的模拟体验。

## 众筹演示

电脑打开 `/therapist/link` 即可扫码，或从 `/therapist` 选中训练者后点击「联动手机」。用安卓 Chrome 打开二维码中的专属链接，等「已联动」出现，再点「开始训练」。暂停、继续和结束都由手机控制。电脑在「近期训练记录」中保留本页最近 10 次联动结果。扫码链接仅供本次拍摄使用，请勿公开分享。刷新电脑后需重新扫码。

联动版使用 Cloudflare Worker 的独立 StudioRelay 通过 WebSocket 转发播放帧序号、暂停分段、侧别和会话时间，不存储训练记录。每个房间只接入一个手机和一个工作台，持续连接上限两小时。无需工作台密钥，不能用于真实硬件或患者。开发联调使用 `npm run dev:cf` 或 `npm run test:cf`。普通 Node 本机版仅支持单独演示和原有账号流程。

公开首页只保留一个「连接蓝牙 / Connect BLE」按钮，点击立即播放 25 Hz 模拟训练。设备栏显示 **Orbit R4-01**，设备详情和报告中注明模拟数据。应用品牌和 ESP32 广播名保持不变。此入口不请求蓝牙、不读写 IndexedDB、不调用后台。报告仅保留在当前页面的内存中，最近 10 次可查看，刷新后清空。语言偏好和应用静态缓存仍保留。宣传素材中请保留模拟标识。

通过「我的 → 切换至真实设备模式」或 `/?mode=device` 可使用原版硬件连接、记录和授权流程。真实连接时显示设备提供的名称。康复师的专属邀请链接也会进入此模式。

## 通过 GitHub 部署到 Cloudflare

请使用 **Cloudflare Workers** 的 Git 集成，选择 `zhengyongxiong/AnkleScopeApp` 仓库。前端静态资源与动态 API 由同一个 Worker 提供。单独托管 `dist` 会缺少绑定和同步功能。

| 设置 | 值 |
| --- | --- |
| Worker 名称 | `anklescopeapp`，应与 [wrangler.jsonc](wrangler.jsonc) 一致 |
| 生产分支 | `main` |
| 项目根目录 | 仓库根目录 |
| Node.js | 24，已提供 `.node-version` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| 运行时密钥（Secret） | `THERAPIST_KEY`，自行生成并妥善保存 |
| 可选的工作台名称 | 修改 [wrangler.jsonc](wrangler.jsonc) 内的 `AS_CLINIC` |

**配置登录密钥**。在自己的设备上生成随机字符串，例如运行 `openssl rand -hex 32`。在 Worker 的 Settings → Variables and Secrets 里添加类型为 **Secret** 的 `THERAPIST_KEY` 并保存部署。它需要至少 24 个字符。不要把值写在 GitHub、构建命令、二维码或公开日志中。仅在构建环境里填写不会启用运行时 API。密钥缺失时，页面可以打开，API 会拒绝请求并返回 `503 setup`。轮换该密钥后需重新登录工作台。

**存储**。配置已声明一个启用 SQLite 的 Durable Object 及首次迁移。每个部署环境对应一个训练工作台，无需手填 D1 数据库 ID。邀请码、绑定与完整记录保存在该对象中。实时预览保留最近一段数据，停止推送后约 7 秒隐藏。重启时预览可能短暂中断，已保存记录仍可读取。上线前请检查所用 Cloudflare 计划的资源限制。不要随意更改持久对象名称、类名或迁移历史。

### 部署后扫码

将下列路径接在同一个正式 HTTPS 域名后面。全程无需 USB。

| 路径 | 用途 |
| --- | --- |
| `/` | 众筹模拟训练。可在安卓 Chrome 中添加到主屏幕 |
| `/?mode=device` | 硬件连接和康复师绑定 |
| `/orbit` | 宣传片专用入口，兼容缓存过旧版的手机 |
| `/qr` | 按当前域名生成公开二维码，可下载 SVG，仅含应用入口 |
| `/therapist` | 免登录演示工作台，支持独立回放、扫码联动、进度对比和报告。 |
| `/therapist?mode=clinic` | 康复师登录，创建一次性邀请、查看实时和历史记录 |

1. 只体验界面时，打开 `/qr`，用安卓相机扫码后在 Chrome 中点击「连接蓝牙」。
2. 要看双端实时数据，先在电脑打开 `/therapist?mode=clinic`，用上面配置的密钥登录。点「邀请训练者」，填写测试代号。只向这位训练者展示一次性邀请二维码，10 分钟内有效。
3. 手机扫描**邀请二维码**，或在「我的」输入 8 位邀请码。确认接收方，勾选同意后绑定，再开始一段新的训练。绑定前的记录不会补传。
4. 工作台点击「实时监测」。试用时选择模拟记录，使用 R4 实物时选择设备记录。点击「结束」后核对两端的报告与 CSV。录制期间保持手机应用在前台。

使用一个固定域名，避免分别打开预览域名与生产域名。二维码不调用外部服务。浏览器授权蓝牙仅用于手机与装置通信，后台通过 HTTPS 接收记录。演示环境请使用代号和非敏感测试数据，未经医疗场景合规及实物安全验证。

[Cloudflare 构建配置](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [运行时密钥](https://developers.cloudflare.com/workers/configuration/secrets/) · [SQLite Durable Objects](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) · [平台限制](https://developers.cloudflare.com/durable-objects/platform/limits/)

## 本地运行

从 GitHub 克隆后先用 Node.js 24 在项目根目录执行 `npm ci` 和 `npm run build`。使用含 dist 目录的预构建压缩包时，可跳过这两步。

1. macOS 双击 **启动踝界.command**，保留终端窗口。需要 Node.js 22.11 或更高版本，推荐 24。Windows、Linux 可在解压目录执行 `node --experimental-sqlite server/start.mjs`。
2. 在电脑打开 [训练端](http://127.0.0.1:8787/)，选择 **连接蓝牙**。这会立即开始一段带模拟标记的训练。运行 15 秒后点「结束」，查看报告、导出 CSV 或打印为 PDF。每页右上角的 EN / 中文 可切换语言。
3. 想体验双端共享，可先打开 [康复师工作台](http://127.0.0.1:8787/therapist?mode=clinic)。登录密钥在当前项目隐藏目录 `.private/therapist.txt`，首次运行自动生成。Mac 可双击 **打开康复师工作台.command** 同时打开本机密钥文件和登录页。不要把密钥提供给训练者。
4. 康复师点击「邀请训练者」，用代号建立档案。手机进入 `/?mode=device` 的「我的」，输入 8 位邀请码，或在手机已能访问服务后扫描邀请码。核对接收方并同意共享，点「确认绑定」。邀请码 10 分钟有效，仅可使用一次。
5. 回到手机「训练」，选左右侧后选择「连接蓝牙」，或点击顶部设备栏选择「使用模拟数据训练」。手机和工作台分别有独立的语言开关。实时预览会有约 1 到 3 秒传输与刷新延迟，结束后上传完整曲线。相同来源和同一侧别的两次记录可对比。模拟数据单独展示。

## 本地服务如何在手机上打开

**仅在 Mac 上启动服务，手机不会自动访问这台电脑。** 任选一种已具备条件的方式。手机用 Chrome 打开，首次加载等几秒完成缓存。在浏览器菜单选「添加到主屏幕」或「安装应用」。

### USB 本地联调

1. 使用数据线连接自己的安卓手机和 Mac。在手机开发者选项里启用 USB 调试，核对并接受自己电脑的调试授权。
2. 电脑 Chrome 打开 `chrome://inspect/#devices`，勾选 Discover USB devices，在列表中确认手机。点击 Port forwarding。左栏填 `8787`，右栏填 `127.0.0.1:8787`，勾选 Enable port forwarding 后点 Done。
3. 安卓 Chrome 打开 [http://localhost:8787/](http://localhost:8787/) 或扫工作台生成的二维码。此处 localhost 指手机上的转发端口。没有 USB 转发时手机直接输入该地址无法访问 Mac。
4. 若已有 Android Platform Tools，可双击 **安卓USB连接.command**。识别到一台已授权的 USB 手机时会调用 `adb -d reverse --no-rebind tcp:8787 tcp:8787`，否则显示上面的 Chrome 操作。两种转发方式只需选一种。
5. 手机端点击「连接蓝牙」并选择 AS-R4 或 AnkleScope R4。给 Chrome 必要的蓝牙或附近设备权限。蓝牙在手机与训练器之间直接传输，USB 只负责访问后台。联调期间保持页面前台。
6. 结束后关闭端口转发并按需撤销 USB 调试授权。用 adb 创建映射的可执行 `adb -d reverse --remove tcp:8787`。

官方参考为 [Chrome 安卓 USB 转发](https://developer.chrome.com/docs/devtools/remote-debugging/local-server)、[Web Bluetooth](https://developer.chrome.com/docs/capabilities/bluetooth) 和 [MDN PWA 安装条件](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)。

### 自有可信 HTTPS 地址

若康复师与训练者不在同一台电脑旁，需要双方可达且手机信任的 HTTPS 域名。普通局域网 HTTP、直接双击 index.html、只上传 dist 静态目录都不能提供完整的设备与后台体验。服务端支持 TLS，默认仅监听本机。

下列命令用于已有符合条件的受控环境。用真实主机地址、域名、端口和完整证书链替换示例值。不要把私钥放进 dist 或公开包。请配置防火墙，仅向预期的测试设备开放。

```sh
AS_HOST=192.0.2.10 AS_ORIGIN=https://training.example.org:8787 \
AS_CERT=/private/path/fullchain.pem AS_KEY=/private/path/key.pem \
AS_DATA=/private/path/anklescope-data AS_CLINIC='AnkleScope Lab' \
node --experimental-sqlite server/start.mjs
```

网站根路径是手机端，`/therapist?mode=clinic` 是工作台。切换 localhost、127.0.0.1、域名或端口会更换浏览器的存储空间，建议固定一个手机访问地址。升级后请关闭此前所有标签页再打开。

## 数据、权限和工程边界

- 本版面向一个受控演示团队、一个康复师工作台及多个训练者代号。工作台会话 12 小时，手机授权 30 天。每个代号同一时刻只允许一个手机授权。一个手机浏览器配置文件供一位训练者使用。
- 未绑定的记录只保存在手机。新绑定不会追溯上传过去的记录。断网时在 IndexedDB 保存，应用打开且网络恢复后自动重试，也可以到「我的」点击「同步记录」。手机被强制关闭时可在「记录」中恢复最近一次检查点。草稿需要主动保存才上传。
- 取消绑定或由工作台撤销后，原授权的待传记录不会交给新授权。手机删除本地记录不会删除服务器副本。后台「档案管理」可撤销绑定或删除该档案和服务器数据。更换使用人前应导出所需数据、解绑并清除原个人浏览器站点数据。
- Node 本地版密钥与 SQLite 数据库存放在服务器 `.private/`。也可用 AS_DATA 指定非公开目录、用 THERAPIST_KEY 指定高强度随机密钥。服务只公开 dist 目录中的指定资源。API 使用同源检查、HttpOnly 和 SameSite=Strict 会话及失败频率限制。HTTPS 模式会话增加 Secure。未实现数据库静态加密、医务人员分级权限、法定审计或设备身份认证。请仅用于工程验证和测试代号，未评估真实医疗数据使用条件。
- 手机实测需要 R4 v1 兼容蓝牙固件。参考实现是 ESP32-WROOM-32 + MPU-6050，默认触点输入关闭，需核对硬件并启用。没有触点时仍能测姿态，触限与回中显示横线。测量的是托盘姿态，不等于人体关节角度。不得将演示数据、算法阈值或测试结果作为康复依据。
- [协议、引脚与固件联调清单](docs/BLE.md) · [测试证据与限制](docs/Verification.md) · [前端库许可](docs/THIRD_PARTY_LICENSES.txt)

## 开发与复验

```sh
npm ci
npm run build
npm test
npx playwright install chromium
npm run test:browser
npm run check:cf
npm run test:cf
```

本地服务本身只依赖 Node 内置模块。Cloudflare 开发工具建议用 Node.js 24，Wrangler 需要至少 22.19。构建用 React 和 esbuild。自动化测试另需 Python 3、OpenSSL 3、Playwright Chromium，二维码图像解码测试需 Python OpenCV。Node 22 的 node:sqlite 可能输出实验性接口提示。

- `src/` 包含训练器、BLE、IndexedDB、WebGL 和两端页面。 `shared/telemetry.mjs` 是手机与服务端共用的帧解析和指标计算。
- `server/` 为 HTTP(S) API 和 SQLite。 `public/` 含应用清单及 R4 几何。 `dist/` 含预构建资产。 `scripts/model.py` 是从原项目 Fusion 三角网格重新导出的可选工具，运行应用不需要原始 CAD。
- `firmware/main.py` 是硬件主循环和 BLE 外设，`firmware/r4.py` 是姿态融合和编码。 `tests/` 只使用临时数据库，浏览器测试的虚拟外设代码不会打包进应用。
- 本地运行时使用 Control + C 停止。保留 .private 目录以保留数据库与本机密钥。分发时请仅发送干净压缩包。


### 本地验证 Cloudflare

`npm run check:cf` 在本地构建并执行 Wrangler dry-run。 `npm run test:cf` 通过临时密钥、本地 workerd 和两个浏览器环境检查持久化、二维码、授权与同步，需要 macOS 或 Linux、Python OpenCV 和 Playwright Chromium。两条命令均不发布网站。

如需手动调试，可在未跟踪的 `.dev.vars` 中设定仅供本机使用的 `THERAPIST_KEY`，然后运行 `npm run dev:cf`。本机 Wrangler、Node 服务与线上 Worker 的存储相互独立。
