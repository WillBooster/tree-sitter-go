import fs from 'node:fs';
import path from 'node:path';

import { Language, Parser } from '@willbooster/web-tree-sitter';
import { expect, test } from 'vitest';

import { generationInputMtime } from '../helpers/generationInputs.js';

const Root = path.join(import.meta.dirname, '../..');
const WasmPath = path.join(Root, 'tree-sitter-go.wasm');
await Parser.init();
const parser = new Parser();
parser.setLanguage(await Language.load(WasmPath));

test('uses a Wasm build built from the current parser', () => {
  const sources = ['grammar.js', 'src/parser.c', 'src/tree_sitter/parser.h'].map(
    (name) => fs.statSync(path.join(Root, name)).mtimeMs
  );
  expect(
    Math.max(generationInputMtime(Root), ...sources) > fs.statSync(WasmPath).mtimeMs,
    'generation inputs or src/ changed after the Wasm build was built; run `bun run build/ci`'
  ).toBe(false);
});

test('recovers from an error on each line in linear time', { timeout: 60_000 }, () => {
  expectLinearScaling('$ a\n'.repeat(2000), '$ a\n'.repeat(20_000), true);
});

test('parses ambiguous raw tag contents in linear time', { timeout: 60_000 }, () => {
  expectLinearScaling(rawTagSource(2000), rawTagSource(20_000), false);
});

test('parses label chains and empty statement lists in linear time', { timeout: 60_000 }, () => {
  expectLinearScaling(labelChainSource(2000), labelChainSource(20_000), false);
  expectLinearScaling(
    'package p;func f(){' + 'f() '.repeat(2000) + '}',
    'package p;func f(){' + 'f() '.repeat(20_000) + '}',
    true
  );
});

test('parses newline comment terminators in linear time', { timeout: 60_000 }, () => {
  for (const separator of ['\n', ' ']) {
    expectLinearScaling(
      'package p;func f(){switch {case true:f()/*' + '*x'.repeat(2000) + separator + '*/default:}}',
      'package p;func f(){switch {case true:f()/*' + '*x'.repeat(20_000) + separator + '*/default:}}',
      separator !== '\n'
    );
  }
});

function labelChainSource(count: number): string {
  const labels = Array.from({ length: count }, (_, index) => `L${index}:`).join('');
  return 'package p;func f(){' + labels + ';'.repeat(count) + '}';
}

function rawTagSource(count: number): string {
  return 'package tags\ntype Record struct { F string `' + 'x:"a '.repeat(count) + '` }\n';
}

function expectLinearScaling(small: string, large: string, expectError: boolean): void {
  parseCpuTime(small, expectError);
  parseCpuTime(large, expectError);
  const samples = [];
  for (let run = 0; run < 5; run++) {
    const smallTime = parseCpuTime(small, expectError);
    const largeTime = parseCpuTime(large, expectError);
    samples.push({ smallTime, largeTime, ratio: largeTime / smallTime });
  }
  // Pair samples from the same stage of Wasm tiering; independent minima can mix compilation tiers.
  samples.sort((left, right) => left.ratio - right.ratio);
  expect(samples[2]!.ratio, `parse CPU microseconds: ${JSON.stringify(samples)}`).toBeLessThan(18);
}

function parseCpuTime(source: string, expectError: boolean): number {
  const start = process.threadCpuUsage();
  let elapsed = 0;
  let parses = 0;
  do {
    const tree = parser.parse(source);
    if (!tree) throw new Error('The parser returned no tree');
    const { hasError } = tree.rootNode;
    tree.delete();
    expect(hasError).toBe(expectError);
    parses++;
    const { system, user } = process.threadCpuUsage(start);
    elapsed = system + user;
  } while (elapsed < 100_000);
  return elapsed / parses;
}
