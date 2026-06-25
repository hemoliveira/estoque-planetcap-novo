const gulp = require('gulp');
const htmlmin = require('gulp-htmlmin');
const terser = require('gulp-terser');
const clean = require('gulp-clean');

// Tarefa para limpar a pasta dist/
function cleanDist() {
  return gulp.src('dist', { read: false, allowEmpty: true })
    .pipe(clean());
}

// Tarefa para minificar os arquivos HTML
function minifyHtml() {
  return gulp.src('public/**/*.html')
    .pipe(htmlmin({
      collapseWhitespace: true,
      removeComments: true,
      minifyJS: true, // minifica scripts inline remanescentes
      minifyCSS: true // minifica CSS inline remanescentes
    }))
    .pipe(gulp.dest('dist'));
}

// Tarefa para minificar os arquivos JS (incluindo sintaxe moderna ES6+)
function minifyJs() {
  return gulp.src('public/**/*.js')
    .pipe(terser())
    .pipe(gulp.dest('dist'));
}

// Tarefa para copiar outros arquivos (CSS, imagens, fontes, JSONs, etc.)
function copyAssets() {
  // Copia tudo que não for HTML ou JS para manter a integridade dos recursos
  return gulp.src([
    'public/**/*',
    '!public/**/*.html',
    '!public/**/*.js'
  ])
    .pipe(gulp.dest('dist'));
}

// Fluxo principal de build: limpeza -> compilação em paralelo
const build = gulp.series(
  cleanDist,
  gulp.parallel(minifyHtml, minifyJs, copyAssets)
);

exports.clean = cleanDist;
exports.html = minifyHtml;
exports.js = minifyJs;
exports.copy = copyAssets;
exports.build = build;
exports.default = build;
