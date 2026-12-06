import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Tauri로 감쌀 때도 같은 설정을 쓰도록 포트를 고정한다.
export default defineConfig({
  // 어느 주소 아래에 올려도(예: 깃허브 페이지의 /cardboard/) 파일을 찾을 수 있게 상대 경로로 만든다
  base: './',
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  clearScreen: false,
});
