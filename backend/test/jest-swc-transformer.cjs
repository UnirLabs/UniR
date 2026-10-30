const swc = require('@swc/core');

module.exports = {
  process(sourceText, sourcePath) {
    const result = swc.transformSync(sourceText, {
      filename: sourcePath,
      jsc: {
        parser: {
          syntax: 'ecmascript',
          dynamicImport: true,
          jsx: sourcePath.endsWith('.jsx'),
        },
        target: 'es2022',
      },
      module: {
        type: 'commonjs',
      },
      sourceMaps: 'inline',
    });

    return {
      code: result.code,
      map: result.map,
    };
  },
};
