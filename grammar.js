/**
 * @file Go grammar for tree-sitter
 * @author Max Brunsfeld <maxbrunsfeld@gmail.com>
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  primary: 7,
  unary: 6,
  multiplicative: 5,
  additive: 4,
  comparative: 3,
  and: 2,
  or: 1,
  composite_literal: -1,
};

const multiplicativeOperators = ['*', '/', '%', '<<', '>>', '&', '&^'];
const additiveOperators = ['+', '-', '|', '^'];
const comparativeOperators = ['==', '!=', '<', '<=', '>', '>='];
const assignmentOperators = multiplicativeOperators.concat(additiveOperators).map(operator => operator + '=').concat('=');

const newline = /\n/;
const newlineComment = /\/\*([^*\n]|\*+[^*/\n])*\**\n([^*]|\*+[^*/])*\*+\//;
const automaticTerminator = $ => choice(newline, alias(token(newlineComment), $.comment));
const terminator = $ => choice(automaticTerminator($), ';');

const intLiteral = /0[xX][0-9a-fA-F_]+|0[bBoO][0-9_]+|[0-9][0-9_]*/;
const floatLiteral = choice(
  /[0-9][0-9_]*(\.[0-9_]*([eE][+-]?[0-9_]+)?|[eE][+-]?[0-9_]+)/,
  /\.[0-9][0-9_]*([eE][+-]?[0-9_]+)?/,
  /0[xX][0-9a-fA-F_]*(\.[0-9a-fA-F_]*)?[pP][+-]?[0-9_]+/,
);

module.exports = grammar({
  name: 'go',

  extras: $ => [
    $.comment,
    /[ \t\r\n]/,
  ],

  inline: $ => [
    $._type,
    $._type_identifier,
    $._field_identifier,
    $._package_identifier,
    $._top_level_declaration,
    $._string_literal,
    $._interface_elem,
  ],

  word: $ => $.identifier,

  // Unlike a numeric precedence, these names leave the choice between a type and an expression to the conflicts below.
  precedences: _ => [['longer_type_name', 'type_name']],

  conflicts: $ => [
    [$._non_receive_simple_type, $._expression],
    [$.qualified_type, $._expression],
    [$.generic_type, $._expression],
    [$.parameter_declaration, $._non_receive_simple_type],
    [$.type_parameter_declaration, $._expression],
  ],

  reserved: {
    global: $ => [
      // https://go.dev/ref/spec#Keywords
      'break', 'default', 'func', 'interface', 'select',
      'case', 'defer', 'go', 'map', 'struct',
      'chan', 'else', 'goto', 'package', 'switch',
      'const', 'fallthrough', 'if', 'range', 'type',
      'continue', 'for', 'import', 'return', 'var',
    ],
  },

  supertypes: $ => [
    $._expression,
    $._simple_type,
    $._statement,
    $._simple_statement,
  ],

  rules: {
    source_file: $ => seq(
      repeat(seq($._source_file_item, terminator($))),
      optional($._source_file_item),
    ),

    _source_file_item: $ => choice($._statement, $._top_level_declaration),

    _top_level_declaration: $ => choice(
      $.package_clause,
      $.function_declaration,
      $.method_declaration,
      $.import_declaration,
    ),

    package_clause: $ => seq(
      'package',
      $._package_identifier,
    ),

    import_declaration: $ => seq(
      'import',
      choice(
        $.import_spec,
        $.import_spec_list,
      ),
    ),

    import_spec: $ => seq(
      optional(field('name', choice(
        $.dot,
        $.blank_identifier,
        $._package_identifier,
      ))),
      field('path', $._string_literal),
    ),
    dot: _ => '.',
    blank_identifier: _ => '_',

    import_spec_list: $ => seq(
      '(',
      optional(seq(
        $.import_spec,
        repeat(seq(terminator($), $.import_spec)),
        optional(terminator($)),
      )),
      ')',
    ),

    _declaration: $ => choice(
      $.const_declaration,
      $.type_declaration,
      $.var_declaration,
    ),

    const_declaration: $ => seq(
      'const',
      choice(
        $.const_spec,
        seq(
          '(',
          optionalTrailingSep($.const_spec, terminator($)),
          ')',
        ),
      ),
    ),

    const_spec: $ => $._value_spec,

    _value_spec: $ => seq(
      commaSep1(field('name', $.identifier)),
      field('type', optional($._type)),
      optional(seq('=', field('value', $.expression_list))),
    ),

    var_declaration: $ => seq(
      'var',
      choice(
        $.var_spec,
        $.var_spec_list,
      ),
    ),

    var_spec: $ => $._value_spec,

    var_spec_list: $ => seq(
      '(',
      optionalTrailingSep($.var_spec, terminator($)),
      ')',
    ),

    function_declaration: $ => prec.right(1, seq(
      'func',
      field('name', $.identifier),
      field('type_parameters', optional($.type_parameter_list)),
      $._signature,
      field('body', optional($.block)),
    )),

    method_declaration: $ => prec.right('longer_type_name', seq(
      'func',
      field('receiver', $.parameter_list),
      field('name', $._field_identifier),
      field('type_parameters', optional($.type_parameter_list)),
      $._signature,
      field('body', optional($.block)),
    )),

    type_parameter_list: $ => seq(
      '[',
      commaSep1($.type_parameter_declaration),
      optional(','),
      ']',
    ),

    // The specification reads `type T[P *C] …` and `type T[P (C)] …` as array types.
    type_parameter_declaration: $ => prec.dynamic(-10, prec('longer_type_name', seq(
      commaSep1(field('name', $.identifier)),
      field('type', alias($.type_elem, $.type_constraint)),
    ))),

    // Go forbids mixing named and unnamed parameters. Separate lists leave two readings of `(a, b, c T)` instead of one for
    // each name, more than the parser can follow.
    parameter_list: $ => seq(
      '(',
      optional(seq(
        choice(
          commaSep1(choice(
            alias($._unnamed_parameter_declaration, $.parameter_declaration),
            alias($._unnamed_variadic_parameter_declaration, $.variadic_parameter_declaration),
          )),
          commaSep1(choice($.parameter_declaration, $.variadic_parameter_declaration)),
        ),
        optional(','),
      )),
      ')',
    ),

    parameter_declaration: $ => seq(
      commaSep1(field('name', $.identifier)),
      field('type', $._type),
    ),

    _unnamed_parameter_declaration: $ => field('type', $._type),

    variadic_parameter_declaration: $ => seq(
      field('name', $.identifier),
      '...',
      field('type', $._type),
    ),

    _unnamed_variadic_parameter_declaration: $ => seq('...', field('type', $._type)),

    type_alias: $ => seq(
      field('name', $._type_identifier),
      field('type_parameters', optional($.type_parameter_list)),
      '=',
      field('type', $._type),
    ),

    type_declaration: $ => seq(
      'type',
      choice(
        $.type_spec,
        $.type_alias,
        seq(
          '(',
          optionalTrailingSep(choice($.type_spec, $.type_alias), terminator($)),
          ')',
        ),
      ),
    ),

    type_spec: $ => seq(
      field('name', $._type_identifier),
      field('type_parameters', optional($.type_parameter_list)),
      field('type', $._type),
    ),

    field_name_list: $ => commaSep1($._field_identifier),

    expression_list: $ => commaSep1($._expression),

    _type: $ => choice(
      $._simple_type,
      $.parenthesized_type,
    ),

    _non_receive_type: $ => choice($._non_receive_simple_type, $.parenthesized_type),

    parenthesized_type: $ => seq('(', $._type, ')'),

    _simple_type: $ => choice(
      $._non_receive_simple_type,
      alias($._receive_channel_type, $.channel_type),
    ),

    _receive_channel_type: $ => seq('<-', 'chan', field('value', $._type)),

    _non_receive_simple_type: $ => choice(
      prec('type_name', $._type_identifier),
      $.generic_type,
      $.qualified_type,
      $.pointer_type,
      $._type_literal,
    ),

    _type_literal: $ => choice(
      $.struct_type,
      $.interface_type,
      $.array_type,
      $.slice_type,
      $.map_type,
      $.channel_type,
      $.function_type,
    ),

    generic_type: $ => prec.dynamic(1, seq(
      field('type', choice($._type_identifier, $.qualified_type)),
      field('type_arguments', $.type_arguments),
    )),

    type_arguments: $ => seq(
      '[',
      commaSep1($._type),
      optional(','),
      ']',
    ),

    pointer_type: $ => prec(PREC.unary, seq('*', $._type)),

    array_type: $ => prec.right(seq(
      '[',
      field('length', choice($._expression, '...')),
      ']',
      field('element', $._type),
    )),

    slice_type: $ => prec.right(seq(
      '[',
      ']',
      field('element', $._type),
    )),

    struct_type: $ => seq(
      'struct',
      $.field_declaration_list,
    ),

    negated_type: $ => prec.left(seq(
      '~',
      $._type,
    )),

    field_declaration_list: $ => seq(
      '{',
      optional(seq(
        $.field_declaration,
        repeat(seq(terminator($), $.field_declaration)),
        optional(terminator($)),
      )),
      '}',
    ),

    field_declaration: $ => seq(
      choice(
        seq(
          commaSep1(field('name', $._field_identifier)),
          field('type', $._type),
        ),
        field('type', $._type),
      ),
      field('tag', optional($._string_literal)),
    ),

    interface_type: $ => seq(
      'interface',
      '{',
      optional(seq(
        $._interface_elem,
        repeat(seq(terminator($), $._interface_elem)),
        optional(terminator($)),
      )),
      '}',
    ),

    _interface_elem: $ => choice(
      $.method_elem,
      $.type_elem,
    ),

    method_elem: $ => seq(
      field('name', $._field_identifier),
      $._signature,
    ),

    type_elem: $ => sep1(choice($._type, $.negated_type), '|'),

    map_type: $ => prec.right(seq(
      'map',
      '[',
      field('key', $._type),
      ']',
      field('value', $._type),
    )),

    channel_type: $ => prec.left(choice(
      seq('chan', field('value', $._non_receive_type)),
      seq('chan', '<-', field('value', $._type)),
    )),

    function_type: $ => prec.right(seq(
      'func',
      $._signature,
    )),

    _signature: $ => prec.right(seq(
      field('parameters', $.parameter_list),
      field('result', optional(choice($.parameter_list, $._simple_type))),
    )),

    block: $ => seq(
      '{',
      optional($.statement_list),
      '}',
    ),

    statement_list: $ => choice($._terminated_statement_list, $._unterminated_statement_list),

    _terminated_statement_list: $ => repeat1($._terminated_statement),

    _unterminated_statement_list: $ => seq(
      optional($._terminated_statement_list),
      choice($._nonempty_statement, alias($.empty_labeled_statement, $.labeled_statement)),
    ),

    _terminated_statement: $ => choice(
      seq($._nonempty_statement, terminator($)),
      $.empty_statement,
      alias($.terminated_labeled_statement, $.labeled_statement),
    ),

    _statement: $ => choice($._nonempty_statement, $.empty_statement),

    _nonempty_statement: $ => choice(
      $._declaration,
      $._simple_statement,
      $.return_statement,
      $.go_statement,
      $.defer_statement,
      $.if_statement,
      $.for_statement,
      $.expression_switch_statement,
      $.type_switch_statement,
      $.select_statement,
      $.labeled_statement,
      $.fallthrough_statement,
      $.break_statement,
      $.continue_statement,
      $.goto_statement,
      $.block,
    ),

    empty_statement: _ => ';',

    _simple_statement: $ => choice(
      $.expression_statement,
      $.send_statement,
      $.inc_statement,
      $.dec_statement,
      $.assignment_statement,
      $.short_var_declaration,
    ),

    expression_statement: $ => $._expression,

    send_statement: $ => seq(
      field('channel', $._expression),
      '<-',
      field('value', $._expression),
    ),

    inc_statement: $ => seq(
      $._expression,
      '++',
    ),

    dec_statement: $ => seq(
      $._expression,
      '--',
    ),

    assignment_statement: $ => seq(
      field('left', $.expression_list),
      field('operator', choice(...assignmentOperators)),
      field('right', $.expression_list),
    ),

    short_var_declaration: $ => seq(
      // TODO: this should really only allow identifier lists, but that causes
      // conflicts between identifiers as expressions vs identifiers here.
      field('left', $.expression_list),
      ':=',
      field('right', $.expression_list),
    ),

    labeled_statement: $ => seq(
      field('label', alias($.identifier, $.label_name)),
      ':',
      $._nonempty_statement,
    ),

    terminated_labeled_statement: $ => seq(
      field('label', alias($.identifier, $.label_name)),
      ':',
      choice($.empty_statement, alias($.terminated_labeled_statement, $.labeled_statement)),
    ),

    empty_labeled_statement: $ => seq(
      field('label', alias($.identifier, $.label_name)),
      ':',
      optional(alias($.empty_labeled_statement, $.labeled_statement)),
    ),

    // This is a hack to prevent `fallthrough_statement` from being parsed as
    // a single token. For consistency with `break_statement` etc it should
    // be parsed as a parent node that *contains* a `fallthrough` token.
    fallthrough_statement: _ => prec.left('fallthrough'),

    break_statement: $ => seq('break', optional(alias($.identifier, $.label_name))),

    continue_statement: $ => seq('continue', optional(alias($.identifier, $.label_name))),

    goto_statement: $ => seq('goto', alias($.identifier, $.label_name)),

    return_statement: $ => seq('return', optional($.expression_list)),

    go_statement: $ => seq('go', $._expression),

    defer_statement: $ => seq('defer', $._expression),

    if_statement: $ => seq(
      'if',
      optional($._header_initializer),
      field('condition', $._expression),
      field('consequence', $.block),
      optional(seq(
        'else',
        field('alternative', choice($.block, $.if_statement)),
      )),
    ),

    _header_initializer: $ => seq(
      choice(seq(field('initializer', $._simple_statement), terminator($)), ';'),
    ),

    for_statement: $ => seq(
      'for',
      optional(choice($._expression, $.for_clause, $.range_clause)),
      field('body', $.block),
    ),

    for_clause: $ => seq(
      $._header_initializer,
      choice(seq(field('condition', $._expression), terminator($)), ';'),
      field('update', optional($._simple_statement)),
    ),

    range_clause: $ => seq(
      optional(seq(
        field('left', $.expression_list),
        choice('=', ':='),
      )),
      'range',
      field('right', $._expression),
    ),

    expression_switch_statement: $ => seq(
      'switch',
      optional($._header_initializer),
      field('value', optional($._expression)),
      '{',
      ...caseClauses($, $.expression_case, $._final_expression_case),
      '}',
    ),

    expression_case: $ => expressionCase($),

    _final_expression_case: $ => expressionCase($, true),

    default_case: $ => defaultCase($),

    _final_default_case: $ => defaultCase($, true),

    type_switch_statement: $ => seq(
      'switch',
      $._type_switch_header,
      '{',
      ...caseClauses($, $.type_case, $._final_type_case),
      '}',
    ),

    _type_switch_header: $ => seq(
      optional($._header_initializer),
      optional(seq(field('alias', $.expression_list), ':=')),
      field('value', $._expression),
      '.',
      '(',
      'type',
      ')',
    ),

    type_case: $ => typeCase($),

    _final_type_case: $ => typeCase($, true),

    select_statement: $ => seq(
      'select',
      '{',
      ...caseClauses($, $.communication_case, $._final_communication_case),
      '}',
    ),

    communication_case: $ => communicationCase($),

    _final_communication_case: $ => communicationCase($, true),

    _expression: $ => choice(
      $.unary_expression,
      $.binary_expression,
      $.selector_expression,
      $.index_expression,
      $.slice_expression,
      $.call_expression,
      $.type_assertion_expression,
      $.identifier,
      $.composite_literal,
      $.func_literal,
      $._string_literal,
      $.int_literal,
      $.float_literal,
      $.imaginary_literal,
      $.rune_literal,
      $.parenthesized_expression,
      $.invalid_expression,
    ),

    // No valid Go needs this rule. Go never reads a line break after an expression as white space, nor `x<-y` as a
    // comparison, but a parser state skips or splits a token that it does not accept. Accepting these tokens after every
    // expression removes that difference between contexts, so the generator merges their states and the Wasm shrinks by a
    // fifth. The low precedence lets every other rule win where both apply. The rule must not end after `<-`: it would then
    // accept the line break in `ch <-\n v`, which Go skips.
    invalid_expression: $ => prec.left(-2, seq(
      $._expression,
      choice(
        automaticTerminator($),
        '++',
        '--',
        seq('<-', $._expression),
        ...assignmentOperators.filter(operator => operator !== '='),
      ),
    )),

    parenthesized_expression: $ => seq(
      '(',
      $._expression,
      ')',
    ),

    // Adding type literals to `_expression` instead grows the Wasm by a fifth, because each one would also accept every
    // binary and postfix operator. Other types here parse as expressions: `new(T)`, `f[pkg.T]()`, `(*T)(x)`.
    _type_operand: $ => choice(
      prec(-1, $._type_literal),
      prec(-1, alias($._receive_channel_type, $.channel_type)),
      alias($._pointer_type_operand, $.pointer_type),
      alias($._parenthesized_type_operand, $.parenthesized_type),
    ),

    _pointer_type_operand: $ => seq('*', $._type_operand),

    _parenthesized_type_operand: $ => seq('(', $._type_operand, ')'),

    call_expression: $ => prec(PREC.primary, seq(
      field('function', expressionOrTypeLiteral($)),
      field('arguments', $.argument_list),
    )),

    variadic_argument: $ => prec.right(seq(
      $._expression,
      '...',
    )),

    argument_list: $ => seq(
      '(',
      optional(seq(
        commaSep1(choice($._expression, $._type_operand, $.variadic_argument)),
        optional(','),
      )),
      ')',
    ),

    selector_expression: $ => prec(PREC.primary, seq(
      field('operand', expressionOrTypeLiteral($)),
      '.',
      field('field', $._field_identifier),
    )),

    index_expression: $ => prec(PREC.primary, seq(
      field('operand', $._expression),
      '[',
      commaSep1(field('index', choice($._expression, $._type_operand))),
      optional(','),
      ']',
    )),

    slice_expression: $ => prec(PREC.primary, seq(
      field('operand', $._expression),
      '[',
      choice(
        seq(
          field('start', optional($._expression)),
          ':',
          field('end', optional($._expression)),
        ),
        seq(
          field('start', optional($._expression)),
          ':',
          field('end', $._expression),
          ':',
          field('capacity', $._expression),
        ),
      ),
      ']',
    )),

    type_assertion_expression: $ => prec(PREC.primary, seq(
      field('operand', $._expression),
      '.',
      '(',
      field('type', $._type),
      ')',
    )),

    composite_literal: $ => choice(
      prec(PREC.primary, seq(
        field('type', choice($.map_type, $.slice_type, $.array_type, $.struct_type)),
        field('body', $.literal_value),
      )),
      prec(PREC.composite_literal, seq(
        field('type', choice($.identifier, $.selector_expression, $.index_expression)),
        field('body', $.literal_value),
      )),
    ),

    literal_value: $ => seq(
      '{',
      optional(
        seq(
          commaSep(choice($.literal_element, $.keyed_element)),
          optional(','))),
      '}',
    ),

    literal_element: $ => choice($._expression, $.literal_value),

    // In T{k: v}, the key k may be:
    // - any expression (when T is a map, slice or array),
    // - a field identifier (when T is a struct), or
    // - a literal_element (when T is an array).
    // The first two cases cannot be distinguished without type information.
    keyed_element: $ => seq(
      field('key', $.literal_element),
      ':',
      field('value', $.literal_element),
    ),

    func_literal: $ => seq(
      'func',
      $._signature,
      field('body', $.block),
    ),

    unary_expression: $ => prec(PREC.unary, seq(
      field('operator', choice('+', '-', '!', '^', '*', '&', '<-')),
      field('operand', $._expression),
    )),

    binary_expression: $ => {
      const table = [
        [PREC.multiplicative, choice(...multiplicativeOperators)],
        [PREC.additive, choice(...additiveOperators)],
        [PREC.comparative, choice(...comparativeOperators)],
        [PREC.and, '&&'],
        [PREC.or, '||'],
      ];

      return choice(...table.map(([precedence, operator]) =>
        // @ts-ignore
        prec.left(precedence, seq(
          field('left', $._expression),
          // @ts-ignore
          field('operator', operator),
          field('right', $._expression),
        )),
      ));
    },

    qualified_type: $ => prec('longer_type_name', seq(
      field('package', $._package_identifier),
      '.',
      field('name', $._type_identifier),
    )),

    // Accepting every non-ASCII character keeps Unicode letter tables out of the Wasm. Outside string and rune literals and
    // comments, valid Go uses such characters only in identifiers.
    identifier: _ => /[_a-zA-Z\u{80}-\u{10FFFF}][_a-zA-Z0-9\u{80}-\u{10FFFF}]*/u,

    _type_identifier: $ => alias($.identifier, $.type_identifier),
    _field_identifier: $ => alias($.identifier, $.field_identifier),
    _package_identifier: $ => alias($.identifier, $.package_identifier),

    _string_literal: $ => choice(
      $.raw_string_literal,
      $.interpreted_string_literal,
    ),

    raw_string_literal: $ => seq(
      '`',
      optional(alias(token.immediate(prec(1, /[^`]+/)), $.raw_string_literal_content)),
      token.immediate('`'),
    ),

    interpreted_string_literal: $ => seq(
      '"',
      repeat(choice(
        alias(token.immediate(prec(1, /[^"\n\\]+/)), $.interpreted_string_literal_content),
        $.escape_sequence,
      )),
      token.immediate('"'),
    ),

    escape_sequence: _ => token.immediate(/\\([^xuU0-7]|[0-7]{3}|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8})/),

    int_literal: _ => token(intLiteral),

    float_literal: _ => token(floatLiteral),

    imaginary_literal: _ => token(seq(choice(intLiteral, floatLiteral), 'i')),

    rune_literal: _ => /'(\\[^\n]|[^\\\n])[^'\n]*'/,


    // http://stackoverflow.com/questions/13014947/regex-to-match-a-c-style-multiline-comment/36328890#36328890
    comment: _ => token(choice(
      seq('//', /.*/),
      seq(
        '/*',
        /[^*]*\*+([^/*][^*]*\*+)*/,
        '/',
      ),
    )),
  },
});

function expressionOrTypeLiteral($) {
  return choice($._expression, $._type_literal, alias($._parenthesized_type_operand, $.parenthesized_type));
}

function caseClauses($, clause, finalClause) {
  return [
    repeat(choice(clause, $.default_case)),
    optional(choice(alias(finalClause, clause), alias($._final_default_case, $.default_case))),
  ];
}

function expressionCase($, final = false) {
  return caseClause($, ['case', field('value', $.expression_list), ':'], final);
}

function defaultCase($, final = false) {
  return caseClause($, ['default', ':'], final);
}

function typeCase($, final = false) {
  return caseClause($, ['case', field('type', commaSep1($._type)), ':'], final);
}

function communicationCase($, final = false) {
  return caseClause($, ['case', field('communication', $._simple_statement), ':'], final);
}

function caseClause($, head, final) {
  const body = final
    ? alias($._unterminated_statement_list, $.statement_list)
    : optional(alias($._terminated_statement_list, $.statement_list));
  return seq(...head, body);
}


/**
 * Creates a rule to match one or more occurrences of `rule` separated by `sep`
 *
 * @param {RuleOrLiteral} rule
 *
 * @param {RuleOrLiteral} separator
 *
 * @returns {SeqRule}
 */
function sep1(rule, separator) {
  return seq(rule, repeat(seq(separator, rule)));
}

/**
 * Creates a rule to match zero or more of the rules separated by {sep},
 * with an optional one at the end.
 *
 * @param {RuleOrLiteral} rule
 *
 * @param {RuleOrLiteral} separator
 */
function optionalTrailingSep(rule, separator) {
  return optional(seq(rule, repeat(seq(separator, rule)), optional(separator)));
}

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {Rule} rule
 *
 * @returns {SeqRule}
 */
function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}

/**
 * Creates a rule to optionally match one or more of the rules separated by a comma
 *
 * @param {Rule} rule
 *
 * @returns {ChoiceRule}
 */
function commaSep(rule) {
  return optional(commaSep1(rule));
}

