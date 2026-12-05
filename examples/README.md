# Checked-in examples

`script/generate` profiles the parser on these Go files. They come from
[tree-sitter/tree-sitter-go](https://github.com/tree-sitter/tree-sitter-go) (MIT), which added `no_newline_at_eof.go`
in commit `c9842d1c0941b790d1497f46d36c933e05530fb4` and the others in commit
`effea352d7bc17c24d20cf9a6cf8ef39cc25b1d2`, and were written by the Go Authors in
[golang/go](https://github.com/golang/go) under the BSD-3-Clause license. [LICENSE-go1.6](LICENSE-go1.6) holds that release's license text, which accompanies
`letter_test.go`, `proc.go`, and `value.go`; [LICENSE-go](LICENSE-go) holds the text at the commit that
`no_newline_at_eof.go` matches.

| File                   | Upstream path in golang/go   | Upstream version                                               | SPDX id      |
| ---------------------- | ---------------------------- | -------------------------------------------------------------- | ------------ |
| `letter_test.go`       | `src/unicode/letter_test.go` | identical to tag `go1.6`                                       | BSD-3-Clause |
| `no_newline_at_eof.go` | `test/closure1.go`           | identical to commit `022c8636110ebac86a9b88724cda168ed713c21f` | BSD-3-Clause |
| `proc.go`              | `src/runtime/proc.go`        | identical to tag `go1.6`                                       | BSD-3-Clause |
| `value.go`             | `src/reflect/value.go`       | identical to tag `go1.6`                                       | BSD-3-Clause |
