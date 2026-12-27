(function () {
  var app = flarum.reg.get('core', 'admin/app');
  app.initializers.add('leungking-dating-cert-admin', function () {
    var S = function (key, type, label, help) {
      return { setting: 'leungking-dating-cert.' + key, type: type, label: label, help: help };
    };
    app.registry.for('leungking-dating-cert')
      .registerSetting(S('enabled', 'bool', '开启单身认证', '关闭后申请与审核入口不再显示，记录保留。'))
      .registerSetting(S('tag_slug', 'text', '单身姻缘板块 slug', '默认 dating。板块权限：仅单身认证组可看可发，其余只见板块名与锁。'))
      .registerSetting(S('resident_group', 'text', '认证住户组名', '默认 认证住户。只有该组成员可申请。'))
      .registerSetting(S('single_group', 'text', '单身认证组名', '默认 单身认证。审核通过自动加入，驳回或撤销自动移出。'))
      .registerSetting(S('require_resident', 'bool', '仅认证住户可申请', '关闭后普通会员也可申请，审核通过仍需管理员确认。'))
      .registerSetting(S('privacy_enabled', 'bool', '开启单身姻缘帖隐私', '帖子默认仅认证住户可见，联系方式默认隐藏；作者可在帖内和单身认证页逐帖设置。'))
      .registerSetting(S('material_enabled', 'bool', '允许上传婚姻证明材料', '申请时可自愿上传图片材料，仅管理员可见，审核后自动删除文件。'))
      .registerSetting(S('material_max_mb', 'number', '材料图片大小上限（MB）', '默认 5，范围 1-20。仅 JPG/PNG/WebP。'));
  });
})();
module.exports = {};
