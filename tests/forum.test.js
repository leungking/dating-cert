/**
 * jsdom regression for js/forum.js.
 * Run: npm i --no-save jsdom && node tests/forum.test.js
 * (jsdom resolved from ./node_modules, ../js/node_modules or $JSDOM_PATH)
 */
const fs = require('fs');
let JSDOM;
try { ({ JSDOM } = require('jsdom')); }
catch (e) { ({ JSDOM } = require(process.env.JSDOM_PATH || '../js/node_modules/jsdom')); }
const code = fs.readFileSync(__dirname + '/../js/forum.js', 'utf8');

let failures = 0;
function check(name, cond) { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) failures++; }
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function scenario(me, mineItems) {
  const calls = [];
  const dom = new JSDOM(`<!doctype html><html><head></head><body>
    <script id="flarum-json-payload" type="application/json">{"session":{"csrfToken":"tok"}}</script>
    <div id="root"></div></body></html>`,
    { url: 'https://example.test/dating-cert', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.fetch = (path, opts) => {
    calls.push({ path, method: (opts && opts.method) || 'GET', body: opts && opts.body });
    let j = {};
    if (path.includes('/dating-cert/me')) j = me;
    else if (path.includes('/dating-privacy/mine')) j = { data: { items: mineItems } };
    else if (path.includes('/dating-privacy/status')) j = { data: { enabled: true, tag_slug: 'dating' } };
    else if (path.includes('/admin/list')) j = { applications: [] };
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(j) });
  };
  w.m = (tag, attrs, children) => ({ tag, attrs, children });
  class Component { constructor() { this.attrs = {}; } }
  class Notification extends Component { view() { return { tag: 'x', attrs: { avatar: 'USER-AVATAR' } }; } }
  class NotificationGrid extends Component {}
  class SessionDropdown extends Component { items() {} }
  const gridFns = [];
  const app = {
    routes: {}, notificationComponents: {},
    initializers: { add: (n, fn) => { app._init = fn; } },
    translator: { trans: k => k },
  };
  const registry = {
    'forum/app': { default: app },
    'common/Component': { default: Component },
    'common/extend': { extend: (obj, method, fn) => { if (method === 'notificationTypes') gridFns.push(fn); } },
    'forum/components/Notification': { default: Notification },
    'forum/components/NotificationGrid': { default: NotificationGrid },
    'forum/components/SessionDropdown': { default: SessionDropdown },
    'common/components/LinkButton': { default: class {} },
  };
  w.flarum = { reg: { get: (ns, name) => registry[name] } };
  w.eval(code.replace('module.exports = {};', ''));
  app._init();
  const Page = app.routes['hooey.dating-cert'].component;
  const page = new Page();
  const vnode = page.view();
  vnode.attrs.oncreate({ dom: w.document.getElementById('root') });
  await sleep(80);
  return { dom, w, app, calls, gridFns, html: () => w.document.getElementById('root').innerHTML };
}

const baseMe = {
  is_admin: false, is_certified_resident: true, is_single_certified: false,
  require_resident: true, material_required: true, material_max_mb: 5,
  privacy_enabled: true, tag_slug: 'dating', application: null,
};

(async () => {
  // Notification component: API field is content(), not data().
  let s = await scenario(baseMe, []);
  const Notif = s.app.notificationComponents.datingCert;
  check('datingCert notification component registered', !!Notif);
  for (const [status, text] of [['pending', '待审核'], ['approved', '已通过'], ['rejected', '被驳回'], ['revoked', '被撤销']]) {
    const n = new Notif();
    n.attrs = { notification: { content: () => ({ status, note: '理由X', applicant_name: '张三' }) } };
    let out = '', ex = '', href = '';
    try { out = n.content(); ex = n.excerpt(); href = n.href(); } catch (e) { out = 'THREW ' + e.message; }
    check(`notification ${status} renders`, String(out).includes(text) && href === '/dating-cert');
    check(`notification ${status} excerpt`, status === 'pending' ? ex.includes('张三') : ex === '理由X');
  }
  const nv = new Notif(); nv.attrs = { notification: { content: () => ({ status: 'rejected' }) } };
  const nview = nv.view({});
  check('system avatar replaces user avatar', nview.attrs.avatar.tag.includes('SystemNotificationAvatar')
    && nview.attrs.avatar.attrs.style.includes('#0e7c86')
    && nview.attrs.avatar.children.tag.includes('fa-bell'));
  check('notification grid type registered', s.gridFns.length === 1);

  // Apply form: material first + required, exact one-line copy, no statement box.
  const html = s.html();
  check('material copy exact one line', html.includes('婚姻证明材料（必填）：遮住身份证号、结婚证号，只留姓名、婚姻状态、日期。'));
  check('no statement textarea', !html.includes('dc-statement') && !html.includes('申请说明'));
  check('file input required', /id="dc-material"[^>]*required/.test(html));
  check('material before submit button', html.indexOf('dc-material') < html.indexOf('dc-apply'));
  // Submit without file: blocked client-side, no apply call.
  s.w.document.getElementById('dc-apply').click();
  await sleep(30);
  check('no-file submit blocked with message', s.w.document.getElementById('dc-msg').textContent.includes('请上传婚姻证明材料')
    && !s.calls.some(c => c.path.includes('/apply')));

  // Privacy card: hidden with no posts.
  const card = s.w.document.getElementById('dc-privacy-card');
  check('privacy card hidden when no posts', !!card && card.style.display === 'none');

  // Privacy card: shown with a post.
  s = await scenario(baseMe, [{ discussion_id: 9, slug: 'x', title: '帖一', visibility: 'certified', show_contact: false, contact: '' }]);
  const card2 = s.w.document.getElementById('dc-privacy-card');
  check('privacy card shown with post', !!card2 && card2.style.display !== 'none' && s.html().includes('帖一'));

  console.log(failures ? `\n${failures} FAILURES` : '\nALL OK');
  process.exit(failures ? 1 : 0);
})();
