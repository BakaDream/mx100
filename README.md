# MX100 网页驱动离线备份

[原站](https://mx100.yjx2012.com/) 的本地静态镜像，用于在原站不可访问时继续配置 MX100 鼠标。

> 非官方备份，与鼠标厂商无关。仅建议个人自用，请勿公开分发页面资源。

## 项目说明

原站是一个部署在腾讯云 COS/CDN 上的 Next.js 静态站点，鼠标配置通过浏览器
WebHID（`navigator.hid`）直接与设备通信，不依赖后端接口或云端账号。

本仓库保存了页面运行所需的全部静态资源，并附带一个零依赖的本地 HTTP 服务器，
用于在断网环境下继续使用原网页驱动。

### 已包含

- 首页 `/`：设备发现与添加
- 配置页 `/detail`：DPI、回报率、按键、宏、灯光、配置方案等
- 配置页右上角电量显示为实时百分比（`battery-live.js`）
- 全部入口 JS、按需加载 JS、CSS、RSC 数据、SVG 图标和产品图
- Next.js 静态导出所需的 `.txt` 路由数据和构建清单

### 不包含

- 鼠标固件
- 厂商安装包或桌面驱动
- 原站引用的 G3/G7/G7 Pro 固件工具压缩包（源站链接本身已 404）

## 目录结构

```text
.
├── site/                 # 原站静态镜像
│   ├── index.html        # 首页
│   ├── detail.html       # 配置页
│   ├── index.txt         # 首页 RSC 数据
│   ├── detail.txt        # 配置页 RSC 数据
│   ├── battery-live.js   # 详情页电量增强脚本
│   ├── logo.png
│   ├── products/
│   ├── svgs/
│   └── _next/
├── server.mjs            # 本地静态服务器
├── start.sh              # Linux / macOS 启动脚本
└── start.cmd             # Windows 启动脚本
```

## 环境要求

- Node.js 18 或更高版本
- Chrome 或 Edge（需要支持 WebHID 的 Chromium 内核浏览器）
- 鼠标已通过 USB 线或 2.4G 接收器连接

Firefox、Safari 不支持 WebHID，无法使用配置功能。

## 快速开始

### Linux / macOS

```bash
./start.sh
```

或者：

```bash
node server.mjs
```

### Windows

双击 `start.cmd`，或在命令行中运行：

```bat
node server.mjs
```

启动后用 Chrome 或 Edge 打开：

```text
http://127.0.0.1:8787/
```

进入页面后点击“添加新设备”，按浏览器提示授权鼠标，然后进入配置页。

> 不要直接双击 `index.html` 用 `file://` 打开。WebHID 只在安全上下文中可用，
> `http://127.0.0.1` 和 `https://` 属于安全上下文，`file://` 不是。

## 使用说明

1. 连接鼠标。
2. 启动本地服务器。
3. 用 Chrome/Edge 打开 `http://127.0.0.1:8787/`。
4. 点击“添加新设备”，在浏览器弹窗中选择鼠标并授权。
5. 进入配置页，修改 DPI、回报率、按键、宏、灯光等设置。
6. 修改完成后确认写入设备；建议重新插拔鼠标再读取一次，确认设置已保存。

鼠标的设置通常保存在板载内存中，浏览器授权只影响当前电脑上的页面访问权限。

### 查看精确电量

进入配置页后，右上角电量会直接显示当前百分比，每 30 秒刷新一次；充电时图标会切换为充电状态。电量来自鼠标固件，精度为 1%，不需要额外打开页面。

## 配置数据

页面会把配置方案和宏保存在浏览器 `localStorage` 中，常见键名包括：

- `profiles`
- `mouse_macro`
- `macro_*`
- 语言、主题等界面偏好

这些数据按“协议 + 域名 + 端口”隔离。默认地址是 `127.0.0.1:8787`，
修改端口后会变成另一个来源，之前的配置方案可能看不到。

如果原站还能访问，建议先在原站用配置页自带的“导出”功能导出配置方案，
再在本地镜像中导入。也可以在原站和本地页面分别执行下面的代码迁移
`localStorage`：

<details>
<summary>导出原站 localStorage</summary>

在原站按 F12 打开 Console，执行：

```js
(() => {
  const data = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    data[key] = localStorage.getItem(key);
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "mx100-localstorage.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
})();
```

</details>

<details>
<summary>导入到本地镜像</summary>

在本地页面 Console 中执行，选择刚才导出的 JSON：

```js
(() => {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.onchange = async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    const data = JSON.parse(await file.text());
    for (const [key, value] of Object.entries(data)) {
      localStorage.setItem(key, value);
    }
    console.log("已恢复，刷新页面生效");
  };
  input.click();
})();
```

</details>

## 本地服务器说明

`server.mjs` 是一个零依赖的 Node.js 静态服务器，针对 Next.js 静态导出做了以下处理：

- `/` 返回 `site/index.html`
- `/detail` 和 `/detail/` 返回 `site/detail.html`
- `_rsc` 请求返回对应的 `index.txt` 或 `detail.txt`
- `/_next/image` 请求回退到原始图片文件
- 向 HTML 页面注入 `battery-live.js`，把详情页电量分档替换为实时百分比
- 未知路径返回 `site/404.html`

默认只监听 `127.0.0.1:8787`，不会暴露到局域网。

如需修改监听地址或端口，可以使用环境变量：

```bash
HOST=127.0.0.1 PORT=8787 node server.mjs
```

但修改端口会改变 `localStorage` 的来源，建议保持默认值。

## Cloudflare Pages 部署

仓库提供了 Cloudflare Pages 版本的 Worker，线上不需要运行 `server.mjs`：

```bash
node scripts/build-pages.mjs
npx wrangler pages dev tmp/pages --port 8788
```

本地验证通过后部署：

```bash
npx wrangler login
npx wrangler pages deploy
```

`_worker.js` 会处理 `/detail` 路由、RSC 数据、`/_next/image` 图片回退，
并向 HTML 注入 `battery-live.js`。部署配置见 `cloudflare/README.md`。

## 验证情况

当前镜像已完成以下验证：

- 首页、配置页和全部静态资源可在断网环境加载
- 无头 Chromium 能正常渲染首页，显示“当前发现 0 个设备”
- `/detail` 在未连接鼠标时按预期提示找不到设备
- `_rsc`、`_next/image` 和 404 路径均能正确响应
- `battery-live.js` 注入正常；无头 Chromium 用模拟 HID 响应验证了详情页电量、充电状态和图标显示
- 镜像共 51 个文件，约 2.3 MB

实机功能仍需在真实鼠标上复测：

- 设备识别、电量、连接方式和固件版本读取
- DPI 档位与数值修改
- 回报率修改
- 按键映射、宏、灯光效果
- 配置方案的新建、切换、重命名、删除、导出和导入
- 重新插拔或重启电脑后设置是否保持

## 已知限制

- 仅支持 Chrome/Edge 等 Chromium 内核浏览器。
- 电量协议只返回 0–100 的整数百分比和充电标志，不提供电压或电流，无法做到亚 1% 精度。
- 不包含固件升级文件；源站相关工具链接已经失效。
- 原站若停止维护，本镜像不会获得新功能或新设备支持。
- 浏览器未来版本可能调整 WebHID 行为，建议保留一个可用的便携版浏览器。
- 本镜像仅用于个人备份，不保证与厂商后续版本一致。

## 常见问题

### 页面打不开

确认 `node server.mjs` 仍在运行，并检查 `8787` 端口是否被占用。

### 提示“仅支持 Chrome 和 Edge 浏览器”

请使用 Chrome、Edge 或其他支持 WebHID 的 Chromium 内核浏览器，不要使用 Firefox
或 Safari。

### 页面能打开但发现不了设备

检查鼠标是否已连接、是否被其他驱动软件占用，并重新点击“添加新设备”完成浏览器授权。

### 之前的配置方案不见了

确认访问地址仍是 `http://127.0.0.1:8787/`。换端口、换浏览器或清理站点数据都会导致
`localStorage` 不可见，需要重新导入备份。

## 免责声明

本项目是对公开网页的非官方离线备份，仅用于个人保留设备配置能力。页面资源及相关商标
归原权利人所有。使用本镜像造成的设备设置变更或数据丢失，由使用者自行承担。
