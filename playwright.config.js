export default {
  testDir: "tests",
  testMatch: "**/*.pw.ts",
  timeout: 90000,
  use: { baseURL: "http://127.0.0.1:3000" },
  webServer: {
    command: "node_modules/.bin/vite preview --port 3000",
    url: "http://127.0.0.1:3000",
  },
};
