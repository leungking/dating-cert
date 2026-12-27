/**
 * Node regression for js/admin.js (no jsdom needed: mithril and the
 * core admin modules are stubbed, the page content is inspected as
 * a vnode tree).
 * Run: node tests/admin.test.js
 */
const fs = require('fs');
const code = fs.readFileSync(__dirname + '/../js/admin.js', 'utf8');

let failures = 0;
function check(name, cond) { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) failures++; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

const data = {
  certified_users: [{
    user_id: 2, display_name: '张三', joined_at: '2026-12-28 01:00:00',
    status: 'approved', reviewed_at: '2026-12-28 00:59:00', reviewer_name: '管理员甲'
  }],
  records: [
    {
      id: 3, cert_id: 1, user_id: 3, display_name: '李四', action: 'apply',
      status: 'pending', reviewer_name: null, review_note: null,
      material_status: 'uploaded', material_original_name: 'proof.png',
      material_size: 2048, created_at: '2026-12-28 02:00:00'
    },
    {
      id: 2, cert_id: 1, user_id: 2, display_name: '张三', action: 'approved',
      status: 'approved', reviewer_name: '管理员甲', review_note: null,
      material_status: 'deleted', material_original_name: 'proof.png',
      material_size: 2048, created_at: '2026-12-28 00:59:00'
    },
    {
      id: 4, cert_id: 1, user_id: 5, display_name: '赵六', action: 'partnered',
      status: 'partnered', apply_type: 'partnered', reviewer_name: '管理员甲', review_note: null,
      material_status: 'none', material_original_name: null,
      material_size: null, created_at: '2026-12-28 03:00:00'
    },
    {
      id: 1, cert_id: 1, user_id: 4, display_name: '王五', action: 'rejected',
      status: 'rejected', reviewer_name: '管理员甲', review_note: '材料看不清',
      material_status: 'deleted', material_original_name: null,
      material_size: null, created_at: '2026-12-27 23:00:00'
    }
  ],
  counts: { all: 4, pending: 1, approved: 1, rejected: 1, revoked: 0, partnered: 1 },
  filter: 'all'
};

(async () => {
  const calls = [];
  const registryCalls = [];
  const chain = {
    registerSetting(s) { registryCalls.push(['setting', s.setting]); return chain; },
    registerPage(p) { registryCalls.push(['page', p]); return chain; }
  };
  class ExtensionPage {
    oninit() {}
    settingsForm() { return { tag: 'SETTINGS-FORM' }; }
  }
  const app = {
    initializers: { add: (n, fn) => { app._init = fn; } },
    registry: { for: () => chain },
    request: (opts) => { calls.push(opts.url); return Promise.resolve(data); }
  };
  global.flarum = {
    reg: {
      get: (ns, name) => name === 'admin/app' ? app : ExtensionPage
    }
  };
  global.m = (tag, attrs, children) => ({ tag, attrs, children });
  global.m.redraw = () => {};
  eval(code.replace('module.exports = {};', ''));
  app._init();

  check('settings still registered', registryCalls.filter(c => c[0] === 'setting').length === 7);
  const Page = (registryCalls.find(c => c[0] === 'page') || [])[1];
  check('custom admin page registered', !!Page);

  const page = new Page();
  page.oninit({});
  await sleep(20);
  check('records endpoint loaded', calls[0] === '/api/hooey/dating-cert/admin/records?status=all');

  let text = JSON.stringify(page.content());
  check('records tab is default', text.includes('申请审核记录'));
  check('filter buttons with counts', text.includes('全部（4）') && text.includes('待审核（1）') && text.includes('已撤销（0）') && text.includes('已脱单（1）'));
  check('pending record row', text.includes('李四') && text.includes('提交申请') && text.includes('待审核'));
  check('material uploaded + view link', text.includes('已上传，待审核') && text.includes('/api/hooey/dating-cert/admin/1/material'));
  check('approved record reviewer + material deleted', text.includes('审核通过') && text.includes('管理员甲') && text.includes('已删除'));
  check('rejected reason shown', text.includes('材料看不清'));
  check('partnered record shown', text.includes('赵六') && text.includes('确认脱单') && text.includes('申请类型'));

  page.setFilter('rejected');
  await sleep(20);
  check('status filter reloads', calls[calls.length - 1].endsWith('status=rejected'));

  page.tab = 'users';
  text = JSON.stringify(page.content());
  check('certified users pane', text.includes('单身认证用户（1）') && text.includes('张三') && text.includes('2026-12-28 00:59'));

  page.tab = 'settings';
  text = JSON.stringify(page.content());
  check('settings tab renders settings form', text.includes('SETTINGS-FORM'));

  console.log(failures ? failures + ' FAILURES' : 'all ok');
  process.exit(failures ? 1 : 0);
})();
