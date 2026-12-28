/** @type {import('stylelint').Config} */
export default {
  extends: ['stylelint-config-standard'],
  rules: {
    'selector-class-pattern': null,
    'custom-property-pattern': null,
    'keyframes-name-pattern': null,
    'no-descending-specificity': null,
    'color-function-notation': null,
    'color-function-alias-notation': null,
    'alpha-value-notation': null,
    'media-feature-range-notation': null,
    'custom-property-empty-line-before': null,
    'import-notation': 'string',
    'declaration-no-important': [true, { severity: 'error' }],
    'no-duplicate-selectors': true,
    'color-no-hex': [true, { severity: 'error' }],
  },
  overrides: [
    {
      files: ['src/styles/tokens.css'],
      rules: {
        'color-no-hex': null,
      },
    },
    {
      files: ['src/styles/print.css'],
      rules: {
        'declaration-no-important': null,
        'color-no-hex': null,
      },
    },
  ],
  ignoreFiles: ['dist/**', 'node_modules/**', 'test/**'],
};
