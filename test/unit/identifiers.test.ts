import assert from 'node:assert/strict';
import path from 'node:path';

import { Language, Parser } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

test('recognizes Go letters and continuation digits in identifiers', async () => {
  await Parser.init();
  const language = await Language.load(path.join(import.meta.dirname, '../../tree-sitter-go.wasm'));
  const parser = new Parser().setLanguage(language);
  try {
    for (const identifier of ['\u037A\u0661', '\u{323B0}\u{11DE0}']) {
      const tree = parser.parse('package p\nvar ' + identifier + ' = 1\n');
      assert.ok(tree);
      try {
        expect(tree.rootNode.hasError, identifier).toBe(false);
        const declaration = tree.rootNode.descendantsOfType('var_spec')[0];
        expect(declaration?.childForFieldName('name')?.text).toBe(identifier);
      } finally {
        tree.delete();
      }
    }
  } finally {
    parser.delete();
  }
});
