export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [2, 'always', ['backend', 'frontend', 'shared', 'contracts', 'repo', 'ci', 'deps', 'docs']],
    'scope-empty': [2, 'never'],
    'body-max-line-length': [0, 'always']
  }
};
