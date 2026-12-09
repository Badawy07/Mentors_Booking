///<reference types="node" />
import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';
if(existsSync('.env'))process.loadEnvFile();
export default defineConfig({
  testDir:'./e2e',
  outputDir:'../test-results',
  workers:1,
  timeout:90000,
  use:{
    baseURL:process.env.CUSTOMER_TEST_ORIGIN??'http://127.0.0.1:3000',
    browserName:'chromium',
    actionTimeout:10000,
    launchOptions:{executablePath:process.env.CHROMIUM_PATH||undefined},
    trace:'retain-on-failure'
  }
});
