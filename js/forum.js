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
  function apiForm(path, formData) {
    return fetch(path, { method: 'POST', headers: { 'X-CSRF-Token': csrf() }, body: formData })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; });
      });
  }
  var STATUS = { pending: '待审核', approved: '已通过', rejected: '已驳回', revoked: '已撤销', partnered: '已脱单' };
  var APPLY_TYPE = { single: '单身', partnered: '已脱单' };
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
    + '.dc-msg{margin-top:8px;font-size:14px}'
    + '.dc-input{border:1px solid var(--control-bg,#d8dee2);border-radius:6px;padding:5px 8px;background:var(--body-bg,#fff);color:var(--text-color,#222);font-size:14px}'
    + '.dc-flex{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px}';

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
      var applyForm = function (buttonText, partneredEnabled) {
        return '<p class="dc-note" id="dc-material-note">婚姻证明材料（必填）：遮住身份证号、结婚证号，只留姓名、婚姻状态、日期。</p>'
          + '<p><input type="file" id="dc-material" accept="image/jpeg,image/png,image/webp" required></p>'
          + '<p><label>当前状态 <select class="dc-input" id="dc-apply-type">'
          + '<option value="single" selected>单身</option>'
          + '<option value="partnered"' + (partneredEnabled ? '' : ' disabled') + '>已脱单</option>'
          + '</select></label></p>'
          + '<p class="dc-note" id="dc-type-hint" style="display:none">已脱单可不传材料。审核通过后，你的单身姻缘帖对他人隐藏，你仍可看自己的帖子，不能看他人帖子、发帖或回复。</p>'
          + '<p><button class="dc-btn dc-btn-primary" id="dc-apply">' + buttonText + '</button></p>'
          + '<div class="dc-msg" id="dc-msg"></div>';
      };
      if (appRow && appRow.status === 'pending') {
        var pendingPartnered = appRow.apply_type === 'partnered';
        html += '<p><span class="dc-badge">待审核</span> '
          + (pendingPartnered ? '已脱单申请已提交，等待管理员审核，结果会站内通知你。审核通过前仍可正常使用单身姻缘板块。'
            : '申请已提交，等待管理员审核，结果会站内通知你。') + '</p>';
        if (appRow.has_material) html += '<p class="dc-note">已上传婚姻证明材料，审核后自动删除。</p>';
      } else if (d.is_single_certified && appRow && appRow.status === 'approved') {
        html += '<p><span class="dc-badge">已通过</span> 你可以进入 <a href="/t/' + esc(d.tag_slug || 'dating') + '">单身姻缘</a> 板块。</p>';
        if (appRow.material_deleted_at) html += '<p class="dc-note">审核材料已删除。</p>';
        if (appRow.review_note) html += '<p class="dc-note">审核备注：' + esc(appRow.review_note) + '</p>';
        html += applyForm('提交申请', true);
      } else if (appRow && appRow.status === 'partnered') {
        html += '<p><span class="dc-badge">已脱单</span> 你的单身姻缘帖已对他人隐藏，你仍可查看自己的帖子；不能看他人帖子、发帖或回复。</p>';
        html += applyForm('重新申请单身认证', false);
      } else {
        if (appRow && (appRow.status === 'rejected' || appRow.status === 'revoked')) {
          html += '<p><span class="dc-badge">' + STATUS[appRow.status] + '</span>'
            + (appRow.review_note ? ' 理由：' + esc(appRow.review_note) : '') + '</p>';
        }
        if (d.require_resident && !d.is_certified_resident) {
          html += '<p>需先完成房屋认证（认证住户）后才能申请。去 <a href="/my-houses">我的房屋</a> 查看认证状态。</p>';
        } else {
          html += applyForm(appRow ? '重新申请' : '提交申请', false);
        }
      }
      html += '</div>';
      if (d.is_admin) {
        html += '<div class="dc-card"><h3>单身认证审核</h3><div id="dc-admin-list">加载中…</div></div>';
      }
      wrap.innerHTML = html;

      var typeSelect = root.querySelector('#dc-apply-type');
      if (typeSelect) {
        typeSelect.onchange = function () {
          var partnered = typeSelect.value === 'partnered';
          var fileInput = root.querySelector('#dc-material');
          if (fileInput) fileInput.required = !partnered;
          var note = root.querySelector('#dc-material-note');
          if (note) note.textContent = partnered
            ? '婚姻证明材料（选填）：遮住身份证号、结婚证号，只留姓名、婚姻状态、日期。'
            : '婚姻证明材料（必填）：遮住身份证号、结婚证号，只留姓名、婚姻状态、日期。';
          var hint = root.querySelector('#dc-type-hint');
          if (hint) hint.style.display = partnered ? '' : 'none';
        };
      }
      var applyBtn = root.querySelector('#dc-apply');
      if (applyBtn) {
        applyBtn.onclick = function () {
          var applyType = typeSelect ? typeSelect.value : 'single';
          var fileInput = root.querySelector('#dc-material');
          var file = fileInput && fileInput.files && fileInput.files[0];
          if (!file && applyType === 'single') {
            root.querySelector('#dc-msg').textContent = '请上传婚姻证明材料。';
            return;
          }
          applyBtn.disabled = true;
          var fd = new FormData();
          fd.append('apply_type', applyType);
          if (file) fd.append('material', file);
          var send = apiForm('/api/hooey/dating-cert/apply', fd);
          send.then(function (r) {
            if (r.ok) { renderPage(root); return; }
            applyBtn.disabled = false;
            var detail = r.j && r.j.errors && r.j.errors[0] && r.j.errors[0].detail;
            root.querySelector('#dc-msg').textContent =
              detail === 'resident_required' ? '需先完成房屋认证。'
              : detail === 'already_pending' ? '申请已在审核中。'
              : detail === 'already_approved' ? '你已通过单身认证。'
              : detail === 'material_too_large' ? '材料图片太大了，请压缩后重试。'
              : detail === 'material_type_invalid' ? '材料只支持 JPG/PNG/WebP 图片。'
              : detail === 'material_required' ? '请上传婚姻证明材料。'
              : detail === 'material_upload_failed' ? '材料上传失败，请重试。'
              : detail === 'partnered_requires_single' ? '已脱单仅限已通过单身认证的邻居申请。'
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
          actions = '<button class="dc-btn dc-btn-primary" data-act="approve" data-id="' + a.id + '">' + (a.apply_type === 'partnered' ? '确认脱单' : '通过') + '</button>'
            + '<button class="dc-btn" data-act="reject" data-id="' + a.id + '">驳回</button>';
        } else if (a.status === 'approved') {
          actions = '<button class="dc-btn" data-act="revoke" data-id="' + a.id + '">撤销</button>';
        }
        return '<div class="dc-row"><strong>' + esc(a.display_name) + '</strong>'
          + '<span class="dc-badge">' + (STATUS[a.status] || a.status) + '</span>'
          + '<span class="dc-note">' + (APPLY_TYPE[a.apply_type] || '单身') + '</span>'
          + (a.is_certified_resident ? '<span class="dc-note">认证住户</span>' : '<span class="dc-note">未认证住户</span>')
          + '<span class="dc-spacer"></span>' + actions
          + (a.has_material
            ? '<div style="flex-basis:100%" class="dc-note">审核材料：<a href="/api/hooey/dating-cert/admin/' + a.id + '/material" target="_blank" rel="noopener">查看材料</a>'
              + (a.material_original_name ? '（' + esc(a.material_original_name) + '）' : '')
              + '，审核后自动删除</div>'
            : (a.material_deleted_at
              ? '<div style="flex-basis:100%" class="dc-note">审核材料已删除'
                + (a.material_original_name ? '（' + esc(a.material_original_name) + '）' : '') + '</div>'
              : ''))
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

  // Dating-board post template: one-tap insert in the new-topic
  // composer when the dating board is selected (or composing from
  // the board page). No in-post privacy card and no separate
  // contact setting: posts are single-certified only, contact
  // details are just part of the template text the author writes.
  var DATING_TEMPLATE = '【当前情况】\n年龄：\n身高：\n工作：\n住房：\n婚姻状况：\n\n【更多介绍】\n性格与爱好：\n希望对方：\n联系方式：\n';
  function initDatingTemplate() {
    function tick() {
      document.querySelectorAll('.Composer').forEach(function (composer) {
        var existing = composer.querySelector('.hooey-dating-template');
        // New-topic composer only (has a title input); never replies.
        var isNewTopic = !!composer.querySelector('.Composer-title input, input[placeholder*="标题"]');
        var onTagPage = window.location.pathname === '/t/dating'
          || window.location.pathname.indexOf('/t/dating/') === 0;
        var tagSelected = false;
        var anyTagSelected = false;
        composer.querySelectorAll('.TagLabel').forEach(function (el) {
          anyTagSelected = true;
          if (el.textContent.trim() === '单身姻缘') tagSelected = true;
        });
        var show = isNewTopic && (tagSelected || (!anyTagSelected && onTagPage));
        if (!show) {
          if (existing) existing.remove();
          return;
        }
        if (existing) return;
        var bar = document.createElement('div');
        bar.className = 'hooey-dating-template';
        bar.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 12px;font-size:13px';
        bar.innerHTML = '<span>固定模板：自身情况必填，更多介绍可空</span>'
          + '<button type="button" class="Button Button--primary hooey-dating-template-btn">插入模板</button>';
        composer.insertBefore(bar, composer.firstChild);
        bar.querySelector('.hooey-dating-template-btn').addEventListener('click', function () {
          var textarea = composer.querySelector('textarea');
          if (!textarea) return;
          if (textarea.value.indexOf('【当前情况】') === -1) {
            textarea.value = DATING_TEMPLATE + textarea.value;
            textarea.dispatchEvent(new Event('input', { bubbles: true }));
          }
          textarea.focus();
        });
        if (!composer.dataset.dcTemplateGuard) {
          composer.dataset.dcTemplateGuard = '1';
          composer.addEventListener('click', function (ev) {
            var btn = ev.target.closest && ev.target.closest('.Composer-submit, button[type="submit"]');
            if (!btn || btn.classList.contains('hooey-dating-template-btn')) return;
            var barEl = composer.querySelector('.hooey-dating-template');
            if (!barEl) return; // not a dating new topic
            var textarea = composer.querySelector('textarea');
            var content = textarea ? textarea.value : '';
            var missing = [];
            ['年龄', '身高', '工作', '住房', '婚姻状况'].forEach(function (field) {
              var m = content.match(new RegExp('^' + field + '[：:]\\s*(.+)$', 'm'));
              if (content.indexOf('【当前情况】') === -1 || !m || !m[1].trim()
                  || ((field === '年龄' || field === '身高') && !/\d/.test(m[1]))) {
                missing.push(field);
              }
            });
            if (missing.length) {
              ev.preventDefault();
              ev.stopPropagation();
              var msg = barEl.querySelector('.hooey-dating-template-msg');
              if (!msg) {
                msg = document.createElement('span');
                msg.className = 'hooey-dating-template-msg';
                msg.style.cssText = 'color:#b0526b;font-weight:600';
                barEl.appendChild(msg);
              }
              msg.textContent = '请填完自身情况：' + missing.join('、');
              if (textarea) textarea.focus();
            }
          }, true);
        }
      });
    }
    tick();
    new MutationObserver(tick).observe(document.body, { childList: true, subtree: true });
  }

  try {
    var reg = window.flarum && window.flarum.reg;
    var appMod = reg && reg.get('core', 'forum/app');
    var compMod = reg && reg.get('core', 'common/Component');
    var flarumApp = appMod && (appMod.default || appMod);
    var BaseComponent = compMod && (compMod.default || compMod);
    if (flarumApp && flarumApp.initializers && BaseComponent) {
      flarumApp.initializers.add('leungking-dating-cert', function () {
        try { initDatingTemplate(); } catch (e) { /* never break boot */ }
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

        // In-site notification for applications and review decisions.
        // The API serializes the blueprint data as `content` (core
        // NotificationResource: contentType/content); the JS model
        // has content(), NOT data() — calling data() threw during
        // render and the dropdown silently dropped the item (1.0.7
        // bug: row in DB, unread, never shown).
        try {
          var notifMod = reg.get('core', 'forum/components/Notification');
          var Notification = notifMod && (notifMod.default || notifMod);
          if (Notification && flarumApp.notificationComponents) {
            class DatingCertNotification extends Notification {
              // System notification avatar: teal circle + white bell,
              // never the applicant/admin user avatar.
              view(vnode) {
                var v = Notification.prototype.view ? Notification.prototype.view.call(this, vnode) : null;
                if (v && v.attrs) {
                  v.attrs.avatar = window.m('span.Avatar.SystemNotificationAvatar', {
                    title: '系统通知', 'aria-label': '系统通知',
                    style: 'background:linear-gradient(135deg,#0e7c86,#0a5c66);color:#fff;',
                  }, window.m('i.fas.fa-bell', { 'aria-hidden': 'true' }));
                }
                return v;
              }
              icon() { return 'fas fa-heart'; }
              href() { return '/dating-cert'; }
              content() {
                var data = this.attrs.notification.content() || {};
                return data.status === 'pending' ? (data.apply_type === 'partnered' ? '已脱单申请待审核' : '单身认证申请待审核')
                  : data.status === 'approved' ? '单身认证已通过，可以进入单身姻缘板块了'
                  : data.status === 'partnered' ? '已脱单，单身姻缘帖已对他人隐藏'
                  : data.status === 'partnered_rejected' ? '已脱单申请被驳回，单身认证保留'
                  : data.status === 'rejected' ? '单身认证申请被驳回'
                  : data.status === 'revoked' ? '单身认证已被撤销'
                  : '单身认证状态更新';
              }
              excerpt() {
                var data = this.attrs.notification.content() || {};
                if (data.status === 'pending') {
                  return data.applicant_name ? '申请人：' + data.applicant_name : '';
                }
                return data.note || '';
              }
            }
            flarumApp.notificationComponents.datingCert = DatingCertNotification;
            var gridMod = reg.get('core', 'forum/components/NotificationGrid');
            var NotificationGrid = gridMod && (gridMod.default || gridMod);
            var extMod2 = reg.get('core', 'common/extend');
            var extend2 = extMod2 && extMod2.extend;
            if (NotificationGrid && extend2) {
              extend2(NotificationGrid.prototype, 'notificationTypes', function (items) {
                items.add('datingCert', {
                  name: 'datingCert',
                  icon: 'fas fa-heart',
                  label: flarumApp.translator.trans('leungking-dating-cert.forum.settings.notify_dating_cert_label'),
                });
              });
            }
          }
        } catch (e) { /* never break boot */ }
      });
    }
  } catch (e) { /* never break boot */ }
})();
module.exports = {};
