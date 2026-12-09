import path from 'node:path';

/**
 * `no-legacy-js-file`
 *
 * Plain `.js` / `.jsx` files are not allowed under `src/`. The TypeScript
 * migration is complete: every module under `src/` is `.ts` or `.tsx`, so
 * this rule is unconditional — there is no grandfather list any more.
 * (Tooling and config files outside `src/` are not governed by it.)
 */
export const noLegacyJsFile = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow plain .js/.jsx files under src/ — every module must be TypeScript.',
      recommended: true,
    },
    schema: [],
    messages: {
      legacy:
        'Plain JavaScript files are not allowed in src/. Write this module in TypeScript (.ts/.tsx).',
    },
  },

  create(context) {
    const filename = context.filename;

    if (!filename.endsWith('.js') && !filename.endsWith('.jsx')) {
      return {};
    }

    const relative = path.relative(process.cwd(), filename).split(path.sep).join('/');

    // The rule only governs src/. Tooling and config files live elsewhere.
    if (!relative.startsWith('src/')) {
      return {};
    }

    return {
      Program(node) {
        context.report({ node, messageId: 'legacy' });
      },
    };
  },
};

export default noLegacyJsFile;
