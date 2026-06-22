const colors = {
  reset: '\x1b[0m',
  blue: '\x1b[34m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  cyan: '\x1b[36m'
};

const timestamp = () => new Date().toISOString();

const format = (label, color, icon, message) => `${color}[${label}] ${timestamp()} ${icon} ${message}${colors.reset}`;

export function info(message) {
  console.log(format('INFO', colors.blue, 'ℹ️', message));
}

export function warn(message) {
  console.warn(format('WARN', colors.yellow, '⚠️', message));
}

export function error(message) {
  console.error(format('ERROR', colors.red, '❌', message));
}

export function success(message) {
  console.log(format('SUCCESS', colors.green, '✅', message));
}

export function stage(message) {
  console.log(`\n${colors.cyan}=== ${message} ===${colors.reset}`);
}

export const log = {
  info,
  warn,
  error,
  success,
  stage
};
