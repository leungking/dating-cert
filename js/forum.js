(function () {
  function payload() {
    try { return JSON.parse(document.getElementById('flarum-json-payload').textContent) || {}; }
    catch (e) { return {}; }
  }
  function csrf() { return (payload().session || {}).csrfToken || ''; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function api(method, path, body) {
    var opts = { method: method, headers: { 'X-CSRF-Token': csrf(), 'Content-Type': 'application/json' } };
    if (body) opts.body = JSON.stringify(body);
    return fetch(path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; });
    });
  }
  var STATUS = { pending: '待审核', approved: '已通过', rejected: '已驳回', revoked: '已撤销' };
  var CSS = '.dc-wrap{max-width:760px;margin:0 auto;padding:16px}'
    + '.dc-card{border:1px solid var(--control-bg,#e3e8ea);border-radius:10px;padding:16px;margin:0 0 14px;background:var(--body-bg,#fff);color:var(--text-color,#222)}'
    + '.dc-card h2{margin:0 0 8px;font-size:20px}.dc-card h3{margin:0 0 8px}'
    + '.dc-note{color:var(--muted-color,#888);font-size:13px}'
    + '.dc-badge{display:inline-block;background:#b0526b;color:#fff;border-radius:4px;padding:1px 8px;font-size:13px;font-weight:600}'
    + '.dc-btn{border:1px solid var(--control-bg,#d8dee2);background:transparent;color:var(--text-color,#222);border-radius:6px;padding:5px 14px;font-size:14px;cursor:pointer;white-space:nowrap}'
    + '.dc-btn:hover{border-color:#b0526b;color:#b0526b}'
    + '.dc-btn-primary{background:#b0526b;border-color:#b0526b;color:#fff;font-weight:600}'
    + '.dc-btn-primary:hover{color:#fff;opacity:.9}'
    + '.dc-textarea{width:100%;box-sizing:border-box;border:1px solid var(--control-bg,#d8dee2);border-radius:6px;padding:8px;background:var(--body-bg,#fff);color:var(--text-color,#222);font-size:14px}'
    + '.dc-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 0;border-top:1px solid var(--control-bg,#eee)}'
    + '.dc-row:first-of-type{border-top:none}.dc-spacer{flex:1}'
    + '.dc-msg{margin-top:8px;font-size:14px}';

  function renderPage(root) {
    if (!document.getElementById('dc-style')) {
      var st = document.createElement('style');
      st.id = 'dc-style';
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    root.innerHTML = '<div class="dc-wrap"><div class="dc-card">加载中…</div></div>';
    api('GET', '/api/hooey/dating-cert/me').then(function (res) {
      var wrap = root.querySelector('.dc-wrap');
      if (!res.ok) {
        wrap.innerHTML = '<div class="dc-card"><h2>单身认证</h2><p>请先登录。</p></div>';
        return;
      }
      var d = res.j;
      var appRow = d.application;
      var html = '<div class="dc-card"><h2>单身认证</h2>'
        + '<p class="dc-note">单身姻缘板块仅认证住户并通过单身认证的邻居可见、可发帖。</p>';
      if (d.is_single_certified && appRow && appRow.status === 'approved') {
        html += '<p><span class="dc-badge">已通过</span> 你可以进入 <a href="/t/dating">单身姻缘</a> 板块。</p>';
      } else if (appRow && appRow.status === 'pending') {
        html += '<p><span class="dc-badge">待审核</span> 申请已提交，等待管理员审核，结果会站内通知你。</p>';
        if (appRow.statement) html += '<p class="dc-note">申请说明：' + esc(appRow.statement) + '</p>';
      } else {
        if (appRow && (appRow.status === 'rejected' || appRow.status === 'revoked')) {
          html += '<p><span class="dc-badge">' + STATUS[appRow.status] + '</span>'
            + (appRow.review_note ? ' 理由：' + esc(appRow.review_note) : '') + '</p>';
        }
        if (d.require_resident && !d.is_certified_resident) {
          html += '<p>需先完成房屋认证（认证住户）后才能申请。去 <a href="/my-houses">我的房屋</a> 查看认证状态。</p>';
        } else {
          html += '<p><textarea class="dc-textarea" id="dc-statement" rows="3" maxlength="1000" placeholder="申请说明（选填）：简单介绍一下自己"></textarea></p>'
            + '<p><button class="dc-btn dc-btn-primary" id="dc-apply">' + (appRow ? '重新申请' : '提交申请') + '</button></p>'
            + '<div class="dc-msg" id="dc-msg"></div>';
        }
      }
      html += '</div>';
      if (d.is_admin) {
        html += '<div class="dc-card"><h3>单身认证审核</h3><div id="dc-admin-list">加载中…</div></div>';
      }
      wrap.innerHTML = html;

      var applyBtn = root.querySelector('#dc-apply');
      if (applyBtn) {
        applyBtn.onclick = function () {
          applyBtn.disabled = true;
          var statement = root.querySelector('#dc-statement').value;
          api('POST', '/api/hooey/dating-cert/apply', { statement: statement }).then(function (r) {
            if (r.ok) { renderPage(root); return; }
            applyBtn.disabled = false;
            var detail = r.j && r.j.errors && r.j.errors[0] && r.j.errors[0].detail;
            root.querySelector('#dc-msg').textContent =
              detail === 'resident_required' ? '需先完成房屋认证。'
              : detail === 'already_pending' ? '申请已在审核中。'
              : detail === 'already_approved' ? '你已通过单身认证。'
              : '提交失败，请重试。';
          });
        };
      }

      if (d.is_admin) loadAdmin(root);
    });
  }

  function loadAdmin(root) {
    var box = root.querySelector('#dc-admin-list');
    if (!box) return;
    api('GET', '/api/hooey/dating-cert/admin/list').then(function (res) {
      if (!res.ok) { box.textContent = '加载失败。'; return; }
      var list = res.j.applications || [];
      if (!list.length) { box.innerHTML = '<p class="dc-note">暂无申请。</p>'; return; }
      box.innerHTML = list.map(function (a) {
        var actions = '';
        if (a.status === 'pending') {
          actions = '<button class="dc-btn dc-btn-primary" data-act="approve" data-id="' + a.id + '">通过</button>'
            + '<button class="dc-btn" data-act="reject" data-id="' + a.id + '">驳回</button>';
        } else if (a.status === 'approved') {
          actions = '<button class="dc-btn" data-act="revoke" data-id="' + a.id + '">撤销</button>';
        }
        return '<div class="dc-row"><strong>' + esc(a.display_name) + '</strong>'
          + '<span class="dc-badge">' + (STATUS[a.status] || a.status) + '</span>'
          + (a.is_certified_resident ? '<span class="dc-note">认证住户</span>' : '<span class="dc-note">未认证住户</span>')
          + '<span class="dc-spacer"></span>' + actions
          + (a.statement ? '<div style="flex-basis:100%" class="dc-note">说明：' + esc(a.statement) + '</div>' : '')
          + (a.review_note ? '<div style="flex-basis:100%" class="dc-note">审核备注：' + esc(a.review_note) + '</div>' : '')
          + '</div>';
      }).join('');
      box.querySelectorAll('button[data-act]').forEach(function (btn) {
        btn.onclick = function () {
          var act = btn.getAttribute('data-act');
          var id = btn.getAttribute('data-id');
          var note = '';
          if (act === 'reject') {
            note = window.prompt('驳回理由（必填，会通知申请人）', '') || '';
            if (!note.trim()) return;
          } else if (act === 'revoke') {
            note = window.prompt('撤销理由（选填，会通知对方）', '') || '';
          }
          btn.disabled = true;
          api('POST', '/api/hooey/dating-cert/admin/' + id + '/' + act, { note: note }).then(function (r) {
            if (r.ok) { renderPage(root); return; }
            btn.disabled = false;
            window.alert('操作失败，请重试。');
          });
        };
      });
    });
  }

  try {
    var reg = window.flarum && window.flarum.reg;
    var appMod = reg && reg.get('core', 'forum/app');
    var compMod = reg && reg.get('core', 'common/Component');
    var flarumApp = appMod && (appMod.default || appMod);
    var BaseComponent = compMod && (compMod.default || compMod);
    if (flarumApp && flarumApp.initializers && BaseComponent) {
      flarumApp.initializers.add('leungking-dating-cert', function () {
        class DatingCertPage extends BaseComponent {
          view() {
            return window.m('div', {
              oncreate: function (vnode) { renderPage(vnode.dom); },
            });
          }
        }
        flarumApp.routes['hooey.dating-cert'] = { path: '/dating-cert', component: DatingCertPage };

        // User menu: own-plugin entries share the 我的 prefix and sit
        // together (我的房屋 90 / 我的维修单 89 / 我的选举 88 / 我的单身认证 87),
        // above the system settings entry.
        try {
          var sdMod = reg.get('core', 'forum/components/SessionDropdown');
          var lbMod = reg.get('core', 'common/components/LinkButton');
          var extMod = reg.get('core', 'common/extend');
          var SessionDropdown = sdMod && (sdMod.default || sdMod);
          var LinkButton = lbMod && (lbMod.default || lbMod);
          var extend = extMod && extMod.extend;
          if (SessionDropdown && LinkButton && extend) {
            extend(SessionDropdown.prototype, 'items', function (items) {
              items.add(
                'my-dating-cert',
                window.m(LinkButton, { icon: 'fas fa-heart', href: '/dating-cert' }, '我的单身认证'),
                87
              );
            });
          }
        } catch (e) { /* never break boot */ }

        // In-site notification for review decisions.
        try {
          var notifMod = reg.get('core', 'forum/components/Notification');
          var Notification = notifMod && (notifMod.default || notifMod);
          if (Notification && flarumApp.notificationComponents) {
            class DatingCertNotification extends Notification {
              icon() { return 'fas fa-heart'; }
              href() { return '/dating-cert'; }
              content() {
                var data = this.attrs.notification.data() || {};
                var text = data.status === 'approved' ? '单身认证已通过，可以进入单身姻缘板块了'
                  : data.status === 'rejected' ? '单身认证申请被驳回'
                  : data.status === 'revoked' ? '单身认证已被撤销'
                  : '单身认证状态更新';
                return window.m('span', text);
              }
              excerpt() {
                var data = this.attrs.notification.data() || {};
                return data.note || null;
              }
            }
            flarumApp.notificationComponents.datingCert = DatingCertNotification;
          }
        } catch (e) { /* never break boot */ }
      });
    }
  } catch (e) { /* never break boot */ }
})();
module.exports = {};
