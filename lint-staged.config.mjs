export default {
  '*.{md,json,yml,yaml}': (filenames) => {
    const files = filenames.filter((file) => !file.endsWith('pnpm-lock.yaml'));
    return files.length > 0 ? [`prettier --write ${files.map((f) => `"${f}"`).join(' ')}`] : [];
  }
};
