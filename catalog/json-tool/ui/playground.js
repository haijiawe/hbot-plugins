/* 仅由插件沙盒 origin 提供的外置脚本：通过 window.HBotPlugin 桥接调用当前插件工具。 */
(function () {
  'use strict';

  var statusEl = document.getElementById('status');
  var inputEl = document.getElementById('json-input');
  var runEl = document.getElementById('run');
  var outputEl = document.getElementById('output');
  var ready = false;

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }

  function run() {
    if (!window.HBotPlugin || !ready) {
      setStatus('宿主桥接尚未就绪。');
      return;
    }
    runEl.disabled = true;
    setStatus('正在调用 json.pretty…');
    window.HBotPlugin.callTool('json.pretty', { text: inputEl.value })
      .then(function (result) {
        setStatus('调用成功。');
        var text = result && typeof result.output === 'string' ? result.output : JSON.stringify(result, null, 2);
        outputEl.textContent = text;
      })
      .catch(function (error) {
        setStatus('调用失败。');
        outputEl.textContent = String(error && error.message ? error.message : error);
      })
      .then(function () {
        runEl.disabled = false;
      });
  }

  if (runEl) runEl.addEventListener('click', run);

  if (window.HBotPlugin) {
    window.HBotPlugin.onInit(function (info) {
      ready = true;
      var plugin = info.plugin || {};
      setStatus('已连接：' + (plugin.name || '插件') + ' v' + (plugin.version || '?'));
    });
  } else {
    setStatus('宿主桥接脚本未加载。');
  }
})();