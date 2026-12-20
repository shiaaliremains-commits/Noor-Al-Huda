const fs = require('fs');
const path = require('path');

const rawBg = (process.argv[2] || '#FFFFFF').trim();
const bgColor = /^#[0-9A-Fa-f]{6}$/.test(rawBg) ? rawBg : '#FFFFFF';

const res = path.join('android', 'app', 'src', 'main', 'res');
const valuesDir = path.join(res, 'values');
const adaptiveDir = path.join(res, 'mipmap-anydpi-v26');

fs.mkdirSync(valuesDir, { recursive: true });
fs.mkdirSync(adaptiveDir, { recursive: true });

fs.writeFileSync(
  path.join(valuesDir, 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <color name="ic_launcher_background">${bgColor}</color>\n</resources>\n`,
  'utf8'
);

const adaptiveXml =
  '<?xml version="1.0" encoding="utf-8"?>\n' +
  '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n' +
  '  <background android:drawable="@color/ic_launcher_background"/>\n' +
  '  <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n' +
  '</adaptive-icon>\n';
fs.writeFileSync(path.join(adaptiveDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
fs.writeFileSync(path.join(adaptiveDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');

const stylesXml =
  '<?xml version="1.0" encoding="utf-8"?>\n' +
  '<resources>\n' +
  '  <style name="AppTheme" parent="Theme.AppCompat.NoActionBar">\n' +
  '    <item name="colorPrimary">#087F5B</item>\n' +
  '    <item name="colorPrimaryDark">#080D0C</item>\n' +
  '    <item name="colorAccent">#D4AF37</item>\n' +
  '    <item name="android:windowBackground">#080D0C</item>\n' +
  '    <item name="android:statusBarColor">#080D0C</item>\n' +
  '    <item name="android:navigationBarColor">#080D0C</item>\n' +
  '    <item name="android:windowLightStatusBar">false</item>\n' +
  '  </style>\n' +
  '  <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.NoActionBar">\n' +
  '    <item name="windowActionBar">false</item>\n' +
  '    <item name="windowNoTitle">true</item>\n' +
  '    <item name="android:windowBackground">#080D0C</item>\n' +
  '    <item name="android:statusBarColor">#080D0C</item>\n' +
  '    <item name="android:navigationBarColor">#080D0C</item>\n' +
  '    <item name="android:windowLightStatusBar">false</item>\n' +
  '  </style>\n' +
  '  <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">\n' +
  '    <item name="android:background">#080D0C</item>\n' +
  '    <item name="android:statusBarColor">#080D0C</item>\n' +
  '    <item name="android:navigationBarColor">#080D0C</item>\n' +
  '  </style>\n' +
  '</resources>\n';
fs.writeFileSync(path.join(valuesDir, 'styles.xml'), stylesXml, 'utf8');

console.log('Android resources patched with icon bg:', bgColor);
