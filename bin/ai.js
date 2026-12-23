#!/usr/bin/env node
// AI Configuration CLI for AstroPro
// Usage: npm run ai:<command>

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const CONFIG_PATH = '/sessions/hopeful-festive-mccarthy16cb1d/mnt/astropro/backend/.env';
const CLOUD_CONFIG = {
  MANUAL: { rate: 0.10, type: 'GST' },
  AUTO: { fallback: 'US', fallback_enabled: true },
  THIRD_PARTY: { provider: 'stripe_tax', key: '', webhook: '' },
  AI: { model: 'llama3.2:latest', enabled: true, fallback_to_manual: true }
};

function readEnv() {
  const content = fs.readFileSync(CONFIG_PATH, 'utf-8');
  const lines = content.split('\n');
  const env = {};
  for (const line of lines) {
    const match = line.match(/^([A-Z_]+)=(.*)/);
    if (match) {
      env[match[1]] = match[2];
    }
  }
  return env;
}

function setEnv(key, value) {
  const lines = fs.readFileSync(CONFIG_PATH, 'utf-8').split('\n');
  const newLines = lines.map(line => {
    const match = line.match(/^(.*)=.*/);
    if (match && match[1] === key) {
      return `${key}=${value}`;
    }
    return line;
  });
  fs.writeFileSync(CONFIG_PATH, newLines.join('\n'));
}

function get(key) {
  const match = fs.readFileSync(CONFIG_PATH, 'utf-8').match(new RegExp(`^${key}=(.*)$`, 'm'));
  return match ? match[1].trim() : '';
}

function appendEnv(key, value) {
  const content = fs.readFileSync(CONFIG_PATH, 'utf-8');
  if (!content.includes(`${key}=`)) {
    fs.appendFileSync(CONFIG_PATH, `\n${key}=${value}`);
  }
}

const command = process.argv[2];

switch (command) {
  case 'mode':
    const mode = process.argv[3];
    if (!['MANUAL', 'AUTO', 'THIRD_PARTY', 'AI'].includes(mode)) {
      console.error('Invalid mode. Use: MANUAL, AUTO, THIRD_PARTY, AI');
      process.exit(1);
    }
    setEnv('TAX_MODE', mode);
    console.log(`TAX_MODE set to ${mode}`);
    break;
    
  case 'model':
    const model = process.argv[3];
    setEnv('TAX_AI_MODEL', model);
    console.log(`TAX_AI_MODEL set to ${model}`);
    break;
    
  case 'fallback':
    const fallback = process.argv[3];
    setEnv('TAX_AI_FALLBACK_TO_MANUAL', fallback);
    console.log(`TAX_AI_FALLBACK_TO_MANUAL set to ${fallback}`);
    break;
    
  case 'status':
    const env = readEnv();
    console.log('Current AI Configuration:');
    console.log(`  TAX_MODE: ${env.TAX_MODE || 'not set'}`);
    console.log(`  TAX_AI_ENABLED: ${env.TAX_AI_ENABLED || 'not set'}`);
    console.log(`  TAX_AI_MODEL: ${env.TAX_AI_MODEL || 'not set'}`);
    console.log(`  TAX_MANUAL_RATE: ${env.TAX_MANUAL_RATE || '0.10'}`);
    console.log(`  TAX_MANUAL_TYPE: ${env.TAX_MANUAL_TYPE || 'GST'}`);
    console.log(`  TAX_THIRD_PARTY_PROVIDER: ${env.TAX_THIRD_PARTY_PROVIDER || 'not set'}`);
    console.log(`  TAX_AI_FALLBACK_TO_MANUAL: ${env.TAX_AI_FALLBACK_TO_MANUAL || 'not set'}`);
    break;
    
  case 'toggle':
    const current = get('TAX_MODE');
    const newMode = current === 'MANUAL' ? 'AUTO' : 'MANUAL';
    setEnv('TAX_MODE', newMode);
    console.log(`TAX_MODE toggled from ${current} to ${newMode}`);
    break;
    
  case 'list-modes':
    console.log('Available modes: MANUAL, AUTO, THIRD_PARTY, AI');
    break;
    
  default:
    console.error('Usage: npm run ai <command>');
    console.log('Commands: mode, model, fallback, status, toggle, list-modes');
    process.exit(1);
}
