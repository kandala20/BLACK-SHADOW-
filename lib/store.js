import fs from 'node:fs';
import path from 'node:path';
import config from '../config.js';

const defaultState = () => ({
  settings: {
    mode: config.mode,
    prefix: config.prefix,
    autoRead: config.autoRead,
    autoTyping: config.autoTyping,
    autoStatusView: config.autoStatusView,
    menuTheme: 'black-gold',
    botName: config.botName,
    ownerName: config.ownerName,
    timezone: config.timezone,
  },
  groups: {},
  customCommands: {},
  plugins: {},
  broadcastOptIns: [],
  economy: {},
});

const state = {
  socket: null,
  startedAt: Date.now(),
  commandCount: 0,
  ...defaultState(),
  warnings: new Map(),
  notes: new Map(),
  todos: new Map(),
  reminders: new Map(),
};

let stateFile = null;

function persist() {
  if (!stateFile) return;
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  const data = {
    settings: state.settings,
    groups: state.groups,
    customCommands: state.customCommands,
    plugins: state.plugins,
    broadcastOptIns: state.broadcastOptIns,
    economy: state.economy,
  };
  const temporary = `${stateFile}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(temporary, stateFile);
}

export function initializeStore(filePath = path.join(config.sessionDir, 'bot-state.json')) {
  stateFile = filePath;
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  let saved;
  try {
    saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      stateFile = null;
      throw new Error(`Could not load persistent bot state: ${error.message}`, { cause: error });
    }
  }

  const defaults = defaultState();
  state.settings = { ...defaults.settings, ...(saved?.settings || {}) };
  config.botName = state.settings.botName;
  config.ownerName = state.settings.ownerName;
  config.timezone = state.settings.timezone || config.timezone;
  state.groups = saved?.groups && typeof saved.groups === 'object' ? saved.groups : {};
  state.customCommands =
    saved?.customCommands && typeof saved.customCommands === 'object' ? saved.customCommands : {};
  state.plugins = saved?.plugins && typeof saved.plugins === 'object' ? saved.plugins : {};
  state.broadcastOptIns = Array.isArray(saved?.broadcastOptIns) ? saved.broadcastOptIns : [];
  state.economy = saved?.economy && typeof saved?.economy === 'object' ? saved.economy : {};
}

export function setSocket(sock) {
  state.socket = sock;
}

export function getSocket() {
  return state.socket;
}

export function uptimeSeconds() {
  return Math.floor((Date.now() - state.startedAt) / 1000);
}

export function bumpCommandCount() {
  state.commandCount += 1;
}

export function getSettings() {
  return state.settings;
}

export function setSetting(key, value) {
  state.settings[key] = value;
  persist();
}

const defaultGroupSettings = () => ({
  antilink: false,
  antispam: false,
  antibot: false,
  antitag: false,
  antiforward: false,
  antigif: false,
  antiimage: false,
  antivideo: false,
  antiaudio: false,
  anticontact: false,
  antigroupmention: false,
  antiviewonce: false,
  antiforeign: false,
  antisticker: false,
  welcome: true,
  goodbye: true,
  welcomeText: 'Welcome to the group!',
  goodbyeText: 'Goodbye and good luck.',
});

export function getGroupSettings(groupJid) {
  if (!state.groups[groupJid]) state.groups[groupJid] = defaultGroupSettings();
  else state.groups[groupJid] = { ...defaultGroupSettings(), ...state.groups[groupJid] };
  return state.groups[groupJid];
}

export function setGroupSetting(groupJid, key, value) {
  getGroupSettings(groupJid)[key] = value;
  persist();
}

export function getGroupWarning(groupJid, userJid) {
  return Number(getGroupSettings(groupJid).warnings?.[userJid] || 0);
}

export function addGroupWarning(groupJid, userJid) {
  const settings = getGroupSettings(groupJid);
  settings.warnings ||= {};
  settings.warnings[userJid] = Number(settings.warnings[userJid] || 0) + 1;
  persist();
  return settings.warnings[userJid];
}

export function resetGroupWarning(groupJid, userJid) {
  const settings = getGroupSettings(groupJid);
  if (settings.warnings) delete settings.warnings[userJid];
  persist();
}

export function listCustomCommands() {
  return state.customCommands;
}

export function addCustomCommand(name, response) {
  if (state.customCommands[name] || state.plugins[name]) throw new Error('COMMAND_EXISTS');
  state.customCommands[name] = { name, response };
  persist();
}

export function deleteCustomCommand(name) {
  if (!state.customCommands[name]) return false;
  delete state.customCommands[name];
  persist();
  return true;
}

export function listPlugins() {
  return state.plugins;
}

export function installPlugin(plugin, { replace = false } = {}) {
  if (state.plugins[plugin.name] && !replace) throw new Error('PLUGIN_EXISTS');
  state.plugins[plugin.name] = plugin;
  persist();
}

export function deletePlugin(name) {
  if (!state.plugins[name]) return false;
  delete state.plugins[name];
  persist();
  return true;
}

export function setBroadcastOptIn(chatJid, enabled) {
  const next = new Set(state.broadcastOptIns);
  if (enabled) next.add(chatJid);
  else next.delete(chatJid);
  state.broadcastOptIns = [...next];
  persist();
}

export function getBroadcastOptIns() {
  return [...state.broadcastOptIns];
}

export function getEconomyAccount(userJid) {
  state.economy[userJid] ||= { balance: 100, lastDaily: 0, lastWork: 0 };
  return state.economy[userJid];
}

export function updateEconomyAccount(userJid, changes) {
  const account = getEconomyAccount(userJid);
  Object.assign(account, changes);
  persist();
  return account;
}

export function exportSafeSettings() {
  return {
    settings: { ...state.settings },
    groupCount: Object.keys(state.groups).length,
    customCommandCount: Object.keys(state.customCommands).length,
    pluginCount: Object.keys(state.plugins).length,
    broadcastOptInCount: state.broadcastOptIns.length,
  };
}

export function createConfigurationBackup() {
  if (!stateFile) throw new Error('Persistent state is not initialized');
  const backupDirectory = path.join(path.dirname(stateFile), 'backups');
  fs.mkdirSync(backupDirectory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDirectory, `bot-state-${stamp}.json`);
  fs.writeFileSync(
    backupFile,
    JSON.stringify({
      settings: state.settings,
      groups: state.groups,
      customCommands: state.customCommands,
      plugins: state.plugins,
      broadcastOptIns: state.broadcastOptIns,
    }, null, 2),
    { mode: 0o600 },
  );
  const entries = fs.readdirSync(backupDirectory)
    .filter((name) => /^bot-state-.*\.json$/.test(name))
    .sort()
    .reverse();
  for (const oldName of entries.slice(20)) {
    fs.rmSync(path.join(backupDirectory, oldName));
  }
  return { backupFile, backupCount: fs.readdirSync(backupDirectory).length };
}

export default state;
