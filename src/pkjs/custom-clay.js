// Runs inside the Clay settings page, not in PebbleKit JS. Clay injects it
// with toString(), so it must not use require() or anything outside its body.
//
// Collapses the Advanced section behind a button. It starts expanded when a
// custom proxy is already set, so a value that is in effect is never hidden.
// If this script fails, the field simply stays visible.
module.exports = function() {
  var clayConfig = this;
  clayConfig.on(clayConfig.EVENTS.AFTER_BUILD, function() {
    var toggle = clayConfig.getItemById('advanced-toggle');
    var proxy = clayConfig.getItemByMessageKey('PROXY_URL');
    if (!toggle || !proxy) return;
    var open = String(proxy.get() || '').trim() !== '';
    function render() {
      if (open) proxy.show(); else proxy.hide();
      toggle.set(open ? 'Hide advanced settings' : 'Show advanced settings');
    }
    toggle.on('click', function() {
      open = !open;
      render();
    });
    render();
  });
};
