# Cloudflare Pages 部署

生成 Pages 输出目录：

```bash
node scripts/build-pages.mjs
```

本地验证：

```bash
npx wrangler pages dev tmp/pages --port 8788
```

部署：

```bash
npx wrangler pages deploy
```

首次部署需要先登录 Cloudflare：

```bash
npx wrangler login
```

`_worker.js` 负责 `/detail` 路由、RSC 请求、`/_next/image` 回退和
`battery-live.js` 注入，线上行为与 `server.mjs` 保持一致。
