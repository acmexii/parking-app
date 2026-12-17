import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// --mode static: GitHub Pages 용. 서버 없이 브라우저 저장소로 동작하고, 하위 경로에서도 열리게 상대 경로를 쓴다.
export default defineConfig(({ mode }) => ({
  root: 'client',
  base: mode === 'static' ? './' : '/',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: { proxy: { '/api': 'http://localhost:3000' } },
}));
