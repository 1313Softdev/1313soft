const { randomBytes, scryptSync } = require('node:crypto');
let password = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { password += chunk; });
process.stdin.on('end', () => {
  password = password.replace(/\r?\n$/, '');
  if (password.length < 12 || password.length > 1024 || password !== password.trim()) {
    process.exitCode = 1;
    return console.error('Use 12–1024 characters without leading or trailing spaces.');
  }
  const salt = randomBytes(16).toString('hex');
  console.log(salt + ':' + scryptSync(password, salt, 64).toString('hex'));
});
