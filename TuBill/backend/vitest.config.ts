import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@tubill/shared': path.resolve(__dirname, '../shared/index.ts')
    }
  },
  test: {
    globals: true,
    environment: 'node'
  }
});
