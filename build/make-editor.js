// Bundles the CodeMirror editor into one file the window can load without a bundler at run time.
require('esbuild').buildSync({
  entryPoints: [require('node:path').join(__dirname, 'editor-entry.js')],
  bundle: true,
  format: 'esm',
  minify: true,
  target: 'chrome140',
  outfile: require('node:path').join(__dirname, '../src/renderer/vendor/editor.js'),
  legalComments: 'eof',
});
console.log('src/renderer/vendor/editor.js built');
