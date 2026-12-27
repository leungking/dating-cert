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
  tag_slug: 'dating', application: null,
};

(async () => {
  // Notification component: API field is content(), not data().
  let s = await scenario(baseMe, []);
  const Notif = s.app.notificationComponents.datingCert;
  check('datingCert notification component registered', !!Notif);
  for (const [status, text] of [['pending', '待审核'], ['approved', '已通过'], ['rejected', '被驳回'], ['revoked', '被撤销'], ['partnered', '已脱单'], ['partnered_rejected', '已脱单申请被驳回']]) {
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
  check('status select below material, single default', html.indexOf('dc-material') < html.indexOf('dc-apply-type')
    && html.includes('当前状态') && /value="single" selected/.test(html) && html.includes('已脱单'));
  check('partnered option disabled before approval', /value="partnered" disabled/.test(html));
  // Submit without file: blocked client-side, no apply call.
  s.w.document.getElementById('dc-apply').click();
  await sleep(30);
  check('no-file submit blocked with message', s.w.document.getElementById('dc-msg').textContent.includes('请上传婚姻证明材料')
    && !s.calls.some(c => c.path.includes('/apply')));

  // No privacy card / contact setting anywhere on the page.
  check('no privacy card', !s.html().includes('隐私设置') && !s.html().includes('显示联系方式'));

  // Template bar: new-topic composer with dating tag selected.
  const composer = s.w.document.createElement('div');
  composer.className = 'Composer';
  composer.innerHTML = '<div class="Composer-title"><input placeholder="标题"></div>'
    + '<span class="TagLabel">单身姻缘</span><textarea></textarea>';
  s.w.document.body.appendChild(composer);
  await sleep(50);
  const tplBtn = composer.querySelector('.hooey-dating-template-btn');
  check('template bar shown for dating new topic', !!tplBtn && tplBtn.textContent === '插入模板');
  if (tplBtn) {
    tplBtn.click();
    const ta = composer.querySelector('textarea');
    check('template inserted', ta.value.includes('【当前情况】') && ta.value.includes('年龄：')
      && ta.value.includes('【更多介绍】') && ta.value.includes('希望对方：') && ta.value.includes('联系方式：'));
    tplBtn.click();
    check('template not duplicated', ta.value.split('【当前情况】').length === 2);
    // Mandatory fields: submit blocked while unfilled.
    const submit = s.w.document.createElement('button');
    submit.className = 'Composer-submit'; submit.textContent = '发布';
    let submitted = 0;
    submit.addEventListener('click', () => submitted++);
    composer.appendChild(submit);
    submit.click();
    check('submit blocked when required fields empty', submitted === 0
      && composer.textContent.includes('请填完自身情况'));
    ta.value = '【当前情况】\n年龄：30\n身高：170\n工作：工程师\n住房：自有\n婚姻状况：未婚\n\n【更多介绍】\n性格与爱好：\n希望对方：\n联系方式：\n';
    submit.click();
    check('submit allowed when required filled, optional empty', submitted === 1);
  }
  // Other board: bar removed.
  composer.querySelector('.TagLabel').textContent = '邻里茶话';
  composer.appendChild(s.w.document.createElement('span'));
  await sleep(50);
  check('template bar removed on other board', !composer.querySelector('.hooey-dating-template'));

  // Approved member: partnered option enabled; choosing it makes
  // material optional and shows the consequence hint.
  const approvedMe = Object.assign({}, baseMe, {
    is_single_certified: true,
    application: { status: 'approved', apply_type: 'single', material_deleted_at: '2026-12-28' },
  });
  s = await scenario(approvedMe, []);
  check('approved shows board entry + form', s.html().includes('已通过') && !!s.w.document.getElementById('dc-apply-type'));
  const sel = s.w.document.getElementById('dc-apply-type');
  check('partnered option enabled when approved', !sel.querySelector('option[value="partnered"]').disabled);
  sel.value = 'partnered';
  sel.dispatchEvent(new s.w.Event('change'));
  check('partnered makes material optional + hint', !s.w.document.getElementById('dc-material').required
    && s.w.document.getElementById('dc-material-note').textContent.includes('选填')
    && s.w.document.getElementById('dc-type-hint').style.display !== 'none');
  // Submit partnered without file: allowed, apply_type sent.
  s.w.document.getElementById('dc-apply').click();
  await sleep(30);
  const applyCall = s.calls.find(c => c.path.includes('/apply'));
  check('partnered submit without file sends apply_type', !!applyCall
    && applyCall.body.get('apply_type') === 'partnered' && !applyCall.body.get('material'));

  // Partnered member: own-posts notice + re-apply as single.
  const partneredMe = Object.assign({}, baseMe, {
    is_partnered: true,
    application: { status: 'partnered', apply_type: 'partnered' },
  });
  s = await scenario(partneredMe, []);
  check('partnered notice + reapply single', s.html().includes('已脱单')
    && s.html().includes('仍可查看自己的帖子') && s.html().includes('重新申请单身认证')
    && !s.html().includes('隐私设置'));

  console.log(failures ? `\n${failures} FAILURES` : '\nALL OK');
  process.exit(failures ? 1 : 0);
})();
