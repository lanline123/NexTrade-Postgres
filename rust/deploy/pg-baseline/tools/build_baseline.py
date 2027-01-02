#!/usr/bin/env python3
"""仓内 PG 基线拼装器（DB1 schema 治理，我方新增）。

背景：仓库此前没有 PG 基线 DDL，新装靠生产 pg_dump（deploy/README 旧口径）。
本工具把仓内三层材料机械拼装为可独立建库的 baseline.sql + seed.sql：

  第 1 层  rust/deploy/mysql-init/00-pure.sql（MySQL 基线 322 表）
           按既定映射转 PG（口径同 migrations/001 文件头与 v6 mysql2pg 反推规则）。
  第 2 层  rust/deploy/pg/*.sql（日期增量，文件名序）
  第 3 层  rust/migrations/*.sql（编号迁移，文件名序，与代码执行器排序一致）

拼装规则：
- 结构语句（CREATE/ALTER/DROP TABLE|INDEX、COMMENT ON）进 baseline.sql；
  INSERT 进 seed.sql；UPDATE/DELETE/DO 数据订正进 seed.sql 注释段（新装可跳过）。
- 只读探针文件（*_probe.sql）不拼装，记入 manifest.excluded。
- 幂等化改写（仅为新装可重跑，不改语义）：CREATE TABLE/INDEX 补 IF NOT EXISTS，
  ADD COLUMN 补 IF NOT EXISTS，DROP INDEX/COLUMN 补 IF EXISTS。
- 引用未知表（仓内任何材料都未建表、仅生产存在的表）的结构语句不静默丢弃：
  原样注释进 baseline.sql 附录并记入 manifest.deviations，待生产对账补建表语句。
- 00-pure 的 INSERT 补显式列清单（按基线列序），避免增量加列后位置插入错位；
  字符串转义 MySQL -> PG（\\' -> ''、\\\\ -> \\）。

用法：
  python3 build_baseline.py [--repo-root <仓库根>] [--out-dir <输出目录>]
默认 repo-root = 本文件上溯 4 级（rust/deploy/pg-baseline/tools/ -> 仓库根），
默认 out-dir = rust/deploy/pg-baseline/。产出 baseline.sql / seed.sql / manifest.json。
本工具只读仓内材料、只写输出目录，绝不连库。
"""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

# ---------------------------------------------------------------- SQL 切分

def split_statements(sql: str) -> list[str]:
    """按分号切分，尊重单/双/反引号字符串、行注释、块注释、$$ 美元引用。"""
    out, buf = [], []
    i, n = 0, len(sql)
    state = None  # None | "'" | '"' | '`' | 'line' | 'block' | 'dollar'
    dollar_tag = ""
    while i < n:
        c = sql[i]
        nxt = sql[i + 1] if i + 1 < n else ""
        if state is None:
            if c == "-" and nxt == "-":
                state = "line"; buf.append(c)
            elif c == "/" and nxt == "*":
                state = "block"; buf.append(c)
            elif c in "'\"`":
                state = c; buf.append(c)
            elif c == "$":
                m = re.match(r"\$[A-Za-z_]*\$", sql[i:])
                if m:
                    state = "dollar"; dollar_tag = m.group(0)
                    buf.append(dollar_tag); i += len(dollar_tag); continue
                buf.append(c)
            elif c == ";":
                buf.append(c)
                stmt = "".join(buf).strip()
                if stmt.strip("; \n\t"):
                    out.append(stmt)
                buf = []
            else:
                buf.append(c)
        elif state == "line":
            buf.append(c)
            if c == "\n":
                state = None
        elif state == "block":
            buf.append(c)
            if c == "*" and nxt == "/":
                buf.append(nxt); i += 1; state = None
        elif state == "dollar":
            if sql.startswith(dollar_tag, i):
                buf.append(dollar_tag); i += len(dollar_tag); state = None; continue
            buf.append(c)
        else:  # 引号内
            buf.append(c)
            if c == "\\" and state == "'" and nxt:
                buf.append(nxt); i += 1
            elif c == state:
                if nxt == state:  # '' 转义
                    buf.append(nxt); i += 1
                else:
                    state = None
        i += 1
    tail = "".join(buf).strip()
    if tail.strip("; \n\t"):
        out.append(tail)
    return out


def strip_comments(stmt: str) -> str:
    """去掉行/块注释，引号内不处理（注释文本里可能含 -- 与分号）。"""
    out, i, n, state = [], 0, len(stmt), None
    while i < n:
        c, nxt = stmt[i], stmt[i + 1] if i + 1 < n else ""
        if state:
            out.append(c)
            if c == "\\" and state == "'" and nxt:
                out.append(nxt); i += 1
            elif c == state:
                if nxt == state:
                    out.append(nxt); i += 1
                else:
                    state = None
            i += 1
        elif c in "'\"`":
            state = c; out.append(c); i += 1
        elif c == "-" and nxt == "-":
            while i < n and stmt[i] != "\n":
                i += 1
        elif c == "/" and nxt == "*":
            i += 2
            while i + 1 < n and stmt[i:i + 2] != "*/":
                i += 1
            i += 2
            out.append(" ")
        else:
            out.append(c); i += 1
    return "".join(out).strip()


def split_top_level(body: str) -> list[str]:
    """CREATE TABLE 括号体内按顶层逗号切分。"""
    parts, buf, depth = [], [], 0
    i, n = 0, len(body)
    state = None
    while i < n:
        c = body[i]
        if state:
            buf.append(c)
            if c == "\\" and state == "'" and i + 1 < n:
                buf.append(body[i + 1]); i += 1
            elif c == state:
                if i + 1 < n and body[i + 1] == state:
                    buf.append(body[i + 1]); i += 1
                else:
                    state = None
        elif c in "'\"`":
            state = c; buf.append(c)
        elif c == "(":
            depth += 1; buf.append(c)
        elif c == ")":
            depth -= 1; buf.append(c)
        elif c == "," and depth == 0:
            parts.append("".join(buf).strip()); buf = []
        else:
            buf.append(c)
        i += 1
    if "".join(buf).strip():
        parts.append("".join(buf).strip())
    return parts


def unquote_mysql_string(tok: str) -> str:
    """MySQL 单引号字面量 -> Python 字符串。"""
    assert tok.startswith("'") and tok.endswith("'")
    body = tok[1:-1]
    body = body.replace("\\'", "'").replace('\\"', '"').replace("\\\\", "\\")
    body = body.replace("''", "'")
    return body


def pg_string(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def q(ident: str) -> str:
    return '"' + ident.replace('"', '""') + '"'


def index_name(table: str, key: str) -> str:
    """与 deploy/pg/2026-11-10_unique_keys.sql 同口径：idx_<表>_<原键名>。
    超 63 字符时截断+哈希后缀保唯一（PG 静默截断会让同前缀两索引撞名、
    后建者被 IF NOT EXISTS 跳过；生产是否缺失后者待对账，见 README 偏差清单）。"""
    full = f"idx_{table}_{key}"
    if len(full) <= 63:
        return full
    digest = hashlib.sha256(full.encode()).hexdigest()[:6]
    return full[:56] + "_" + digest

# ------------------------------------------------------- MySQL 基线 -> PG

TYPE_MAP = {
    "tinyint": "smallint", "smallint": "smallint", "mediumint": "integer",
    "int": "integer", "bigint": "bigint", "decimal": "numeric",
    "datetime": "timestamp(0)", "date": "date", "json": "jsonb",
    "text": "text", "tinytext": "text", "mediumtext": "text", "longtext": "text",
}
NUMERIC_TYPES = {"smallint", "integer", "bigint", "numeric"}


def convert_generated_expr(expr: str) -> str:
    """生成列表达式 MySQL -> PG：去 _utf8mb4 前缀、反引号转双引号、
    concat(a,':',b) -> (a::text || ':' || b::text)（concat 非 immutable，不可用于生成列）。"""
    expr = re.sub(r"_utf8mb4(?=')", "", expr)
    expr = expr.replace("`", '"')
    while True:
        m = re.search(r"concat\s*\(", expr, re.I)
        if not m:
            break
        start = m.end()
        depth, i = 1, start
        while i < len(expr) and depth:
            if expr[i] == "(":
                depth += 1
            elif expr[i] == ")":
                depth -= 1
            i += 1
        inner = expr[start:i - 1]
        args = split_top_level(inner)
        joined = " || ".join(
            a.strip() if a.strip().startswith("'") else f"({a.strip()})::text"
            for a in args)
        expr = expr[:m.start()] + f"({joined})" + expr[i:]
    return expr


def convert_column(line: str, stats: dict) -> tuple[str, str, str | None]:
    """返回 (列名, PG 列定义, 列注释或 None)。"""
    m = re.match(r"`(\w+)`\s+(\w+)(\(([^)]*)\))?\s*(.*)$", line, re.S)
    if not m:
        raise ValueError(f"无法解析列定义: {line[:120]}")
    name, mtype, _, targs, rest = m.groups()
    mtype = mtype.lower()
    unsigned = bool(re.search(r"\bunsigned\b", rest, re.I))
    rest = re.sub(r"\bunsigned\b", "", rest, flags=re.I)
    if mtype in ("varchar", "char"):
        pgtype = f"{mtype}({targs})"
    elif mtype == "decimal":
        pgtype = f"numeric({targs})" if targs else "numeric"
    elif mtype == "int" and unsigned:
        pgtype = "bigint"
    elif mtype == "bigint" and unsigned:
        pgtype = "numeric(20,0)"
    else:
        pgtype = TYPE_MAP[mtype]
    if unsigned:
        stats["unsigned_dropped"] += 1

    comment = None
    cm = re.search(r"COMMENT\s+('(?:[^'\\]|\\.|'')*')", rest, re.I)
    if cm:
        comment = unquote_mysql_string(cm.group(1))
        rest = rest[:cm.start()] + rest[cm.end():]
    rest = re.sub(r"CHARACTER\s+SET\s+\w+", "", rest, flags=re.I)
    rest = re.sub(r"COLLATE\s+\w+", "", rest, flags=re.I)

    generated = None
    gm = re.search(r"GENERATED\s+ALWAYS\s+AS\s+(\(.*\))\s+STORED", rest, re.I | re.S)
    if gm:
        generated = convert_generated_expr(gm.group(1))
        rest = rest[:gm.start()] + rest[gm.end():]

    auto_inc = bool(re.search(r"AUTO_INCREMENT", rest, re.I))
    rest = re.sub(r"AUTO_INCREMENT", "", rest, flags=re.I)
    if re.search(r"ON\s+UPDATE\s+CURRENT_TIMESTAMP", rest, re.I):
        stats["on_update_dropped"] += 1
        rest = re.sub(r"ON\s+UPDATE\s+CURRENT_TIMESTAMP(\(\d+\))?", "", rest, flags=re.I)

    not_null = bool(re.search(r"NOT\s+NULL", rest, re.I))
    default = None
    dm = re.search(r"DEFAULT\s+(NULL|CURRENT_TIMESTAMP(?:\(\d+\))?|'(?:[^'\\]|\\.|'')*'|[-\d.]+)",
                   rest, re.I)
    if dm:
        raw = dm.group(1)
        if raw.upper() == "NULL":
            default = None  # PG 缺省即 NULL，不写
        elif raw.upper().startswith("CURRENT_TIMESTAMP"):
            default = "CURRENT_TIMESTAMP"
        elif raw.startswith("'"):
            val = unquote_mysql_string(raw)
            base = pgtype.split("(")[0]
            if base in NUMERIC_TYPES and re.fullmatch(r"-?\d+(\.\d+)?", val):
                default = val
            else:
                default = pg_string(val)
        else:
            default = raw

    parts = [q(name), pgtype]
    if generated is not None:
        parts.append(f"GENERATED ALWAYS AS {generated} STORED")
    elif auto_inc:
        parts.append("GENERATED BY DEFAULT AS IDENTITY")
    if not_null:
        parts.append("NOT NULL")
    if default is not None and generated is None:
        parts.append(f"DEFAULT {default}")
    return name, " ".join(parts), comment


def convert_create_table(stmt: str, stats: dict):
    """MySQL CREATE TABLE -> (表名, [列名...], PG 语句列表)。"""
    m = re.match(r"CREATE\s+TABLE\s+`(\w+)`\s*\((.*)\)\s*ENGINE.*$", stmt, re.I | re.S)
    if not m:
        raise ValueError(f"无法解析 CREATE TABLE: {stmt[:120]}")
    table, body = m.groups()
    tail = stmt[m.end(2):]
    tm = re.search(r"COMMENT\s*=\s*('(?:[^'\\]|\\.|'')*')", tail, re.I)
    table_comment = unquote_mysql_string(tm.group(1)) if tm else None

    columns, col_defs, pk, indexes, comments = [], [], None, [], []
    for part in split_top_level(body):
        p = part.strip()
        if p.startswith("`"):
            name, definition, comment = convert_column(p, stats)
            columns.append(name); col_defs.append(definition)
            if comment:
                comments.append((name, comment))
        elif re.match(r"PRIMARY\s+KEY", p, re.I):
            cols = re.findall(r"`(\w+)`", p)
            pk = cols
        elif re.match(r"(UNIQUE\s+)?(KEY|INDEX)\b", p, re.I):
            unique = bool(re.match(r"UNIQUE", p, re.I))
            km = re.match(r"(?:UNIQUE\s+)?(?:KEY|INDEX)\s+`([^`]+)`\s*\((.*)\)", p, re.I | re.S)
            if not km:
                raise ValueError(f"{table}: 无法解析索引行 {p[:120]}")
            key, colspec = km.groups()
            cols = []
            for c in split_top_level(colspec):
                cm2 = re.match(r"`(\w+)`(?:\((\d+)\))?\s*(DESC|ASC)?", c.strip(), re.I)
                if not cm2:
                    raise ValueError(f"{table}: 无法解析索引列 {c}")
                col, prefix, direction = cm2.groups()
                if prefix:
                    stats["index_prefix_dropped"] += 1
                    stats.setdefault("index_prefix_notes", []).append(
                        f"{table}.{key}({col}({prefix})) 前缀长度在 PG 丢弃，整列入索引")
                cols.append(q(col) + (" DESC" if direction and direction.upper() == "DESC" else ""))
            indexes.append((key, unique, cols))
        else:
            raise ValueError(f"{table}: 未识别的表内定义 {p[:120]}")

    lines = [f"CREATE TABLE IF NOT EXISTS {q(table)} ("]
    defs = list(col_defs)
    if pk:
        defs.append("PRIMARY KEY (" + ", ".join(q(c) for c in pk) + ")")
    lines.append(",\n".join("    " + d for d in defs))
    lines.append(");")
    stmts = ["\n".join(lines)]
    for key, unique, cols in indexes:
        if len(f"idx_{table}_{key}") > 63:
            stats.setdefault("index_name_truncated", []).append(
                f"{table}.{key} 索引名超 63 字符，拼装版加哈希后缀；"
                "生产转换若被 PG 静默截断，同前缀索引可能只剩一个，待对账")
        stmts.append(
            f"CREATE {'UNIQUE ' if unique else ''}INDEX IF NOT EXISTS "
            f"{q(index_name(table, key))} ON {q(table)} ({', '.join(cols)});")
    if table_comment:
        stmts.append(f"COMMENT ON TABLE {q(table)} IS {pg_string(table_comment)};")
    for col, comment in comments:
        stmts.append(f"COMMENT ON COLUMN {q(table)}.{q(col)} IS {pg_string(comment)};")
    return table, columns, stmts


def convert_seed_insert(stmt: str, table_columns: dict) -> str:
    """00-pure INSERT（MySQL）-> PG：补列清单、转义转换。"""
    m = re.match(r"INSERT\s+INTO\s+`(\w+)`\s*(\([^)]*\))?\s*VALUES\s*(.*)$", stmt, re.I | re.S)
    if not m:
        raise ValueError(f"无法解析种子 INSERT: {stmt[:120]}")
    table, collist, values = m.groups()
    if not collist:
        cols = table_columns[table]
        collist = "(" + ", ".join(q(c) for c in cols) + ")"
    else:
        collist = "(" + ", ".join(q(c) for c in re.findall(r"`(\w+ )`|`(\w+)`", collist)
                                  for c in [next(x for x in c if x)]) + ")"
    # 字符串字面量转义：逐个处理单引号串
    out, i = [], 0
    while i < len(values):
        if values[i] == "'":
            j = i + 1
            while j < len(values):
                if values[j] == "\\":
                    j += 2; continue
                if values[j] == "'":
                    if j + 1 < len(values) and values[j + 1] == "'":
                        j += 2; continue
                    break
                j += 1
            out.append(pg_string(unquote_mysql_string(values[i:j + 1])))
            i = j + 1
        else:
            out.append(values[i]); i += 1
    body = "".join(out).strip().rstrip(";")
    return f"INSERT INTO {q(table)} {collist} VALUES {body};"

# ------------------------------------------------------- 增量语句分类/改写

STRUCT_RE = re.compile(
    r"^(CREATE\s+(UNIQUE\s+)?(TABLE|INDEX)|ALTER\s+TABLE|DROP\s+(TABLE|INDEX)|"
    r"COMMENT\s+ON|CREATE\s+EXTENSION|CREATE\s+OR\s+REPLACE\s+(VIEW|FUNCTION)\b|(CREATE|DROP)\s+TRIGGER\b)", re.I)
DATA_RE = re.compile(r"^(INSERT\s+INTO|UPDATE|DELETE\s+FROM|DO\b)", re.I)
SKIP_RE = re.compile(r"^(BEGIN|COMMIT|SET\b|SELECT|\\echo|\\set)", re.I)


def stmt_target(clean: str) -> str | None:
    m = re.search(
        r"(?:ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?|CREATE\s+(?:UNIQUE\s+)?INDEX\s+"
        r"(?:IF\s+NOT\s+EXISTS\s+)?\S+\s+ON\s+|DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?|"
        r"COMMENT\s+ON\s+(?:TABLE|COLUMN)\s+|INSERT\s+INTO\s+|UPDATE\s+|DELETE\s+FROM\s+)"
        r"(?:ONLY\s+)?(?:public\.)?\"?(\w+)\"?", clean, re.I)
    return m.group(1) if m else None


def created_table(clean: str) -> str | None:
    m = re.match(r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?\"?(\w+)\"?",
                 clean, re.I)
    return m.group(1) if m else None


def parse_pg_create_columns(clean: str) -> list[str]:
    """增量 CREATE TABLE 的列名清单（供未知列 ALTER 判定）。"""
    m = re.search(r"\((.*)\)\s*;?\s*$", clean, re.S)
    if not m:
        return []
    cols = []
    for part in split_top_level(m.group(1)):
        p = part.strip()
        if re.match(r"(PRIMARY|UNIQUE|KEY|INDEX|CONSTRAINT|CHECK|FOREIGN)\b", p, re.I):
            continue
        cm = re.match(r'"?(\w+)"?\s+\w', p)
        if cm:
            cols.append(cm.group(1))
    return cols


def idempotent_rewrite(stmt: str) -> str:
    s = stmt
    # 基线整份在单事务内执行，CONCURRENTLY 不可入事务：剥离（新装空表无锁表问题）
    s = re.sub(r"(INDEX\s+)CONCURRENTLY\s+", r"\1", s, flags=re.I)
    s = re.sub(r"CREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS)", "CREATE TABLE IF NOT EXISTS ",
               s, flags=re.I)
    s = re.sub(r"CREATE\s+(UNIQUE\s+)?INDEX\s+(?!IF\s+NOT\s+EXISTS)",
               lambda m: f"CREATE {m.group(1) or ''}INDEX IF NOT EXISTS ", s, flags=re.I)
    s = re.sub(r"ADD\s+COLUMN\s+(?!IF\s+NOT\s+EXISTS)", "ADD COLUMN IF NOT EXISTS ",
               s, flags=re.I)
    s = re.sub(r"DROP\s+INDEX\s+(?!IF\s+EXISTS)", "DROP INDEX IF EXISTS ", s, flags=re.I)
    s = re.sub(r"DROP\s+COLUMN\s+(?!IF\s+EXISTS)", "DROP COLUMN IF EXISTS ", s, flags=re.I)
    return s

# ---------------------------------------------------------------- 主流程

def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--repo-root", default=str(Path(__file__).resolve().parents[4]))
    ap.add_argument("--out-dir", default=str(Path(__file__).resolve().parents[1]))
    args = ap.parse_args()
    repo, out = Path(args.repo_root), Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)

    stats = {"unsigned_dropped": 0, "on_update_dropped": 0, "index_prefix_dropped": 0}
    manifest = {"sources": [], "excluded": [], "deviations": [], "counts": {}}
    baseline_parts: list[str] = []
    seed_parts: list[str] = []
    fixup_parts: list[str] = []  # 数据订正（注释段）
    appendix: list[str] = []     # 未知表语句（注释附录）
    known_tables: set[str] = set()
    table_columns: dict[str, list[str]] = {}
    dup_definitions: dict[str, list[str]] = {}

    # ---- 第 1 层：MySQL 基线
    pure = repo / "rust/deploy/mysql-init/00-pure.sql"
    sql = pure.read_text(encoding="utf-8", errors="replace")
    n_tables = n_seeds = 0
    baseline_parts.append(
        "-- ============================================================\n"
        "-- 第 1 层：基线 322 表（rust/deploy/mysql-init/00-pure.sql 机械转 PG）\n"
        "-- 映射：tinyint->smallint / mediumint->integer / int unsigned->bigint /\n"
        "-- decimal->numeric / datetime->timestamp(0) / json->jsonb /\n"
        "-- AUTO_INCREMENT->GENERATED BY DEFAULT AS IDENTITY / 内联 KEY->独立索引\n"
        "-- （idx_<表>_<原键名>）/ COMMENT->COMMENT ON。unsigned 与 ON UPDATE 丢弃。\n"
        "-- ============================================================")
    for stmt in split_statements(sql):
        clean = strip_comments(stmt)
        if re.match(r"CREATE\s+TABLE", clean, re.I):
            table, columns, stmts = convert_create_table(clean, stats)
            known_tables.add(table)
            table_columns[table] = columns
            dup_definitions.setdefault(table, []).append("mysql-init/00-pure.sql")
            baseline_parts.extend(stmts)
            n_tables += 1
        elif re.match(r"INSERT\s+INTO", clean, re.I):
            seed_parts.append(convert_seed_insert(clean, table_columns))
            n_seeds += 1
    manifest["sources"].append({"file": "rust/deploy/mysql-init/00-pure.sql",
                                "tables": n_tables, "seed_inserts": n_seeds})
    manifest["counts"]["layer1_tables"] = n_tables

    # ---- 第 2/3 层：增量。两轨互有跨轨引用（deploy/pg 改 migrations 建的
    # pos_table、migrations 改 deploy/pg 建的 proxy_order_ext 等），故分两阶段：
    # 阶段 A 全部 CREATE TABLE，阶段 B 其余结构语句；阶段内 deploy/pg 在前、
    # migrations 在后，各自文件名序。重复定义靠 IF NOT EXISTS 先到为准，
    # 全部定义来源记入 manifest.duplicate_table_definitions 待对账。
    layers = [("rust/deploy/pg 日期增量", repo / "rust/deploy/pg"),
              ("rust/migrations 编号迁移", repo / "rust/migrations")]
    create_parts: list[str] = []
    alter_parts: list[str] = []
    # 预扫描全部建表名与列名，未知表/列判定以全仓材料为准
    all_created: set[str] = set()
    for _, directory in layers:
        for path in sorted(directory.glob("*.sql")):
            if path.name.endswith("_probe.sql"):
                continue
            for stmt in split_statements(path.read_text(encoding="utf-8", errors="replace")):
                clean = strip_comments(stmt)
                t = created_table(clean)
                if t:
                    all_created.add(t)
                    table_columns.setdefault(t, parse_pg_create_columns(clean))
    for title, directory in layers:
        seed_parts.append(f"-- ===== {title}：种子 INSERT =====")
        for path in sorted(directory.glob("*.sql")):
            rel = path.relative_to(repo).as_posix()
            if path.name.endswith("_probe.sql"):
                manifest["excluded"].append({"file": rel, "reason": "只读探针，不拼装"})
                continue
            text = path.read_text(encoding="utf-8", errors="replace")
            counts = {"structure": 0, "seed": 0, "fixup": 0, "skipped": 0, "appendix": 0}
            for stmt in split_statements(text):
                clean = strip_comments(stmt)
                if not clean or SKIP_RE.match(clean):
                    counts["skipped"] += 1
                    continue
                if STRUCT_RE.match(clean):
                    new_table = created_table(clean)
                    target = new_table or stmt_target(clean)
                    if (target and target not in known_tables
                            and target not in all_created and not new_table):
                        appendix.append(f"-- 来源 {rel}（目标表 {target} 仓内未建表，待对账）")
                        appendix.extend("-- " + ln for ln in stmt.splitlines())
                        counts["appendix"] += 1
                        manifest["deviations"].append({
                            "kind": "unknown_table_statement", "file": rel,
                            "table": target, "statement": clean[:160]})
                        continue
                    # ALTER 指向仓内不存在的列（如 product_sku.sku_weight，
                    # 生产有、基线无）：进附录待对账，不让基线建库中途报错
                    if target and not new_table and target in table_columns:
                        touched = re.findall(
                            r"(?:ALTER|DROP)\s+COLUMN\s+(?:IF\s+EXISTS\s+)?\"?(\w+)\"?",
                            clean, re.I)
                        unknown_cols = [c for c in touched
                                        if c not in table_columns[target]]
                        if unknown_cols:
                            appendix.append(
                                f"-- 来源 {rel}（{target} 列 {','.join(unknown_cols)} "
                                "仓内不存在，待对账）")
                            appendix.extend("-- " + ln for ln in stmt.splitlines())
                            counts["appendix"] += 1
                            manifest["deviations"].append({
                                "kind": "unknown_column_statement", "file": rel,
                                "table": target, "columns": unknown_cols,
                                "statement": clean[:160]})
                            continue
                        for c in re.findall(
                                r"ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?\"?(\w+)\"?",
                                clean, re.I):
                            if c not in table_columns[target]:
                                table_columns[target].append(c)
                    rewritten = idempotent_rewrite(stmt.rstrip().rstrip(";") + ";")
                    if new_table:
                        dup_definitions.setdefault(new_table, []).append(rel)
                        known_tables.add(new_table)
                        create_parts.append(f"-- 来源：{rel}\n{rewritten}")
                    else:
                        alter_parts.append(f"-- 来源：{rel}\n{rewritten}")
                    counts["structure"] += 1
                elif DATA_RE.match(clean):
                    if re.match(r"INSERT\s+INTO", clean, re.I):
                        seed_parts.append(f"-- 来源：{rel}")
                        seed_parts.append(stmt.rstrip().rstrip(";") + ";")
                        counts["seed"] += 1
                    else:
                        fixup_parts.append(f"-- 来源：{rel}（存量数据订正，新装可跳过）")
                        fixup_parts.extend("-- " + ln for ln in stmt.splitlines())
                        counts["fixup"] += 1
                else:
                    manifest["deviations"].append({
                        "kind": "unclassified_statement", "file": rel,
                        "statement": clean[:160]})
                    appendix.append(f"-- 来源 {rel}（未分类语句，待人工确认）")
                    appendix.extend("-- " + ln for ln in stmt.splitlines())
                    counts["appendix"] += 1
            manifest["sources"].append({"file": rel, **counts})

    baseline_parts.append(
        "-- ============================================================\n"
        "-- 第 2 层 A：增量建表（deploy/pg + migrations 全部 CREATE TABLE）\n"
        "-- ============================================================")
    baseline_parts.extend(create_parts)
    baseline_parts.append(
        "-- ============================================================\n"
        "-- 第 2 层 B：增量结构变更（ALTER/INDEX/COMMENT，deploy/pg 在前）\n"
        "-- ============================================================")
    baseline_parts.extend(alter_parts)

    dup = {t: srcs for t, srcs in dup_definitions.items() if len(srcs) > 1}
    manifest["duplicate_table_definitions"] = dup
    manifest["counts"].update({
        "known_tables_total": len(known_tables),
        "duplicate_definitions": len(dup),
        **{k: v for k, v in stats.items() if isinstance(v, int)},
    })
    if stats.get("index_prefix_notes"):
        manifest["deviations"].extend(
            {"kind": "index_prefix_dropped", "note": n}
            for n in stats["index_prefix_notes"])
    if stats.get("index_name_truncated"):
        manifest["deviations"].extend(
            {"kind": "index_name_truncated", "note": n}
            for n in stats["index_name_truncated"])

    header = (
        "-- ============================================================\n"
        "-- NexTrade PostgreSQL 基线 DDL（仓内拼装版，DB1 schema 治理）\n"
        "--\n"
        "-- 由 tools/build_baseline.py 从仓内三层材料机械拼装，勿手工编辑：\n"
        "-- 改结构请写新迁移（rust/migrations 编号单轨，见该目录 README），\n"
        "-- 再重跑拼装器刷新本文件。\n"
        "--\n"
        "-- 用法（全新空库）：psql -v ON_ERROR_STOP=1 -f baseline.sql\n"
        "--                   psql -v ON_ERROR_STOP=1 -f seed.sql\n"
        "-- 本文件幂等化改写（IF NOT EXISTS 等）只为新装可重跑；\n"
        "-- 对存量生产库不要整份执行——生产对账走 tools/schema_diff.py。\n"
        "--\n"
        "-- ⚠️ 与生产已知偏差见同目录 README.md「已知偏差清单」与 manifest.json：\n"
        "-- 仓内未建表的生产表、未执行增量、双轨重复定义等均未在此静默处理。\n"
        "-- ============================================================\n"
        "BEGIN;\n")
    appendix_text = ""
    if appendix:
        appendix_text = (
            "\n-- ============================================================\n"
            "-- 附录：引用仓内未建表/未分类语句（已注释，不执行；待生产对账处置）\n"
            "-- ============================================================\n"
            + "\n".join(appendix) + "\n")
    baseline_sql = header + "\n\n".join(baseline_parts) + appendix_text + "\nCOMMIT;\n"

    # 残留 MySQL 方言扫描（注释外）
    code = re.sub(r"--[^\n]*", "", baseline_sql)
    leftovers = {tok: len(re.findall(tok, code, re.I)) for tok in
                 [r"`", r"AUTO_INCREMENT", r"ENGINE\s*=", r"\bunsigned\b",
                  r"\btinyint\b", r"\bmediumint\b", r"CHARACTER\s+SET"]}
    leftovers = {k: v for k, v in leftovers.items() if v}
    if leftovers:
        print(f"错误：baseline.sql 残留 MySQL 方言 {leftovers}", file=sys.stderr)
        return 1
    manifest["counts"]["baseline_statements"] = len(split_statements(baseline_sql))

    seed_sql = (
        "-- ============================================================\n"
        "-- NexTrade 种子数据（与 baseline.sql 分离；新装在 baseline 后执行）\n"
        "-- 来源：00-pure.sql 内嵌 INSERT（已补列清单）+ 增量文件 INSERT。\n"
        "-- 注意：种子含初始管理员/配置/地区等，执行前核对环境；\n"
        "-- 文件尾「存量数据订正」段为注释状态，新装不要启用。\n"
        "-- ============================================================\n"
        "BEGIN;\n\n" + "\n\n".join(seed_parts) +
        "\n\n-- ============================================================\n"
        "-- 存量数据订正（注释段：仅存量库按原文件说明人工执行，新装跳过）\n"
        "-- ============================================================\n"
        + "\n".join(fixup_parts) + "\n\nCOMMIT;\n")

    (out / "baseline.sql").write_text(baseline_sql, encoding="utf-8")
    (out / "seed.sql").write_text(seed_sql, encoding="utf-8")
    manifest["outputs"] = {
        name: {"bytes": len(text.encode()), "sha256": hashlib.sha256(text.encode()).hexdigest()}
        for name, text in [("baseline.sql", baseline_sql), ("seed.sql", seed_sql)]}
    (out / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest["counts"], ensure_ascii=False))
    print(f"重复定义表 {len(dup)}：{sorted(dup)}")
    print(f"偏差条目 {len(manifest['deviations'])}，排除文件 {len(manifest['excluded'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
