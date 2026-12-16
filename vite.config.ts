import { defineConfig } from 'vite';

/**
 * GitHub Pages 项目站点部署在 https://<user>.github.io/<repo>/ 子路径下。
 * 默认 base 为 /lilyland-playground/，可通过环境变量 BASE_PATH 覆盖
 * （例如以后绑定自定义域名时：BASE_PATH=/ npm run build）。
 */
const base = process.env.BASE_PATH || '/lilyland-playground/';

export default defineConfig({
  base,
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1600,
  },
});
