// 老师讲过的历史案例。只读，用来对照规则，不写进 data/records.json。
// 第 15 例（剥卦）老师说不取时间，直接给卦，没有动爻。
// 年龄只在原话有明确数字或“小”“老”时才记年龄段，“中年”“年轻”这类不记。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XianTianHistory = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  return [
    {
      no: 1, mode: 'number', raw: '973', ask: 'nth', reported: '上艮下乾',
      said: '第 3 个过来的人，60 多岁男性，手里拿着重物',
      fact: '60 多岁男性，秃顶，手里拿着袋子，红色衣服',
      observed: { sex: '男', band: 60, colors: ['red'], tags: ['carry', 'bald'] },
    },
    {
      no: 2, mode: 'time', raw: '5:28', ask: 'next', reported: '上坤下兑',
      said: '下一个下车的，60 多岁女性，拿着手机或者身着白色',
      fact: '年长女性，黑白相间，手里拿着手机',
      observed: { sex: '女', colors: ['black', 'white'], tags: ['phone'] },
    },
    {
      no: 3, mode: 'number', raw: '2', ask: 'next', reported: '上兑下兑',
      said: '一会去的店里有两个人',
      fact: '两个女人',
      observed: { sex: '女' },
    },
    {
      no: 4, mode: 'time', raw: '4:04', ask: 'nth', reported: '上震下震',
      said: '第 2 个人，40 多岁男性，身下有车或者在奔跑',
      fact: '中年男子骑着电动车',
      observed: { sex: '男', tags: ['vehicle'] },
    },
    {
      no: 5, mode: 'time', raw: '4:47', ask: 'next', reported: '上艮下震',
      said: '下车的第一个人，50 岁左右男性，手上提着重物',
      fact: '中年男性，背着书包，灰色上衣，黑色裤子',
      observed: { sex: '男', colors: ['gray', 'black'], tags: ['carry'] },
    },
    {
      no: 6, mode: 'time', raw: '4:31', ask: 'next', reported: '上乾下离',
      said: '下一个从小区出来的人，30 多岁女人，拿着电子产品或者贵重之物',
      fact: '30 多岁女性，白色衣服，牛仔裤，长头发，拿着手机',
      observed: { sex: '女', band: 20, colors: ['white'], tags: ['phone'] },
    },
    {
      no: 7, mode: 'time', raw: '3:29', ask: 'next', reported: '上乾下兑',
      said: '60 岁以上男性，手上拿着电子产品',
      fact: '60 多岁男性，背着双手，灰黑白相间的衣服',
      observed: { sex: '男', band: 60, colors: ['gray', 'black', 'white'] },
    },
    {
      no: 8, mode: 'time', raw: '7:51', ask: 'nth', reported: '上乾下巽',
      said: '第 6 个人，60 多岁男性',
      fact: '60 多岁秃顶男性，白衣服，黑短裤',
      observed: { sex: '男', band: 60, colors: ['white', 'black'], tags: ['bald'] },
    },
    {
      no: 9, mode: 'time', raw: '4:16', ask: 'next', reported: '上坎下乾',
      said: '下一个从小区门里出来的人，30 多岁男性',
      fact: '青年男子，黑灰相间短袖，黑色短裤，拿着手机',
      observed: { sex: '男', colors: ['black', 'gray'], tags: ['phone'] },
    },
    {
      no: 10, mode: 'number', raw: '723', ask: 'next', reported: '上艮下兑',
      said: '下一个门里出来的人是个小女孩',
      fact: '小女孩，长头发，黑白相间衣服',
      observed: { sex: '女', band: 0, colors: ['black', 'white'] },
    },
    {
      no: 11, mode: 'number', raw: '395', ask: 'next', reported: '上乾下离',
      said: '下一个出现的是 30 多岁女性',
      fact: '两个方向各来一位年轻女性：一位黑帽、白衣、黑裙、拿手机、浅色包；一位黑短袖、黑裙、黑帽、红包',
      observed: { sex: '女', colors: ['black', 'white', 'red'], tags: ['phone', 'carry'] },
    },
    {
      no: 12, mode: 'time', raw: '11:28', ask: 'next', reported: '上坤下兑',
      said: '第一个下车的，60 岁以上女性',
      fact: '60 多岁女性，黄色上衣，黑白格子裤，拿着袋子，背着黑包，白头发',
      observed: { sex: '女', band: 60, colors: ['yellow', 'black', 'white'], tags: ['carry'] },
    },
    {
      no: 13, mode: 'time', raw: '12:38', ask: 'nth', reported: '上坤下离',
      said: '第 5 位遇到的人，30 多岁女性',
      fact: '中年女性',
      observed: { sex: '女' },
    },
    {
      no: 14, mode: 'time', raw: '7:28', ask: 'next', reported: '上坤下兑',
      said: '下一个从商场出来的人，60 岁以上女性',
      fact: '老年女性，土黄色衣服',
      observed: { sex: '女', band: 60, colors: ['yellow'] },
    },
    {
      no: 15, mode: 'gua', raw: { upper: 7, lower: 8, moving: null }, ask: 'next', reported: '上艮下坤',
      said: '会遇到一位 60 岁以上的女性',
      fact: '老年女性，拿着重物白色箱子，红色衣服，白色裤子',
      observed: { sex: '女', band: 60, colors: ['red', 'white'], tags: ['carry'] },
    },
    {
      no: 16, mode: 'time', raw: '5:01', ask: 'next', reported: '上乾下巽',
      said: '下一个从公交车下来的人，60 岁以上男性',
      fact: '60 岁以上男性，黑色衣服，手里拿着红色袋子',
      observed: { sex: '男', band: 60, colors: ['black', 'red'], tags: ['carry'] },
    },
    {
      no: 17, mode: 'time', raw: '2:34', ask: 'next', reported: '上震下离',
      said: '下一个车上下来的人，20 多岁女性',
      fact: '20 多岁女性，黑色衣服',
      observed: { sex: '女', band: 20, colors: ['black'] },
    },
  ];
});
