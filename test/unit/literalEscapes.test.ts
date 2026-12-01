import assert from 'node:assert/strict';
import path from 'node:path';

import { Language, Parser, type Tree } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

await Parser.init();
const parser = new Parser();
parser.setLanguage(await Language.load(path.join(import.meta.dirname, '../../tree-sitter-go.wasm')));

test('reports invalid Go string and rune escapes', () => {
  for (const literal of [
    String.raw`"\q"`,
    String.raw`"\'"`,
    String.raw`"\37"`,
    String.raw`"\389"`,
    String.raw`"\400"`,
    String.raw`"\xF"`,
    String.raw`"\uD800"`,
    String.raw`"\U00110000"`,
    String.raw`'\"'`,
    String.raw`'\400'`,
    String.raw`'\U0000DFFF'`,
    "'\n'",
  ]) {
    const tree = parseLiteral(literal);
    try {
      expect(tree.rootNode.hasError, literal).toBe(true);
    } finally {
      tree.delete();
    }
  }
});

test('preserves valid Go escapes and separates following string content', () => {
  const literal = String.raw`"\x41F\3778\\\"\uD7FF\uE000\U00010000\U0010FFFF"`;
  const tree = parseLiteral(literal);
  try {
    expect(tree.rootNode.hasError).toBe(false);
    expect(tree.rootNode.descendantsOfType('escape_sequence').map((node) => node.text)).toEqual([
      String.raw`\x41`,
      String.raw`\377`,
      String.raw`\\`,
      String.raw`\"`,
      String.raw`\uD7FF`,
      String.raw`\uE000`,
      String.raw`\U00010000`,
      String.raw`\U0010FFFF`,
    ]);
  } finally {
    tree.delete();
  }

  for (const rune of [String.raw`'\''`, String.raw`'\377'`, String.raw`'\U0000E000'`, String.raw`'\U0010FFFF'`]) {
    const runeTree = parseLiteral(rune);
    try {
      expect(runeTree.rootNode.hasError, rune).toBe(false);
    } finally {
      runeTree.delete();
    }
  }
});

function parseLiteral(literal: string): Tree {
  const tree = parser.parse('package p\nvar _ = ' + literal + '\n');
  assert.ok(tree);
  return tree;
}
