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
    + '.dc-privacy-row{border:1px solid var(--control-bg,#e3e8ea);border-radius:8px;padding:12px;margin:0 0 10px}'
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
      if (d.privacy_enabled) {
        // Hidden until loadPrivacy finds at least one of my posts.
        html += '<div class="dc-card" id="dc-privacy-card" style="display:none"><h3>我的单身姻缘帖隐私设置</h3>'
          + '<div id="dc-privacy-list"></div></div>';
      }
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

      if (d.privacy_enabled) loadPrivacy(root, d.tag_slug || 'dating');
      if (d.is_admin) loadAdmin(root);
    });
  }

  function loadPrivacy(root, tagSlug) {
    var box = root.querySelector('#dc-privacy-list');
    var card = root.querySelector('#dc-privacy-card');
    if (!box || !card) return;
    api('GET', '/api/hooey/dating-privacy/mine').then(function (res) {
      if (!res.ok) return;
      var items = (res.j.data && res.j.data.items) || [];
      if (!items.length) return; // no posts: whole card stays hidden
      card.style.display = '';
      box.innerHTML = items.map(function (it) {
        return '<div class="dc-privacy-row" data-id="' + it.discussion_id + '">'
          + '<a href="/d/' + it.discussion_id + (it.slug ? '-' + esc(it.slug) : '') + '">' + esc(it.title) + '</a>'
          + '<div class="dc-flex">'
          + '<label>可见范围 <select class="dc-input dc-p-vis">'
          + '<option value="certified"' + (it.visibility !== 'public' ? ' selected' : '') + '>仅认证住户</option>'
          + '<option value="public"' + (it.visibility === 'public' ? ' selected' : '') + '>公开</option></select></label>'
          + '<label><input type="checkbox" class="dc-p-show"' + (it.show_contact ? ' checked' : '') + '> 显示联系方式</label>'
          + '<input class="dc-input dc-p-contact" maxlength="200" placeholder="联系方式" style="flex:1;min-width:160px" value="' + esc(it.contact || '') + '">'
          + '<button class="dc-btn dc-p-save" type="button">保存隐私</button>'
          + '<span class="dc-note dc-p-msg"></span>'
          + '</div></div>';
      }).join('');
      box.querySelectorAll('.dc-privacy-row').forEach(function (rowEl) {
        var btn = rowEl.querySelector('.dc-p-save');
        btn.onclick = function () {
          btn.disabled = true;
          api('POST', '/api/hooey/dating-privacy/' + rowEl.getAttribute('data-id'), {
            visibility: rowEl.querySelector('.dc-p-vis').value,
            show_contact: rowEl.querySelector('.dc-p-show').checked,
            contact: rowEl.querySelector('.dc-p-contact').value.trim(),
          }).then(function (r) {
            btn.disabled = false;
            rowEl.querySelector('.dc-p-msg').textContent = r.ok ? '已保存'
              : ((r.j.errors && r.j.errors[0] && r.j.errors[0].detail) || '保存失败。');
          });
        };
      });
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

  // Dating-board privacy card + posting hint (unified here in
  // 1.0.7; previously in residences). Server-side visibility
  // scoping is the enforcement; this only shows state/controls to
  // viewers who may already see the discussion.
  function initDatingPrivacy() {
    var currentId = null;
    var data = null;
    var status = null;
    function discussionId() {
      var mm = window.location.pathname.match(/^\/d\/(\d+)(?:[-/]|$)/);
      return mm ? parseInt(mm[1], 10) : null;
    }
    function render() {
      document.querySelectorAll('.Composer').forEach(function (box) {
        if (box.querySelector('.hooey-dating-hint')) return;
        if ((box.textContent || '').indexOf('单身姻缘') !== -1) {
          var hint = document.createElement('div');
          hint.className = 'hooey-dating-hint';
          hint.style.cssText = 'padding:8px 12px;font-size:13px;color:var(--muted-color)';
          hint.textContent = '单身姻缘帖默认仅认证住户可见，联系方式默认隐藏；发帖后可在帖内改可见范围并开启联系方式。';
          box.appendChild(hint);
        }
      });
      var id = discussionId();
      var old = document.getElementById('hooey-dating-card');
      if (!id || !data || data.discussion_id !== id || !data.is_dating || data.enabled === false) {
        if (old) old.remove();
        if (status && status.enabled &&
            window.location.pathname === '/t/' + (status.tag_slug || 'dating')) {
          var host = document.querySelector('.IndexPage-toolbar, .DiscussionList');
          if (host && !document.getElementById('hooey-dating-tag-hint')) {
            var hint2 = document.createElement('div');
            hint2.id = 'hooey-dating-tag-hint';
            hint2.style.cssText = 'padding:12px;font-size:14px;border:1px solid var(--control-bg,#e3e8ea);border-left:4px solid #c2417a;border-radius:8px;margin:0 0 14px';
            var note = status.is_certified
              ? '单身姻缘隐私：默认仅认证住户可见，联系方式默认隐藏。'
              : (status.logged_in ? '单身姻缘仅认证住户可见，请先完成房屋认证。' : '单身姻缘仅认证住户可见，请先登录并完成房屋认证。');
            hint2.innerHTML = esc(note) + ' <a href="/dating-cert">我的单身姻缘帖隐私设置 →</a>';
            host.parentNode.insertBefore(hint2, host);
          }
        }
        return;
      }
      var host2 = document.querySelector('.DiscussionPage-stream .PostStream') || document.querySelector('.PostStream');
      if (!host2 || !host2.parentNode) return;
      var label = data.visibility === 'public' ? '公开' : '仅认证住户可见';
      var html = '<div style="border:1px solid var(--control-bg,#e3e8ea);border-left:4px solid #c2417a;border-radius:8px;padding:10px 14px;margin:0 0 14px">'
        + '<strong>单身姻缘</strong> <span>' + label + '</span>'
        + (data.contact ? ' <span>联系方式：' + esc(data.contact) + '</span>' : ' <span>联系方式未公开</span>');
      if (data.can_edit) {
        html += '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px">'
          + '<label>可见范围 <select id="hooey-dating-visibility">'
          + '<option value="certified"' + (data.visibility !== 'public' ? ' selected' : '') + '>仅认证住户</option>'
          + '<option value="public"' + (data.visibility === 'public' ? ' selected' : '') + '>公开</option></select></label>'
          + '<label><input type="checkbox" id="hooey-dating-show"' + (data.show_contact ? ' checked' : '') + '> 显示联系方式</label>'
          + '<input id="hooey-dating-contact" maxlength="200" placeholder="联系方式" value="' + esc(data.contact || '') + '">'
          + '<button type="button" class="Button" id="hooey-dating-save">保存隐私</button></div>';
      }
      html += '</div>';
      var root = document.getElementById('hooey-dating-card');
      if (!root) {
        root = document.createElement('div');
        root.id = 'hooey-dating-card';
        host2.parentNode.insertBefore(root, host2);
      }
      if (root.dataset.html !== html) {
        root.innerHTML = html;
        root.dataset.html = html;
        var save = document.getElementById('hooey-dating-save');
        if (save) save.addEventListener('click', function () {
          api('POST', '/api/hooey/dating-privacy/' + id, {
            visibility: document.getElementById('hooey-dating-visibility').value || 'certified',
            show_contact: !!document.getElementById('hooey-dating-show').checked,
            contact: (document.getElementById('hooey-dating-contact').value || '').trim(),
          }).then(function (r) {
            if (r.ok) { data = r.j.data; render(); }
            else window.alert((r.j.errors && r.j.errors[0] && r.j.errors[0].detail) || '保存失败。');
          });
        });
      }
    }
    function tick() {
      var id = discussionId();
      if (id !== currentId) {
        currentId = id;
        data = null;
        if (id) api('GET', '/api/hooey/dating-privacy/' + id).then(function (r) {
          data = r.ok ? r.j.data : null; render();
        });
      }
      render();
    }
    api('GET', '/api/hooey/dating-privacy/status').then(function (r) {
      status = r.ok ? r.j.data : null; render();
    });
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
        try { initDatingPrivacy(); } catch (e) { /* never break boot */ }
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
