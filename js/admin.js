(function () {
  // Plain-JS admin page (no build step, same as js/forum.js): core
  // modules come from flarum.reg, mithril is the global `m`.
  // Tabs: certified users / application & review records / settings
  // (the registered settings form, rendered unchanged).
  var app = flarum.reg.get('core', 'admin/app');
  var ExtensionPage = flarum.reg.get('core', 'admin/components/ExtensionPage');

  var STATUS = {
    pending: '待审核',
    approved: '已通过',
    rejected: '已驳回',
    revoked: '已撤销',
    partnered: '已脱单'
  };
  var APPLY_TYPE = { single: '单身', partnered: '已脱单' };
  var ACTION = {
    apply: '提交申请',
    approved: '审核通过',
    rejected: '审核驳回',
    revoked: '撤销认证',
    partnered: '确认脱单'
  };
  var MATERIAL = {
    uploaded: '已上传，待审核',
    deleted: '已删除',
    none: '无'
  };
  var FILTERS = [
    ['all', '全部'],
    ['pending', '待审核'],
    ['approved', '已通过'],
    ['rejected', '已驳回'],
    ['revoked', '已撤销'],
    ['partnered', '已脱单']
  ];

  function fmtTime(v) {
    if (!v) return '—';
    return String(v).replace('T', ' ').slice(0, 16);
  }
  function fmtSize(v) {
    if (!v) return '';
    return v >= 1048576
      ? '（' + (v / 1048576).toFixed(1) + ' MB）'
      : '（' + Math.max(1, Math.round(v / 1024)) + ' KB）';
  }

  class DatingCertAdminPage extends ExtensionPage {
    constructor() {
      super();
      this.tab = 'records';
      this.filter = 'all';
      this.loaded = false;
      this.error = '';
      this.certified = [];
      this.records = [];
      this.counts = {};
    }

    oninit(vnode) {
      super.oninit(vnode);
      this.load();
    }

    load() {
      var self = this;
      app.request({
        method: 'GET',
        url: '/api/hooey/dating-cert/admin/records?status=' + encodeURIComponent(this.filter)
      }).then(
        function (res) {
          self.certified = (res && res.certified_users) || [];
          self.records = (res && res.records) || [];
          self.counts = (res && res.counts) || {};
          self.loaded = true;
          self.error = '';
          m.redraw();
        },
        function (e) {
          self.error = (e && e.response && e.response.errors && e.response.errors[0]
            && e.response.errors[0].detail) || '加载失败，请刷新重试。';
          self.loaded = true;
          m.redraw();
        }
      );
    }

    setFilter(f) {
      this.filter = f;
      this.load();
    }

    table(headers, rows, emptyText) {
      if (!rows.length) return m('p', emptyText);
      var cell = { padding: '6px 10px 6px 0', verticalAlign: 'top', whiteSpace: 'nowrap' };
      return m('div', { style: { overflowX: 'auto' } }, [
        m('table', { style: { borderCollapse: 'collapse', width: '100%' } }, [
          m('thead', m('tr', headers.map(function (h) {
            return m('th', { style: Object.assign({}, cell, { textAlign: 'left', borderBottom: '1px solid #ddd' }) }, h);
          }))),
          m('tbody', rows.map(function (row) {
            return m('tr', row.map(function (c) {
              return m('td', { style: Object.assign({}, cell, { borderBottom: '1px solid #eee' }) }, c);
            }));
          }))
        ])
      ]);
    }

    certifiedPane() {
      return m('div', [
        m('h3', '单身认证用户（' + this.certified.length + '）'),
        this.table(
          ['用户', '申请状态', '通过时间', '审核人', '加入认证组'],
          this.certified.map(function (u) {
            return [
              u.display_name,
              u.status ? (STATUS[u.status] || u.status) : '—',
              fmtTime(u.reviewed_at),
              u.reviewer_name || '—',
              fmtTime(u.joined_at)
            ];
          }),
          '暂无单身认证用户。'
        )
      ]);
    }

    recordsPane() {
      var self = this;
      return m('div', [
        m('h3', '申请审核记录'),
        m('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', margin: '10px 0' } },
          FILTERS.map(function (f) {
            var n = self.counts[f[0]];
            return m('button.Button' + (self.filter === f[0] ? '.Button--primary' : ''), {
              type: 'button',
              onclick: function () { self.setFilter(f[0]); }
            }, f[1] + (n == null ? '' : '（' + n + '）'));
          })),
        this.table(
          ['申请人', '申请类型', '记录', '状态', '时间', '审核人', '理由', '材料状态'],
          this.records.map(function (r) {
            var material = (MATERIAL[r.material_status] || r.material_status || '无')
              + (r.material_original_name ? '：' + r.material_original_name : '')
              + fmtSize(r.material_size);
            return [
              r.display_name,
              APPLY_TYPE[r.apply_type] || '单身',
              ACTION[r.action] || r.action,
              STATUS[r.status] || r.status,
              fmtTime(r.created_at),
              r.reviewer_name || '—',
              r.review_note || '—',
              r.material_status === 'uploaded' && r.cert_id
                ? [material + ' ', m('a', {
                    href: '/api/hooey/dating-cert/admin/' + r.cert_id + '/material',
                    target: '_blank', rel: 'noopener'
                  }, '查看材料')]
                : material
            ];
          }),
          '暂无记录。'
        ),
        m('p', { style: { marginTop: '12px' } }, [
          '审核操作在前台 ',
          m('a', { href: '/dating-cert', target: '_blank', rel: 'noopener' }, '单身认证页'),
          ' 进行。'
        ])
      ]);
    }

    content() {
      var self = this;
      var tabs = [
        ['users', '认证用户'],
        ['records', '申请审核记录'],
        ['settings', '设置']
      ];
      return m('div.container', [
        m('h2', 'lk 单身认证'),
        m('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', margin: '12px 0' } },
          tabs.map(function (t) {
            return m('button.Button' + (self.tab === t[0] ? '.Button--primary' : ''), {
              type: 'button',
              onclick: function () { self.tab = t[0]; }
            }, t[1]);
          })),
        this.error ? m('div.Alert.Alert--error', this.error) : null,
        !this.loaded && this.tab !== 'settings' ? m('p', '加载中…') : null,
        this.loaded && this.tab === 'users' ? this.certifiedPane() : null,
        this.loaded && this.tab === 'records' ? this.recordsPane() : null,
        this.tab === 'settings'
          ? m('div.ExtensionPage-settings', this.settingsForm(null))
          : null
      ]);
    }
  }

  app.initializers.add('leungking-dating-cert-admin', function () {
    var S = function (key, type, label, help) {
      return { setting: 'leungking-dating-cert.' + key, type: type, label: label, help: help };
    };
    app.registry.for('leungking-dating-cert')
      .registerSetting(S('enabled', 'bool', '开启单身认证', '关闭后申请与审核入口不再显示，记录保留。'))
      .registerSetting(S('tag_slug', 'text', '单身姻缘板块 slug', '默认 dating。板块权限：仅单身认证组可看可发，其余只见板块名与锁。'))
      .registerSetting(S('resident_group', 'text', '认证住户组名', '默认 认证住户。只有该组成员可申请。'))
      .registerSetting(S('single_group', 'text', '单身认证组名', '默认 单身认证。单身审核通过自动加入；已脱单确认、驳回或撤销自动移出，姻缘帖对他人隐藏。'))
      .registerSetting(S('require_resident', 'bool', '仅认证住户可申请', '关闭后普通会员也可申请，审核通过仍需管理员确认。'))
      .registerSetting(S('privacy_enabled', 'bool', '开启单身姻缘帖隐私', '帖子仅单身认证可见（无可见范围选择），联系方式默认隐藏；作者可在帖内和单身认证页逐帖设置联系方式。'))
      .registerSetting(S('material_max_mb', 'number', '材料图片大小上限（MB）', '单身申请婚姻证明材料必填，已脱单申请选填。默认 5，范围 1-20。仅 JPG/PNG/WebP，仅管理员可见，审核后自动删除文件。'))
      .registerPage(DatingCertAdminPage);
  });
})();
module.exports = {};
