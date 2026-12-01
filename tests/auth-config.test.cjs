const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const test = require('node:test');
const ts = require('typescript');

process.env.AUTH_ADMIN_GROUP_ID = 'admin-group';
process.env.AUTH_EMPLOYEE_GROUP_ID = 'employee-group';

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'next-auth/providers/microsoft-entra-id') {
    return { __esModule: true, default: () => ({}) };
  }
  return originalLoad.call(this, request, parent, isMain);
};
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const result = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  module._compile(result.outputText, filename);
};

const { authConfig } = require('../src/auth.config.ts');

test('JWT and session retain producer scope and assigned roles', async () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    for (const [profile, expectedRole, expectedClient] of [
      [{ email: '100@example.invalid' }, 'Producer', '100'],
      [{ email: 'person@example.invalid', roles: ['admin-group'] }, 'Admin', null],
      [{ email: 'person@example.invalid', roles: [null, 'admin-group'] }, 'Admin', null],
      [{ preferred_username: 'employee@example.invalid', roles: ['employee-group'] }, 'Employee', null],
      [{ email: 'person@example.invalid' }, null, null],
    ]) {
      const token = await authConfig.callbacks.jwt({ token: {}, account: {}, profile });
      const session = await authConfig.callbacks.session({ session: { user: {} }, token });
      assert.equal(session.user.userType, expectedRole);
      assert.equal(session.user.clientNumber, expectedClient);
    }
  } finally {
    console.error = originalError;
  }
});
