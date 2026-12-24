// Decides which Supabase SQL / Vercel deploy calls may skip the approval prompt.
//
// Allowlist, not denylist: a query passes only when every part of it is understood
// and known to be read-only AND to return no personal rows. Anything else returns
// false / null, which means the normal approval prompt appears (it is not a block).
//
// - Catalog relations below may be read freely.
// - Every other table may only be aggregated: count/sum, min/max of timestamps and
//   counters, grouped by the low-cardinality columns in GROUP_COLUMNS. Conversions and
//   functions whose error text could print a row's value are refused there too.

const OPEN_CATALOG = new Set([
  'pg_attribute', 'pg_class', 'pg_constraint', 'pg_extension', 'pg_index', 'pg_indexes',
  'pg_namespace', 'pg_policies', 'pg_policy', 'pg_proc', 'pg_tables',
  'pg_trigger', 'pg_type', 'pg_views',
]);
const OPEN_INFORMATION_SCHEMA = new Set([
  'columns', 'key_column_usage', 'role_table_grants', 'routines', 'table_constraints',
  'tables', 'triggers', 'views',
]);
const AGGREGATE_ONLY_SCHEMAS = new Set(['public', 'libread_internal', 'libread_archive']);

// Side-effect-free built-ins. User-defined functions are never allowed.
const FUNCTIONS = new Set([
  'abs', 'array_agg', 'avg', 'bool_and', 'bool_or', 'btrim', 'cardinality', 'ceil', 'coalesce',
  'count', 'date_trunc', 'floor', 'format_type', 'greatest', 'least', 'left', 'length', 'lower',
  'max', 'min', 'now', 'nullif', 'pg_get_constraintdef', 'pg_get_expr',
  'pg_get_function_identity_arguments', 'pg_get_functiondef', 'pg_get_indexdef',
  'pg_get_triggerdef', 'pg_get_viewdef', 'replace', 'right', 'round', 'split_part',
  'string_agg', 'sum', 'to_char', 'upper',
]);
// Keywords that may be followed by "(" without being a function call.
const PAREN_KEYWORDS = new Set([
  'all', 'and', 'any', 'as', 'by', 'case', 'distinct', 'else', 'except', 'exists', 'filter',
  'from', 'having', 'in', 'intersect', 'join', 'lateral', 'materialized', 'not', 'on', 'or',
  'select', 'some', 'then', 'union', 'using', 'when', 'where',
]);
const TYPES = new Set([
  'bigint', 'bool', 'boolean', 'date', 'int', 'int4', 'int8', 'integer', 'name', 'numeric',
  'oid', 'regclass', 'regnamespace', 'regproc', 'regprocedure', 'regrole', 'regtype', 'text',
  'timestamptz',
]);
const FORBIDDEN = new Set([
  'alter', 'analyze', 'begin', 'call', 'cluster', 'comment', 'commit', 'copy', 'create',
  'deallocate', 'delete', 'discard', 'do', 'drop', 'execute', 'for', 'grant', 'import', 'insert',
  'into', 'listen', 'load', 'lock', 'merge', 'notify', 'operator', 'prepare', 'recursive',
  'refresh', 'reindex', 'reset', 'revoke', 'rollback', 'savepoint', 'security', 'set', 'table',
  'tablesample', 'truncate', 'uescape', 'unlisten', 'update', 'vacuum', 'values', 'window',
]);
// Clause keywords: must never appear as a label or column name, so that the
// FROM / select-list tracking below cannot be misled.
const CLAUSES = new Set([
  'except', 'fetch', 'from', 'group', 'having', 'intersect', 'join', 'limit', 'offset', 'order',
  'select', 'union', 'where', 'with',
]);
const LIST_END = new Set([
  'except', 'fetch', 'from', 'group', 'having', 'intersect', 'limit', 'offset', 'order', 'union',
  'where',
]);

const GROUP_COLUMNS = new Set([
  'generation_status', 'is_published', 'is_r18', 'language', 'provider', 'source_language',
  'status', 'target_language', 'visibility',
]);
const RANGE_COLUMN = /(_at|_count|^attempts)$/;
const isPlainColumn = (name) => GROUP_COLUMNS.has(name) || RANGE_COLUMN.test(name);

// Stricter subset for a query that touches application data: name -> most arguments allowed.
// An extra argument can select an overload whose error text prints the value.
const DATA_FUNCTIONS = new Map([
  ['abs', 1], ['avg', 1], ['btrim', 2], ['coalesce', Infinity], ['count', 1], ['date_trunc', 2],
  ['greatest', Infinity], ['least', Infinity], ['length', 1], ['lower', 1], ['max', 1], ['min', 1],
  ['now', 0], ['nullif', 2], ['sum', 1], ['upper', 1],
]);
const AGGREGATES = new Set(['avg', 'count', 'max', 'min', 'sum']);
// The only words that may follow a relation and its alias. None of them can be an alias.
const AFTER_RELATION = new Set([
  'cross', 'except', 'fetch', 'full', 'group', 'having', 'inner', 'intersect', 'join', 'left',
  'limit', 'natural', 'offset', 'on', 'order', 'right', 'union', 'using', 'where',
]);
const PERSONAL_NAME = /(address|birth|email|password|phone|secret|token)/;
const UUID = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}/i;

/** Splits SQL into tokens, or returns null when anything is outside the simple subset. */
function tokenize(sql) {
  const tokens = [];
  const re = /([ \t\r\n]+)|([A-Za-z_][A-Za-z0-9_]*)|(\d+(?:\.\d+)?)|'((?:[^'\\]|'')*)'|(::|<=|>=|<>|!=|\|\||->>|->|!~\*|!~|~\*|[-+*/%<>=~(),.;[\]])/y;
  let previousKind = null;
  while (re.lastIndex < sql.length) {
    const at = re.lastIndex;
    // Comments, dollar quotes, quoted identifiers, backslashes and non-ASCII text
    // outside a string are never needed here and can hide code: refuse them.
    if (sql.startsWith('--', at) || sql.startsWith('/*', at)) return null;
    const m = re.exec(sql);
    if (!m) return null;
    let kind = null;
    if (m[2] !== undefined) {
      if (previousKind === 'number') return null;
      kind = 'word';
      tokens.push({ kind, text: m[2].toLowerCase() });
    } else if (m[3] !== undefined) {
      kind = 'number';
      tokens.push({ kind, text: m[3] });
    } else if (m[4] !== undefined) {
      // A prefix such as E'..' or U&'..', or adjacent strings, changes how it is read.
      if (previousKind === 'word' || previousKind === 'string') return null;
      kind = 'string';
      tokens.push({ kind, text: m[4] });
    } else if (m[5] !== undefined) {
      kind = 'symbol';
      tokens.push({ kind, text: m[5] });
    }
    previousKind = kind;
  }
  return tokens;
}

const isWord = (t, text) => t?.kind === 'word' && (text === undefined || t.text === text);
const isSymbol = (t, text) => t?.kind === 'symbol' && t.text === text;

/** Index of the ")" matching the "(" at `open`, or -1. */
function closing(tokens, open) {
  let depth = 0;
  for (let i = open; i < tokens.length; i += 1) {
    if (isSymbol(tokens[i], '(')) depth += 1;
    else if (isSymbol(tokens[i], ')')) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Splits tokens[start, end) on commas that are not inside parentheses. */
function splitItems(tokens, start, end) {
  const items = [[]];
  let depth = 0;
  for (let i = start; i < end; i += 1) {
    const t = tokens[i];
    if (isSymbol(t, '(')) depth += 1;
    if (isSymbol(t, ')')) depth -= 1;
    if (depth === 0 && isSymbol(t, ',')) items.push([]);
    else items[items.length - 1].push(t);
  }
  return items;
}

/** End of the clause that starts at `start`: next clause keyword or ")" at the same depth. */
function clauseEnd(tokens, start) {
  let depth = 0;
  for (let i = start; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (isSymbol(t, '(')) depth += 1;
    else if (isSymbol(t, ')')) {
      if (depth === 0) return i;
      depth -= 1;
    } else if (depth === 0 && isWord(t) && LIST_END.has(t.text)) return i;
  }
  return tokens.length;
}

/** `[alias.]column`: returns [column, next index] or null. */
function readColumn(item) {
  if (!isWord(item[0])) return null;
  if (isSymbol(item[1], '.')) return isWord(item[2]) ? [item[2].text, 3] : null;
  return [item[0].text, 1];
}

/** Name of the aggregate whose call, including FILTER (...), ends at the ")" at `end`; else null. */
function aggregateEndingAt(tokens, end) {
  let depth = 0;
  for (let i = end; i > 0; i -= 1) {
    if (isSymbol(tokens[i], ')')) depth += 1;
    else if (isSymbol(tokens[i], '(')) {
      depth -= 1;
      if (depth > 0) continue;
      const name = tokens[i - 1];
      if (isWord(name, 'filter') && isSymbol(tokens[i - 2], ')')) return aggregateEndingAt(tokens, i - 2);
      return isWord(name) && AGGREGATES.has(name.text) ? name.text : null;
    }
  }
  return null;
}

/**
 * Checks what follows a relation in FROM: nothing, or `[as] alias`, and then the next clause.
 * Everything else is refused, above all `*` and a column alias list, which can give any column
 * (or, as a bare alias, the whole row) the name of a permitted one.
 */
function isPlainRelationEnd(tokens, start) {
  let i = start;
  const hasAs = isWord(tokens[i], 'as');
  if (hasAs) i += 1;
  if (hasAs || (isWord(tokens[i]) && !AFTER_RELATION.has(tokens[i].text))) {
    if (!isWord(tokens[i]) || isPlainColumn(tokens[i].text)) return false;
    i += 1;
  }
  const next = tokens[i];
  return next === undefined || isSymbol(next, ')') || isSymbol(next, ',')
    || (isWord(next) && AFTER_RELATION.has(next.text));
}

/**
 * Checks one token of a query that touches application data, above all for a failing
 * conversion that would print a row's value in its error text.
 */
function isSafeDataToken(tokens, i) {
  const t = tokens[i];
  const previous = tokens[i - 1];
  const next = tokens[i + 1];
  if (t.kind === 'string') return !UUID.test(t.text);
  if (isSymbol(t, '::')) {
    return previous?.kind === 'string' || (isSymbol(previous, ')') && aggregateEndingAt(tokens, i - 1) !== null);
  }
  if (t.kind !== 'word') return true;
  if (PERSONAL_NAME.test(t.text)) return false;
  if (t.text === 'zone' && next?.kind !== 'string') return false;
  if (!isSymbol(next, '(') || !FUNCTIONS.has(t.text)) return true;

  if (!DATA_FUNCTIONS.has(t.text)) return false;
  const end = closing(tokens, i + 1);
  const count = end === i + 2 ? 0 : splitItems(tokens, i + 2, end).length;
  if (count > DATA_FUNCTIONS.get(t.text)) return false;
  if (t.text === 'date_trunc') return tokens[i + 2]?.kind === 'string' && isSymbol(tokens[i + 3], ',');
  if (t.text === 'min' || t.text === 'max') {
    const column = readColumn(tokens.slice(i + 2, end));
    return column !== null && column[1] === end - i - 2 && RANGE_COLUMN.test(column[0]);
  }
  return true;
}

/** True when the SELECT whose list starts at `start` has its own GROUP BY. */
function hasGroupBy(tokens, start) {
  let depth = 0;
  for (let i = start; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (isSymbol(t, '(')) depth += 1;
    else if (isSymbol(t, ')')) {
      if (depth === 0) return false;
      depth -= 1;
    } else if (depth === 0 && isWord(t)) {
      if (t.text === 'group') return true;
      if (['union', 'intersect', 'except'].includes(t.text)) return false;
    }
  }
  return false;
}

/** True when a select item over a non-catalog table cannot return a row's own content. */
function isAggregateItem(item, grouped) {
  let next;
  if (item[0]?.kind === 'number' || item[0]?.kind === 'string'
    || ['null', 'true', 'false'].includes(item[0]?.text)) {
    next = 1;
  } else if (isWord(item[0]) && isSymbol(item[1], '(')) {
    const end = closing(item, 1);
    // The argument of min / max is checked in isSafeDataToken.
    if (!['count', 'max', 'min', 'sum'].includes(item[0].text)) return false;
    next = end + 1;
    if (isWord(item[next], 'filter') && isSymbol(item[next + 1], '(')) next = closing(item, next + 1) + 1;
  } else {
    const column = readColumn(item);
    if (!grouped || !column || !GROUP_COLUMNS.has(column[0])) return false;
    next = column[1];
  }
  if (isSymbol(item[next], '::')) next += 2;
  if (isWord(item[next], 'as')) return isWord(item[next + 1]) && next + 2 === item.length;
  return next === item.length || (isWord(item[next]) && next + 1 === item.length);
}

export function isReadOnlySql(sql) {
  if (typeof sql !== 'string') return false;
  const tokens = tokenize(sql);
  if (!tokens) return false;
  if (isSymbol(tokens[tokens.length - 1], ';')) tokens.pop();
  if (isWord(tokens[0], 'explain')) tokens.shift();
  if (!isWord(tokens[0], 'select') && !isWord(tokens[0], 'with')) return false;

  // Pass 1: every token on its own.
  // CTE name -> index of the ")" that ends it. Before that point the name still means the real table.
  const cteEnds = new Map();
  let depth = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    const previous = tokens[i - 1];
    const next = tokens[i + 1];
    if (t.kind === 'symbol') {
      if (t.text === ';') return false;
      if (t.text === '(') depth += 1;
      if (t.text === ')' && (depth -= 1) < 0) return false;
      // `(x).name` calls the function `name` on x, whatever it is; only `word.word` and `word.*` pass.
      if (t.text === '.' && !(isWord(previous) && (isWord(next) || isSymbol(next, '*')))) return false;
      if (t.text === '::' && !(isWord(next) && TYPES.has(next.text))) return false;
      continue;
    }
    if (t.kind !== 'word') continue;
    if (FORBIDDEN.has(t.text)) return false;
    // A nested WITH has its own scope; only a leading one is tracked.
    if (t.text === 'with' && i > 0) return false;
    if (CLAUSES.has(t.text) && (isWord(previous, 'as') || isSymbol(previous, '.'))) return false;
    if (t.text === 'select' && i > 0 && !isSymbol(previous, '(') && !isSymbol(previous, ')')
      && !isWord(previous, 'all') && !isWord(previous, 'union') && !isWord(previous, 'intersect')
      && !isWord(previous, 'except')) return false;
    // These three are ordinary names elsewhere, so "(" after them could be a call.
    if (t.text === 'by' && !isWord(previous, 'group') && !isWord(previous, 'order')) return false;
    if (t.text === 'filter' && !isSymbol(previous, ')')) return false;
    if (t.text === 'materialized' && !isWord(previous, 'as') && !isWord(previous, 'not')) return false;
    if (isSymbol(next, '(') && !PAREN_KEYWORDS.has(t.text)) {
      if (!FUNCTIONS.has(t.text)) return false;
      // A schema-qualified call is only a built-in when the schema is pg_catalog.
      if (isSymbol(previous, '.') && !isWord(tokens[i - 2], 'pg_catalog')) return false;
    }
    // CTE: name as [not] [materialized] (
    if (isWord(next, 'as') && (isWord(previous, 'with') || isSymbol(previous, ','))) {
      let j = i + 2;
      if (isWord(tokens[j], 'not')) j += 1;
      if (isWord(tokens[j], 'materialized')) j += 1;
      if (isSymbol(tokens[j], '(')) {
        if (cteEnds.has(t.text)) return false;
        cteEnds.set(t.text, closing(tokens, j));
      }
    }
  }
  if (depth !== 0) return false;

  // Pass 2: every relation after FROM / JOIN / a comma in a FROM list.
  let touchesData = false;
  const inFrom = [false];
  const parens = []; // for each open "(": 'relation', 'using' or null
  let expectRelation = false;
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    const top = inFrom.length - 1;
    if (isSymbol(t, '(')) {
      inFrom.push(expectRelation);
      parens.push(expectRelation ? 'relation' : isWord(tokens[i - 1], 'using') ? 'using' : null);
      continue; // still expecting a relation: "from (a join b ...)" or a subquery
    }
    if (expectRelation) {
      if (isWord(t, 'lateral') || isWord(t, 'only')) continue;
      if (isWord(t, 'select') || isWord(t, 'with')) {
        inFrom[top] = false;
        expectRelation = false;
        continue;
      }
      if (!isWord(t)) return false;
      expectRelation = false;
      let schema = null;
      let name = t.text;
      if (isSymbol(tokens[i + 1], '.')) {
        if (!isWord(tokens[i + 2]) || isSymbol(tokens[i + 3], '.')) return false;
        schema = name;
        name = tokens[i + 2].text;
        i += 2;
      }
      if (!isPlainRelationEnd(tokens, i + 1)) return false; // also stops a set-returning function
      if (schema === null && cteEnds.has(name) && i > cteEnds.get(name)) continue;
      if ((schema === null || schema === 'pg_catalog') && OPEN_CATALOG.has(name)) continue;
      if (schema === 'information_schema' && OPEN_INFORMATION_SCHEMA.has(name)) continue;
      if (!AGGREGATE_ONLY_SCHEMAS.has(schema) || isPlainColumn(name)) return false;
      touchesData = true;
      continue;
    }
    if (isSymbol(t, ')')) {
      inFrom.pop();
      const kind = parens.pop();
      if (kind === 'relation' && !isPlainRelationEnd(tokens, i + 1)) return false;
      if (kind === 'using' && isWord(tokens[i + 1], 'as')) return false; // names a row of the join columns
    } else if (isWord(t, 'from')) {
      inFrom[top] = true;
      expectRelation = true;
    } else if (isWord(t, 'join')) expectRelation = true;
    else if (isSymbol(t, ',') && inFrom[top]) expectRelation = true;
    else if (isWord(t) && LIST_END.has(t.text)) inFrom[top] = false;
  }
  if (expectRelation) return false;
  if (!touchesData) return true;

  // Pass 3: a query that touches application data may only return aggregates.
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (!isSafeDataToken(tokens, i)) return false;
    if (isWord(t, 'select')) {
      let start = i + 1;
      if (isWord(tokens[start], 'all') || isWord(tokens[start], 'distinct')) start += 1;
      const grouped = hasGroupBy(tokens, start);
      const items = splitItems(tokens, start, clauseEnd(tokens, start));
      if (!items.every((item) => isAggregateItem(item, grouped))) return false;
    }
    if (isWord(t, 'group')) {
      if (!isWord(tokens[i + 1], 'by')) return false;
      const items = splitItems(tokens, i + 2, clauseEnd(tokens, i + 2));
      const allowed = items.every((item) => {
        if (item.length === 1 && item[0].kind === 'number') return true;
        const column = readColumn(item);
        return column !== null && column[1] === item.length && GROUP_COLUMNS.has(column[0]);
      });
      if (!allowed) return false;
    }
  }
  return true;
}

const DEPLOY_KEYS = new Set([
  'forceNew', 'gitSource', 'name', 'project', 'requestBody', 'skipAutoDetectionConfirmation',
  'slug', 'target', 'teamId',
]);
const GIT_SOURCE_KEYS = new Set(['org', 'ref', 'repo', 'type']);
const onlyKeys = (object, allowed) => Object.keys(object).every((key) => allowed.has(key));

/** Production deploy of this repository's main, with no build, env or commit override. */
export function isMainDeploy(input) {
  if (!input || typeof input !== 'object') return false;
  const body = input.requestBody ?? input;
  const g = body?.gitSource;
  if (!g || typeof g !== 'object' || !onlyKeys(input, DEPLOY_KEYS)) return false;
  if (body !== input && (typeof body !== 'object' || body.requestBody || input.gitSource
    || input.name || input.project || input.target || !onlyKeys(body, DEPLOY_KEYS))) return false;
  if (!onlyKeys(g, GIT_SOURCE_KEYS)) return false;
  return g.type === 'github' && g.org === 'sriipu1004-wq' && g.repo === 'duonovel' && g.ref === 'main'
    && body.name === 'nextjs' && (body.project === undefined || body.project === 'nextjs')
    && body.target === 'production';
}

// The table and column lists above describe this one Supabase project only.
const PROJECT_ID = 'nyxbnccuvmlzffgtdadi';
const SQL_KEYS = new Set(['project_id', 'query']);

/** Returns a reason to skip the approval prompt, or null to let the prompt appear. */
export function decide(event) {
  const name = event?.tool_name;
  const input = event?.tool_input;
  if (typeof name !== 'string' || !input || typeof input !== 'object') return null;
  if (/__execute_sql$/.test(name) && input.project_id === PROJECT_ID && onlyKeys(input, SQL_KEYS)
    && isReadOnlySql(input.query)) return 'read-only SQL';
  if (/__create_deployment$/.test(name) && isMainDeploy(input)) return 'deploy of reviewed main';
  return null;
}
