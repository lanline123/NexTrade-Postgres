#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""NexTrade PostgreSQL schema 对账工具（纯 Python3 标准库，不连数据库）。

用途
----
把两份 PG DDL 文本解析成模型后比对，输出差异清单。典型用法是拿
仓内基线（baseline.sql，含按序拼装的 migrations/deploy/pg 增量语句）
与生产库 ``pg_dump --schema-only`` 输出对账：

    # 1) 服务器恢复后导出生产结构（只导结构，不导数据；去掉 owner/权限噪声）
    pg_dump --schema-only --no-owner --no-privileges \\
        -h <host> -p <port> -U <user> -d <dbname> -f prod-schema.sql

    # 2) 对账：A = 仓内基线(+增量拼装)，B = 生产 pg_dump
    python3 schema_diff.py baseline.sql prod-schema.sql
    python3 schema_diff.py baseline.sql prod-schema.sql --out diff.md
    python3 schema_diff.py baseline.sql prod-schema.sql --json
    python3 schema_diff.py baseline.sql prod-schema.sql --with-comments

退出码
------
0 = 无差异（仅有 info 提示，如索引改名、serial/identity 形态标注，也算 0）
1 = 有差异
2 = 解析 / 用法错误（文件不存在、DDL 语法无法解析、参数错误）

能处理的两类输入形态
--------------------
* pg_dump 形态：``CREATE TABLE public."order" (...)``（列含类型 /
  DEFAULT / NOT NULL / GENERATED ... AS IDENTITY）、
  ``ALTER TABLE ONLY public.x ADD CONSTRAINT x_pkey PRIMARY KEY (...)``、
  UNIQUE / CHECK / FOREIGN KEY 约束、``CREATE [UNIQUE] INDEX ... USING
  btree (...) [WHERE ...]``、``ALTER COLUMN c SET DEFAULT nextval(...)``、
  CREATE SEQUENCE / OWNED BY（序列名差异归一忽略，identity/serial 形态
  以 info 标注）、COMMENT ON（默认忽略，--with-comments 才比对）。
* 仓内 baseline.sql 形态：``CREATE TABLE "x" (..., PRIMARY KEY (...))``、
  独立 ``CREATE [UNIQUE] INDEX IF NOT EXISTS ...``，以及增量语句按序
  应用到模型：CREATE / ALTER / DROP TABLE、ADD / DROP / ALTER COLUMN
  （含 TYPE / SET|DROP NOT NULL / SET|DROP DEFAULT / identity 增删）、
  CREATE / DROP INDEX、ADD / DROP CONSTRAINT、表/列 RENAME。

比对四类：表、列（缺失/多余/类型/可空/默认值，默认值归一：去 ::type
强转、去冗余括号、nextval 序列名归一为 <seq>）、索引（按 表+唯一性+
列序+方法+WHERE 谓词 匹配，改名只报 info）、约束（PK 列集、
UNIQUE/CHECK/FK 按定义归一比对，改名只报 info；唯一约束与等价唯一
索引跨形态匹配只报 info）。

类型归一：int/integer/int4、bigint/int8、smallint/int2、decimal/numeric、
varchar(n)/character varying(n)、timestamp(0)/timestamp without time zone、
bool/boolean、serial/bigserial/smallserial 与 identity 归一并标注形态。

已知解析边界（处理不了的形态会在报告「解析警告」里列出，不静默吞掉）：
视图/函数/触发器/类型/域/策略等非表对象不建模不比对；分区表只比对
父表列定义（PARTITION BY 子句忽略）；DO $$...$$ 块内的动态 DDL 不解析；
表达式只做文本归一（去强转/括号/大小写/空白），不做语义等价证明
（如 a+b 与 b+a 视为不同）；列 COLLATE、约束 DEFERRABLE/NOT VALID
状态不比对。
"""

import argparse
import json
import re
import sys
from dataclasses import dataclass, field


class ParseError(Exception):
    """DDL 语法无法解析（退出码 2）。"""


# ---------------------------------------------------------------------------
# 模型
# ---------------------------------------------------------------------------

@dataclass
class Column:
    name: str
    type: str                      # 归一后的类型，如 integer / varchar(64)
    nullable: bool = True
    default: object = None         # 归一后的默认值表达式字符串，None = 无默认
    form: object = None            # None / 'serial' / 'identity'（自增形态标注）


@dataclass
class Constraint:
    kind: str                      # primary_key / unique / check / foreign_key / exclude
    name: object = None
    columns: tuple = ()
    definition: str = ""           # 归一定义（check 表达式 / fk 目标与动作等）
    ref_table: object = None
    ref_columns: tuple = ()


@dataclass
class Index:
    name: object
    table: str
    unique: bool
    method: str
    columns: tuple                 # 归一后的列/表达式项（有序）
    where: object = None           # 归一后的 WHERE 谓词
    include: tuple = ()

    def key(self):
        return (self.table, self.unique, self.columns, self.method,
                self.where, self.include)


@dataclass
class Table:
    name: str
    columns: dict = field(default_factory=dict)       # name -> Column（有序）
    constraints: list = field(default_factory=list)   # list[Constraint]

    def primary_key(self):
        for c in self.constraints:
            if c.kind == "primary_key":
                return c
        return None


@dataclass
class Schema:
    tables: dict = field(default_factory=dict)        # name -> Table
    indexes: list = field(default_factory=list)       # list[Index]
    sequences: set = field(default_factory=set)
    comments: dict = field(default_factory=dict)      # target -> text/None
    warnings: list = field(default_factory=list)      # 未建模/未识别语句说明


# ---------------------------------------------------------------------------
# 低层扫描：分句、括号、顶层切分
# ---------------------------------------------------------------------------

def split_statements(text):
    """按顶层分号切分 SQL，尊重单/双引号、行/块注释与 dollar quoting。

    注释在此剥离（字符串内的注释符不动）。psql 元命令（行首反斜杠，
    如新版 pg_dump 的 \\restrict）整行丢弃。
    """
    stmts = []
    buf = []
    i, n = 0, len(text)
    at_line_start = True
    while i < n:
        ch = text[i]
        # psql 元命令：行首反斜杠整行跳过
        if at_line_start and ch == "\\":
            while i < n and text[i] != "\n":
                i += 1
            continue
        if ch == "\n":
            at_line_start = True
            buf.append(ch)
            i += 1
            continue
        if ch not in " \t\r":
            at_line_start = False
        # 行注释
        if text.startswith("--", i):
            while i < n and text[i] != "\n":
                i += 1
            buf.append(" ")
            continue
        # 块注释（PG 支持嵌套）
        if text.startswith("/*", i):
            depth = 1
            i += 2
            while i < n and depth:
                if text.startswith("/*", i):
                    depth += 1
                    i += 2
                elif text.startswith("*/", i):
                    depth -= 1
                    i += 2
                else:
                    i += 1
            buf.append(" ")
            continue
        # 单引号字符串（'' 转义；E'...' 反斜杠转义）
        if ch == "'":
            is_e = bool(buf) and buf[-1] in "eE" and (
                len(buf) < 2 or not (buf[-2].isalnum() or buf[-2] == "_"))
            j = i + 1
            while j < n:
                if is_e and text[j] == "\\":
                    j += 2
                    continue
                if text[j] == "'":
                    if j + 1 < n and text[j + 1] == "'":
                        j += 2
                        continue
                    j += 1
                    break
                j += 1
            buf.append(text[i:j])
            i = j
            continue
        # 双引号标识符
        if ch == '"':
            j = i + 1
            while j < n:
                if text[j] == '"':
                    if j + 1 < n and text[j + 1] == '"':
                        j += 2
                        continue
                    j += 1
                    break
                j += 1
            buf.append(text[i:j])
            i = j
            continue
        # dollar quoting $tag$ ... $tag$（tag 不以数字开头，区别于 $1 参数）
        if ch == "$":
            m = re.match(r"\$([A-Za-z_][A-Za-z0-9_]*)?\$", text[i:])
            if m:
                tag = m.group(0)
                end = text.find(tag, i + len(tag))
                if end == -1:
                    raise ParseError("未闭合的 dollar quoting: %s..." % tag)
                buf.append(text[i:end + len(tag)])
                i = end + len(tag)
                continue
        if ch == ";":
            stmt = "".join(buf).strip()
            if stmt:
                stmts.append(stmt)
            buf = []
            i += 1
            continue
        buf.append(ch)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        stmts.append(tail)
    return stmts


def _scan_string(s, i):
    """s[i] == 单引号时返回字符串结束位置（不含尾引号之后一位）。"""
    n = len(s)
    j = i + 1
    while j < n:
        if s[j] == "'":
            if j + 1 < n and s[j + 1] == "'":
                j += 2
                continue
            return j + 1
        j += 1
    return n


def split_top_level(s, sep=","):
    """按顶层 sep 切分，尊重括号与引号。"""
    parts, buf = [], []
    depth, i, n = 0, 0, len(s)
    while i < n:
        ch = s[i]
        if ch == "'":
            j = _scan_string(s, i)
            buf.append(s[i:j])
            i = j
            continue
        if ch == '"':
            j = i + 1
            while j < n:
                if s[j] == '"':
                    if j + 1 < n and s[j + 1] == '"':
                        j += 2
                        continue
                    j += 1
                    break
                j += 1
            buf.append(s[i:j])
            i = j
            continue
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth -= 1
        if ch == sep and depth == 0:
            parts.append("".join(buf))
            buf = []
        else:
            buf.append(ch)
        i += 1
    parts.append("".join(buf))
    return [p.strip() for p in parts if p.strip() != ""]


def find_matching_paren(s, start):
    """s[start] == '(' 时返回匹配的 ')' 下标。"""
    depth, i, n = 0, start, len(s)
    while i < n:
        ch = s[i]
        if ch == "'":
            i = _scan_string(s, i)
            continue
        if ch == '"':
            j = i + 1
            while j < n and s[j] != '"':
                j += 1
            i = j + 1
            continue
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                return i
        i += 1
    raise ParseError("括号不匹配: %s" % s[start:start + 80])


def strip_outer_parens(s):
    s = s.strip()
    while len(s) >= 2 and s[0] == "(" and s[-1] == ")":
        try:
            if find_matching_paren(s, 0) != len(s) - 1:
                break
        except ParseError:
            break
        s = s[1:-1].strip()
    return s


_IDENT_RE = re.compile(r'"((?:[^"]|"")*)"|([A-Za-z_][A-Za-z0-9_$]*)')


def parse_qualified_name(s, pos=0):
    """解析 [schema.]name，返回 (归一名, 新位置)。归一：去引号、去 schema、小写。

    public/pg_catalog 前缀一律去掉；其它 schema 也去掉只留表名——本工具
    按单 schema（public）对账，跨 schema 同名表不在支持范围内。
    """
    m = _IDENT_RE.match(s, pos)
    if not m:
        raise ParseError("期望标识符，实际: %r" % s[pos:pos + 40])
    name = (m.group(1).replace('""', '"') if m.group(1) is not None
            else m.group(2))
    end = m.end()
    # schema.name 形式
    m2 = re.match(r"\s*\.\s*", s[end:])
    if m2:
        m3 = _IDENT_RE.match(s, end + m2.end())
        if m3:
            name = (m3.group(1).replace('""', '"')
                    if m3.group(1) is not None else m3.group(2))
            end = m3.end()
    return name.lower(), end


def unquote_ident(token):
    token = token.strip()
    if len(token) >= 2 and token[0] == '"' and token[-1] == '"':
        return token[1:-1].replace('""', '"').lower()
    return token.lower()


# ---------------------------------------------------------------------------
# 表达式 / 默认值归一
# ---------------------------------------------------------------------------

# ::type 强转：类型可带 schema、(args)、[]、多词（timestamp without time zone 等）
_CAST_RE = re.compile(
    r"::\s*(?:\"[^\"]+\"|[A-Za-z_][\w$]*)"
    r"(?:\s*\.\s*(?:\"[^\"]+\"|[A-Za-z_][\w$]*))?"
    r"(?:\s+(?:varying|precision))?"
    r"(?:\s*\(\s*[\d\s,]+\))?"
    r"(?:\s+(?:without|with)\s+time\s+zone)?"
    r"(?:\s*\[\s*\])*",
    re.IGNORECASE)


def _map_outside_strings(s, fn):
    """对单引号字符串之外的部分逐段套用 fn，字符串原样保留。"""
    out, i, n = [], 0, len(s)
    while i < n:
        if s[i] == "'":
            j = _scan_string(s, i)
            out.append(s[i:j])
            i = j
        else:
            j = s.find("'", i)
            if j == -1:
                j = n
            out.append(fn(s[i:j]))
            i = j
    return "".join(out)


def normalize_expr(expr):
    """表达式文本归一：去强转/冗余括号/引号标识符/大小写/空白差异。

    nextval('任意序列名'::regclass) 归一为 nextval(<seq>)，序列名差异
    不算差异。current_timestamp 与 now() 视为等价。数字字面量做
    尾零归一（0.00 -> 0、1.50 -> 1.5）。
    """
    if expr is None:
        return None
    s = expr.strip()
    # nextval('seq') / nextval('public.seq'::regclass) -> nextval(<seq>)
    s = re.sub(r"nextval\s*\(\s*'[^']*'\s*(?:::[\w\s]+)?\)",
               "nextval(<seq>)", s, flags=re.IGNORECASE)
    # 去掉字符串外的 ::type 强转
    s = _map_outside_strings(s, lambda t: _CAST_RE.sub("", t))

    def _norm_seg(t):
        t = t.lower()
        # 双引号标识符去引号
        t = re.sub(r'"((?:[^"]|"")*)"',
                   lambda m: m.group(1).replace('""', '"'), t)
        # 去 public./pg_catalog. 前缀（函数与表限定）
        t = re.sub(r"\b(?:public|pg_catalog)\.", "", t)
        t = re.sub(r"\bcurrent_timestamp\b", "now()", t)
        t = re.sub(r"\btransaction_timestamp\s*\(\s*\)", "now()", t)
        # 空白与标点间距归一
        t = re.sub(r"\s+", " ", t)
        t = re.sub(r"\s*([(),])\s*", r"\1", t)
        t = re.sub(r"\(\s+", "(", t)
        t = re.sub(r"\s+\)", ")", t)
        # 运算符间距归一：price >= 0 与 price>=0 等价
        t = re.sub(r"\s*(>=|<=|<>|!=|\|\||=|>|<|\+|-|\*|/|%)\s*",
                   r"\1", t)
        # 冗余括号：((x)) -> (x)；(col)/(0) -> col/0（pg_dump CHECK 形态）
        for _ in range(10):
            t2 = re.sub(r"\(\(([^()]*)\)\)", r"(\1)", t)
            t2 = re.sub(r"\(([a-z_][\w$]*|\d+(?:\.\d+)?)\)", r"\1", t2)
            if t2 == t:
                break
            t = t2
        return t

    s = _map_outside_strings(s, _norm_seg).strip()
    s = strip_outer_parens(s)
    # 纯数字字面量尾零归一
    if re.fullmatch(r"[+-]?\d+\.\d+", s):
        s = s.rstrip("0").rstrip(".")
        if s in ("", "+", "-"):
            s = "0"
    if s in ("null", ""):
        return None
    return s


def normalize_default(expr, col_type=None):
    """默认值归一，在 normalize_expr 之上按列类型做字面量等价。"""
    s = normalize_expr(expr)
    if s is None:
        return None
    if col_type == "boolean":
        if s in ("0", "'0'", "'false'", "'f'", "'no'"):
            return "false"
        if s in ("1", "'1'", "'true'", "'t'", "'yes'"):
            return "true"
    if col_type and (col_type in ("integer", "bigint", "smallint")
                     or col_type.startswith("numeric")):
        m = re.fullmatch(r"'([+-]?\d+(?:\.\d+)?)'", s)
        if m:
            return normalize_expr(m.group(1))
    return s


# ---------------------------------------------------------------------------
# 类型归一
# ---------------------------------------------------------------------------

_TYPE_ALIASES = {
    "int": "integer", "integer": "integer", "int4": "integer",
    "bigint": "bigint", "int8": "bigint",
    "smallint": "smallint", "int2": "smallint",
    "decimal": "numeric", "numeric": "numeric",
    "bool": "boolean", "boolean": "boolean",
    "real": "real", "float4": "real",
    "float8": "double precision",
    "varchar": "varchar", "character varying": "varchar",
    "char": "char", "character": "char", "bpchar": "char",
    "timestamptz": "timestamptz",
    "timestamp with time zone": "timestamptz",
    "timestamp without time zone": "timestamp",
    "timestamp": "timestamp",
    "timetz": "timetz", "time with time zone": "timetz",
    "time without time zone": "time", "time": "time",
    "serial": "integer", "serial4": "integer",
    "bigserial": "bigint", "serial8": "bigint",
    "smallserial": "smallint", "serial2": "smallint",
}
_SERIAL_TYPES = {"serial", "serial4", "bigserial", "serial8",
                 "smallserial", "serial2"}


def normalize_type(raw):
    """归一类型名，返回 (归一类型, form)；form='serial' 表示 serial 形态。

    timestamp(0) / timestamp(6) / timestamp / timestamp without time zone
    统一为 timestamp（仓内基线由 MySQL 机械转换常带 (0)，pg_dump 输出
    无精度写法，两者按同一类型对账）；其它精度保留，如 timestamp(3)。
    """
    s = re.sub(r"\s+", " ", raw.strip().lower())
    s = re.sub(r"^(?:public|pg_catalog)\.", "", s)
    # 数组后缀
    array_suffix = ""
    m = re.search(r"((?:\s*\[\s*\d*\s*\])+)$", s)
    if m:
        array_suffix = "[]" * m.group(1).count("[")
        s = s[:m.start()].strip()
    elif s.endswith(" array"):
        array_suffix = "[]"
        s = s[:-len(" array")].strip()
    # 类型参数 (n) / (p,s)
    args = None
    m = re.search(r"\(\s*([\d\s,]+)\)\s*$", s)
    if m:
        args = re.sub(r"\s+", "", m.group(1))
        s = s[:m.start()].strip()
    # timestamp(3) without time zone：参数在中间
    m = re.match(r"^(timestamp|time)\s*\(\s*(\d+)\s*\)\s+"
                 r"(without|with)\s+time\s+zone$", s)
    if m:
        s = "%s %s time zone" % (m.group(1), m.group(3))
        args = m.group(2)
    form = "serial" if s in _SERIAL_TYPES else None
    if s == "float":   # float 无精度 = double precision；float(p) 按 p 分档
        base = "real" if (args and int(args) <= 24) else "double precision"
        return base + array_suffix, form
    base = _TYPE_ALIASES.get(s, s)
    if base in ("timestamp", "timestamptz", "time", "timetz"):
        if args in (None, "0", "6"):
            return base + array_suffix, form
        return "%s(%s)%s" % (base, args, array_suffix), form
    if base == "char":
        return "char(%s)%s" % (args or "1", array_suffix), form
    if args is not None:
        return "%s(%s)%s" % (base, args, array_suffix), form
    return base + array_suffix, form


# 类型短语匹配（列定义开头）：多词类型优先
_TYPE_PHRASE_RE = re.compile(
    r"""(?ix)
    (?:
        timestamp(?:\s*\(\s*\d+\s*\))?(?:\s+(?:without|with)\s+time\s+zone)?
        (?![A-Za-z0-9_$])
      | time(?:\s*\(\s*\d+\s*\))?(?:\s+(?:without|with)\s+time\s+zone)?
        (?![A-Za-z0-9_$])
      | double\s+precision
      | character\s+varying(?:\s*\(\s*\d+\s*\))?
      | bit\s+varying(?:\s*\(\s*\d+\s*\))?
      | interval(?:\s+(?:year|month|day|hour|minute|second)
                   (?:\s+to\s+(?:month|day|hour|minute|second))?)?
                 (?:\s*\(\s*\d+\s*\))?
      | (?:"(?:[^"]|"")+"|[A-Za-z_][\w$]*)
        (?:\s*\.\s*(?:"(?:[^"]|"")+"|[A-Za-z_][\w$]*))?
        (?:\s*\(\s*[\d\s,]+\))?
    )
    (?:\s*\[\s*\d*\s*\]|\s+array)*
    """, re.VERBOSE)


def parse_type_phrase(s, pos=0):
    """从 s[pos:] 解析类型短语，返回 (归一类型, form, 新位置)。"""
    m = _TYPE_PHRASE_RE.match(s, pos)
    if not m or not m.group(0).strip():
        raise ParseError("无法解析列类型: %r" % s[pos:pos + 60])
    raw = m.group(0).strip()
    # interval 字段短语里可能误吞后续约束词，interval 本身已在正则内限定
    norm, form = normalize_type(raw)
    return norm, form, m.end()


# ---------------------------------------------------------------------------
# 列定义 / 约束定义解析
# ---------------------------------------------------------------------------

# DEFAULT 表达式的结束关键词（顶层）
_DEFAULT_END_KW = ("not null", "null", "primary key", "unique", "check",
                   "references", "constraint", "generated", "collate")


def _take_default_expr(rest):
    """rest 以 DEFAULT 之后的内容开头，截取默认值表达式，返回 (expr, 剩余)。"""
    depth, i, n = 0, 0, len(rest)
    while i < n:
        ch = rest[i]
        if ch == "'":
            i = _scan_string(rest, i)
            continue
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        elif depth == 0 and (ch.isalpha() or ch == "_"):
            tail = rest[i:].lower()
            for kw in _DEFAULT_END_KW:
                if tail.startswith(kw) and (
                        len(tail) == len(kw)
                        or not (tail[len(kw)].isalnum()
                                or tail[len(kw)] == "_")):
                    # 'null' 作为默认值本身时不截断（DEFAULT NULL ...）
                    if kw == "null" and rest[:i].strip() == "":
                        break
                    return rest[:i].strip(), rest[i:]
            while i < n and (rest[i].isalnum() or rest[i] == "_"):
                i += 1
            continue
        i += 1
    return rest.strip(), ""


def parse_column_def(item):
    """解析一条列定义，返回 (Column, [内联约束])。"""
    name, pos = parse_qualified_name(item.strip(), 0)
    rest = item.strip()[pos:].strip()
    if not rest:
        raise ParseError("列 %s 缺少类型" % name)
    col_type, form, tpos = parse_type_phrase(rest, 0)
    rest = rest[tpos:].strip()
    col = Column(name=name, type=col_type, form=form)
    if form == "serial":
        col.default = "nextval(<seq>)"
        col.nullable = False
    constraints = []
    # 逐段消费列级约束/修饰，顺序不限
    while rest:
        low = rest.lower()
        m = re.match(r"constraint\s+", low)
        cname = None
        if m:
            cname, p = parse_qualified_name(rest, m.end())
            rest = rest[p:].strip()
            low = rest.lower()
        if low.startswith("not null"):
            col.nullable = False
            rest = rest[len("not null"):].strip()
        elif re.match(r"null\b", low):
            col.nullable = True
            rest = rest[len("null"):].strip()
        elif low.startswith("default"):
            expr, rest = _take_default_expr(rest[len("default"):].strip())
            col.default = normalize_default(expr, col_type)
            rest = rest.strip()
        elif low.startswith("primary key"):
            col.nullable = False
            constraints.append(Constraint("primary_key", cname, (name,)))
            rest = rest[len("primary key"):].strip()
        elif re.match(r"unique\b", low):
            constraints.append(Constraint("unique", cname, (name,)))
            rest = rest[len("unique"):].strip()
            rest = re.sub(r"(?i)^nulls\s+(?:not\s+)?distinct\s*", "",
                          rest).strip()
        elif low.startswith("check"):
            con, rest = _parse_check(rest, cname)
            constraints.append(con)
        elif low.startswith("references"):
            con, rest = _parse_references(rest, cname, (name,))
            constraints.append(con)
        elif low.startswith("generated"):
            rest = _parse_generated(rest, col)
        elif low.startswith("collate"):
            m2 = re.match(r"(?i)collate\s+(?:\"[^\"]+\"|[\w$]+)\s*", rest)
            rest = rest[m2.end():].strip() if m2 else ""
        else:
            raise ParseError("无法解析列 %s 的修饰: %r" % (name, rest[:60]))
    return col, constraints


def _parse_generated(rest, col):
    """GENERATED {ALWAYS|BY DEFAULT} AS IDENTITY [...] /
    GENERATED ALWAYS AS (expr) STORED。返回剩余文本。"""
    m = re.match(r"(?i)generated\s+(?:always|by\s+default)\s+as\s+identity\b",
                 rest)
    if m:
        col.form = "identity"
        col.default = "nextval(<seq>)"
        col.nullable = False
        tail = rest[m.end():].strip()
        if tail.startswith("("):      # 序列选项 (START WITH ...)，忽略
            tail = tail[find_matching_paren(tail, 0) + 1:].strip()
        return tail
    m = re.match(r"(?i)generated\s+always\s+as\s*", rest)
    if m:
        tail = rest[m.end():].strip()
        if tail.startswith("("):
            end = find_matching_paren(tail, 0)
            expr = tail[1:end]
            col.default = "generated:" + (normalize_expr(expr) or "")
            tail = tail[end + 1:].strip()
            tail = re.sub(r"(?i)^stored\b\s*", "", tail).strip()
            return tail
    raise ParseError("无法解析 GENERATED 子句: %r" % rest[:60])


def _parse_check(rest, cname):
    m = re.match(r"(?i)check\s*", rest)
    tail = rest[m.end():].strip()
    if not tail.startswith("("):
        raise ParseError("CHECK 缺少括号表达式: %r" % rest[:60])
    end = find_matching_paren(tail, 0)
    expr = normalize_expr(tail[1:end]) or ""
    tail = tail[end + 1:].strip()
    tail = re.sub(r"(?i)^no\s+inherit\b\s*", "", tail).strip()
    return Constraint("check", cname, (), expr), tail


def _parse_references(rest, cname, columns):
    m = re.match(r"(?i)references\s+", rest)
    tail = rest[m.end():].strip()
    ref_table, p = parse_qualified_name(tail, 0)
    tail = tail[p:].strip()
    ref_cols = ()
    if tail.startswith("("):
        end = find_matching_paren(tail, 0)
        ref_cols = tuple(unquote_ident(c)
                         for c in split_top_level(tail[1:end]))
        tail = tail[end + 1:].strip()
    # MATCH / ON DELETE / ON UPDATE / DEFERRABLE 等尾部修饰
    match = "simple"
    on_delete = on_update = "no action"
    while tail:
        mm = re.match(r"(?i)match\s+(full|partial|simple)\b\s*", tail)
        if mm:
            match = mm.group(1).lower()
            tail = tail[mm.end():].strip()
            continue
        mm = re.match(r"(?i)on\s+(delete|update)\s+", tail)
        if mm:
            action, tail = _parse_fk_action(tail[mm.end():].strip())
            if mm.group(1).lower() == "delete":
                on_delete = action
            else:
                on_update = action
            continue
        mm = re.match(r"(?i)(?:not\s+)?deferrable\b\s*"
                      r"(?:initially\s+(?:deferred|immediate)\b\s*)?", tail)
        if mm:
            tail = tail[mm.end():].strip()
            continue
        mm = re.match(r"(?i)initially\s+(?:deferred|immediate)\b\s*", tail)
        if mm:
            tail = tail[mm.end():].strip()
            continue
        mm = re.match(r"(?i)not\s+valid\b\s*", tail)
        if mm:
            tail = tail[mm.end():].strip()
            continue
        break
    definition = "%s(%s) match=%s on_delete=%s on_update=%s" % (
        ref_table, ",".join(ref_cols), match, on_delete, on_update)
    return (Constraint("foreign_key", cname, tuple(columns), definition,
                       ref_table, ref_cols), tail)


def _parse_fk_action(tail):
    m = re.match(r"(?i)(cascade|restrict|no\s+action|set\s+null|set\s+default)\b",
                 tail)
    if not m:
        raise ParseError("无法解析 FK 动作: %r" % tail[:40])
    action = re.sub(r"\s+", " ", m.group(1).lower())
    rest = tail[m.end():].strip()
    if rest.startswith("("):          # SET NULL (col,...) 形态
        end = find_matching_paren(rest, 0)
        cols = ",".join(unquote_ident(c)
                        for c in split_top_level(rest[1:end]))
        action += "(%s)" % cols
        rest = rest[end + 1:].strip()
    return action, rest


def _include_suffix(tail):
    """列清单之后的 INCLUDE (...) 归一为定义后缀，无则空串。"""
    tail = tail.strip()
    if not tail.startswith("("):
        return ""
    rest = tail[find_matching_paren(tail, 0) + 1:].strip()
    m = re.match(r"(?is)include\s*", rest)
    if m and rest[m.end():].strip().startswith("("):
        t2 = rest[m.end():].strip()
        e2 = find_matching_paren(t2, 0)
        cols = ",".join(unquote_ident(c)
                        for c in split_top_level(t2[1:e2]))
        return " include(%s)" % cols
    return ""


def parse_constraint_def(text, cname=None):
    """解析表级约束定义（PRIMARY KEY/UNIQUE/CHECK/FOREIGN KEY/EXCLUDE）。"""
    s = text.strip()
    low = s.lower()
    m = re.match(r"constraint\s+", low)
    if m:
        cname, p = parse_qualified_name(s, m.end())
        s = s[p:].strip()
        low = s.lower()
    # 尾部状态修饰不参与比对
    s = re.sub(r"(?i)\s+(?:not\s+valid|(?:not\s+)?deferrable"
               r"(?:\s+initially\s+(?:deferred|immediate))?"
               r"|initially\s+(?:deferred|immediate))\s*$", "", s).strip()
    low = s.lower()
    if low.startswith("primary key"):
        tail = s[len("primary key"):].strip()
        cols = _parse_col_list(tail)
        return Constraint("primary_key", cname, cols,
                          _include_suffix(tail))
    if re.match(r"unique\b", low):
        tail = s[len("unique"):].strip()
        nulls = ""
        mm = re.match(r"(?i)nulls\s+(not\s+)?distinct\b\s*", tail)
        if mm:
            nulls = "nulls not distinct" if mm.group(1) else "nulls distinct"
            tail = tail[mm.end():].strip()
        cols = _parse_col_list(tail)
        definition = (nulls + _include_suffix(tail)).strip()
        return Constraint("unique", cname, cols, definition)
    if low.startswith("check"):
        con, _ = _parse_check(s, cname)
        return con
    if low.startswith("foreign key"):
        tail = s[len("foreign key"):].strip()
        if not tail.startswith("("):
            raise ParseError("FOREIGN KEY 缺少列清单: %r" % s[:60])
        end = find_matching_paren(tail, 0)
        cols = tuple(unquote_ident(c)
                     for c in split_top_level(tail[1:end]))
        rest = tail[end + 1:].strip()
        if not rest.lower().startswith("references"):
            raise ParseError("FOREIGN KEY 缺少 REFERENCES: %r" % s[:60])
        con, _ = _parse_references(rest, cname, cols)
        return con
    if low.startswith("exclude"):
        return Constraint("exclude", cname, (), normalize_expr(s) or "")
    raise ParseError("无法解析约束定义: %r" % s[:80])


def _parse_col_list(tail):
    tail = tail.strip()
    if not tail.startswith("("):
        raise ParseError("期望列清单括号: %r" % tail[:60])
    end = find_matching_paren(tail, 0)
    cols = []
    for item in split_top_level(tail[1:end]):
        # 去掉 INCLUDE 之外的修饰：opclass / ASC / DESC / NULLS ..
        first = item.strip().split()[0] if item.strip() else ""
        cols.append(unquote_ident(first))
    return tuple(cols)


def _is_table_constraint(item):
    low = item.strip().lower()
    return bool(re.match(
        r"(constraint\s+(?:\"[^\"]+\"|[\w$]+)\s+)?"
        r"(primary\s+key|unique\b|check\b|foreign\s+key|exclude\b)", low))


# ---------------------------------------------------------------------------
# 语句应用：顺序把 CREATE / ALTER / DROP 作用到模型上
# ---------------------------------------------------------------------------

_IGNORE_PREFIXES = (
    "set ", "select ", "begin", "commit", "rollback", "start transaction",
    "create extension", "create schema", "grant ", "revoke ",
    "alter default privileges", "vacuum", "analyze",
)


def parse_schema(text, source="<input>"):
    """解析一份 DDL 文本为 Schema 模型。语法错误抛 ParseError。"""
    schema = Schema()
    for stmt in split_statements(text):
        _apply_statement(schema, stmt, source)
    return schema


def _warn(schema, source, stmt, why="未建模语句"):
    head = re.sub(r"\s+", " ", stmt.strip())[:100]
    schema.warnings.append("%s: %s: %s" % (source, why, head))


def _get_or_create_table(schema, name, source, stmt):
    tbl = schema.tables.get(name)
    if tbl is None:
        _warn(schema, source, stmt,
              "ALTER 引用了未定义的表 %s（按空表建模继续）" % name)
        tbl = Table(name)
        schema.tables[name] = tbl
    return tbl


def _apply_statement(schema, stmt, source):
    low = re.sub(r"\s+", " ", stmt.strip().lower())
    if low.startswith(_IGNORE_PREFIXES):
        return
    if re.match(r"create\s+(?:global\s+|local\s+)?(?:temp(?:orary)?\s+|"
                r"unlogged\s+)?table\b", low):
        _create_table(schema, stmt, source)
    elif re.match(r"drop\s+table\b", low):
        _drop_table(schema, stmt)
    elif re.match(r"alter\s+table\b", low):
        _alter_table(schema, stmt, source)
    elif re.match(r"create\s+(?:unique\s+)?index\b", low):
        _create_index(schema, stmt, source)
    elif re.match(r"drop\s+index\b", low):
        _drop_index(schema, stmt)
    elif re.match(r"create\s+sequence\b", low):
        m = re.search(r"(?i)create\s+sequence\s+(?:if\s+not\s+exists\s+)?",
                      stmt)
        name, _ = parse_qualified_name(stmt, m.end())
        schema.sequences.add(name)
    elif re.match(r"drop\s+sequence\b", low):
        m = re.search(r"(?i)drop\s+sequence\s+(?:if\s+exists\s+)?", stmt)
        for part in split_top_level(stmt[m.end():]):
            part = re.sub(r"(?i)\s+(cascade|restrict)\s*$", "", part).strip()
            if part:
                name, _ = parse_qualified_name(part, 0)
                schema.sequences.discard(name)
    elif re.match(r"alter\s+sequence\b", low):
        _alter_sequence(schema, stmt)
    elif re.match(r"comment\s+on\b", low):
        _comment_on(schema, stmt)
    elif re.match(r"alter\s+(?:index|view|sequence)\b.*\bowner\s+to\b", low):
        return
    else:
        _warn(schema, source, stmt)


def _create_table(schema, stmt, source):
    m = re.match(r"(?is)create\s+(?:global\s+|local\s+)?"
                 r"(?:temp(?:orary)?\s+|unlogged\s+)?table\s+"
                 r"(if\s+not\s+exists\s+)?", stmt)
    if_not_exists = bool(m.group(1))
    name, pos = parse_qualified_name(stmt, m.end())
    rest = stmt[pos:].strip()
    if not rest.startswith("("):
        # CREATE TABLE x AS SELECT / LIKE ... 等形态不建模
        _warn(schema, source, stmt, "CREATE TABLE 无列清单（AS/LIKE 形态）")
        if name not in schema.tables:
            schema.tables[name] = Table(name)
        return
    if name in schema.tables:
        if if_not_exists:
            return
        _warn(schema, source, stmt, "表 %s 重复 CREATE，后者覆盖前者" % name)
    end = find_matching_paren(rest, 0)
    body = rest[1:end]
    tbl = Table(name)
    for item in split_top_level(body):
        if re.match(r"(?i)like\b", item.strip()):
            _warn(schema, source, item, "CREATE TABLE 内 LIKE 子句未展开")
            continue
        if _is_table_constraint(item):
            tbl.constraints.append(parse_constraint_def(item))
        else:
            col, cons = parse_column_def(item)
            tbl.columns[col.name] = col
            tbl.constraints.extend(cons)
    # PK 列强制 NOT NULL
    pk = tbl.primary_key()
    if pk:
        for cname in pk.columns:
            if cname in tbl.columns:
                tbl.columns[cname].nullable = False
    schema.tables[name] = tbl
    # PARTITION BY / INHERITS / WITH / TABLESPACE 等尾部子句忽略
    # （分区父表只比列定义，见文件头边界说明）


def _drop_table(schema, stmt):
    m = re.match(r"(?is)drop\s+table\s+(?:if\s+exists\s+)?", stmt)
    tail = re.sub(r"(?i)\s+(cascade|restrict)\s*$", "",
                  stmt[m.end():].strip())
    for part in split_top_level(tail):
        name, _ = parse_qualified_name(part, 0)
        schema.tables.pop(name, None)
        schema.indexes = [ix for ix in schema.indexes if ix.table != name]


def _alter_table(schema, stmt, source):
    m = re.match(r"(?is)alter\s+table\s+(?:only\s+)?(if\s+exists\s+)?", stmt)
    if_exists = bool(m.group(1))
    name, pos = parse_qualified_name(stmt, m.end())
    rest = stmt[pos:].strip()
    if re.match(r"(?i)owner\s+to\b", rest):
        return
    if name not in schema.tables and if_exists:
        return
    tbl = _get_or_create_table(schema, name, source, stmt)
    for action in split_top_level(rest):
        _alter_table_action(schema, tbl, action.strip(), source, stmt)


def _alter_table_action(schema, tbl, action, source, stmt):
    low = action.lower()
    # ADD COLUMN
    m = re.match(r"(?is)add\s+column\s+(if\s+not\s+exists\s+)?", action)
    if m:
        col, cons = parse_column_def(action[m.end():].strip())
        if col.name in tbl.columns and m.group(1):
            return
        tbl.columns[col.name] = col
        tbl.constraints.extend(cons)
        return
    # DROP COLUMN
    m = re.match(r"(?is)drop\s+column\s+(?:if\s+exists\s+)?", action)
    if m:
        cname, _ = parse_qualified_name(action, m.end())
        tbl.columns.pop(cname, None)
        tbl.constraints = [c for c in tbl.constraints
                           if cname not in c.columns]
        return
    # ALTER COLUMN ...
    m = re.match(r"(?is)alter\s+(?:column\s+)?", action)
    if m and not re.match(r"(?is)alter\s+constraint\b", action):
        _alter_column(schema, tbl, action[m.end():].strip(), source, stmt)
        return
    # ADD CONSTRAINT / ADD PRIMARY KEY|UNIQUE|CHECK|FOREIGN KEY
    if re.match(r"(?is)add\s+(constraint\b|primary\s+key|unique\b|check\b|"
                r"foreign\s+key|exclude\b)", action):
        con = parse_constraint_def(re.sub(r"(?is)^add\s+", "", action))
        # 同名约束重复 ADD 时后者替换前者（增量重放幂等）
        if con.name:
            tbl.constraints = [c for c in tbl.constraints
                               if c.name != con.name]
        if con.kind == "primary_key":
            tbl.constraints = [c for c in tbl.constraints
                               if c.kind != "primary_key"]
            for cname in con.columns:
                if cname in tbl.columns:
                    tbl.columns[cname].nullable = False
        tbl.constraints.append(con)
        return
    # DROP CONSTRAINT
    m = re.match(r"(?is)drop\s+constraint\s+(?:if\s+exists\s+)?", action)
    if m:
        cname, _ = parse_qualified_name(action, m.end())
        before = len(tbl.constraints)
        tbl.constraints = [c for c in tbl.constraints if c.name != cname]
        if len(tbl.constraints) == before:
            _warn(schema, source, stmt,
                  "DROP CONSTRAINT %s 在表 %s 上不存在（可能为自动命名）"
                  % (cname, tbl.name))
        return
    # RENAME TO / RENAME COLUMN a TO b / RENAME a TO b
    m = re.match(r"(?is)rename\s+to\s+", action)
    if m:
        new_name, _ = parse_qualified_name(action, m.end())
        del schema.tables[tbl.name]
        for ix in schema.indexes:
            if ix.table == tbl.name:
                ix.table = new_name
        for other in schema.tables.values():
            for c in other.constraints:
                if c.ref_table == tbl.name:
                    c.ref_table = new_name
                    c.definition = re.sub(
                        r"^%s\(" % re.escape(tbl.name),
                        "%s(" % new_name, c.definition)
        tbl.name = new_name
        schema.tables[new_name] = tbl
        return
    m = re.match(r"(?is)rename\s+(?:column\s+)?", action)
    if m:
        old, p = parse_qualified_name(action, m.end())
        m2 = re.match(r"(?is)\s*to\s+", action[p:])
        if m2:
            new, _ = parse_qualified_name(action, p + m2.end())
            if old in tbl.columns:
                rebuilt = {}
                for k, v in tbl.columns.items():
                    if k == old:
                        v.name = new
                        rebuilt[new] = v
                    else:
                        rebuilt[k] = v
                tbl.columns = rebuilt
            for c in tbl.constraints:
                c.columns = tuple(new if x == old else x
                                  for x in c.columns)
            for ix in schema.indexes:
                if ix.table == tbl.name:
                    ix.columns = tuple(new if x == old else x
                                       for x in ix.columns)
            return
    # 已知但不影响结构比对的动作：静默忽略
    if re.match(r"(?is)(owner\s+to|enable|disable|force|no\s+force|"
                r"set\s*\(|reset\s*\(|cluster\s+on|set\s+without\s+cluster|"
                r"set\s+tablespace|replica\s+identity|validate\s+constraint|"
                r"alter\s+constraint)\b", action):
        return
    _warn(schema, source, stmt, "未识别的 ALTER TABLE 动作: %s"
          % re.sub(r"\s+", " ", action)[:80])


def _alter_column(schema, tbl, rest, source, stmt):
    cname, pos = parse_qualified_name(rest, 0)
    tail = rest[pos:].strip()
    col = tbl.columns.get(cname)
    if col is None:
        _warn(schema, source, stmt,
              "ALTER COLUMN %s.%s 不存在（按占位列建模）" % (tbl.name, cname))
        col = Column(cname, "text")
        tbl.columns[cname] = col
    low = tail.lower()
    # [SET DATA] TYPE type [USING expr] / type（裸类型写法）
    m = re.match(r"(?is)(?:set\s+data\s+type|type)\s+", tail)
    if m:
        col_type, form, _ = parse_type_phrase(tail, m.end())
        col.type = col_type
        if form:
            col.form = form
        return
    if re.match(r"(?is)set\s+not\s+null\b", tail):
        col.nullable = False
        return
    if re.match(r"(?is)drop\s+not\s+null\b", tail):
        col.nullable = True
        return
    m = re.match(r"(?is)set\s+default\s+", tail)
    if m:
        col.default = normalize_default(tail[m.end():].strip(), col.type)
        return
    if re.match(r"(?is)drop\s+default\b", tail):
        col.default = None
        if col.form == "serial":
            col.form = None
        return
    # ADD GENERATED ... AS IDENTITY / SET GENERATED ...（identity 增改）
    m = re.match(r"(?is)(?:add|set)\s+generated\s+", tail)
    if m:
        _parse_generated("generated " + tail[m.end():].strip(), col)
        return
    if re.match(r"(?is)drop\s+identity\b", tail):
        if col.form == "identity":
            col.form = None
            col.default = None
        return
    if re.match(r"(?is)set\s+(statistics|storage)\b", tail):
        return
    # 裸类型写法：ALTER COLUMN c varchar(64)（部分增量脚本的简写）
    try:
        col_type, form, tpos = parse_type_phrase(tail, 0)
        if tail[tpos:].strip() == "" or re.match(
                r"(?is)using\b", tail[tpos:].strip()):
            col.type = col_type
            if form:
                col.form = form
            return
    except ParseError:
        pass
    _warn(schema, source, stmt, "未识别的 ALTER COLUMN 动作: %s.%s %s"
          % (tbl.name, cname, re.sub(r"\s+", " ", tail)[:60]))


def _normalize_index_item(item):
    s = item.strip()
    s = strip_outer_parens(s)
    s = normalize_expr(s) or ""
    # COLLATE 不参与比对；ASC 为默认方向，去掉
    s = re.sub(r"\s+collate\s+[\w$]+", "", s)
    s = re.sub(r"\s+asc(?=\s|$)", "", s)
    return s


def _create_index(schema, stmt, source):
    m = re.match(r"(?is)create\s+(unique\s+)?index\s+(?:concurrently\s+)?"
                 r"(if\s+not\s+exists\s+)?", stmt)
    unique = bool(m.group(1))
    if_not_exists = bool(m.group(2))
    rest = stmt[m.end():].strip()
    name = None
    if not re.match(r"(?i)on\b", rest):
        name, pos = parse_qualified_name(rest, 0)
        rest = rest[pos:].strip()
    m2 = re.match(r"(?is)on\s+(?:only\s+)?", rest)
    if not m2:
        raise ParseError("CREATE INDEX 缺少 ON: %r" % stmt[:80])
    table, pos = parse_qualified_name(rest, m2.end())
    rest = rest[pos:].strip()
    method = "btree"
    m3 = re.match(r"(?is)using\s+([\w$]+)\s*", rest)
    if m3:
        method = m3.group(1).lower()
        rest = rest[m3.end():].strip()
    if not rest.startswith("("):
        raise ParseError("CREATE INDEX 缺少列清单: %r" % stmt[:80])
    end = find_matching_paren(rest, 0)
    columns = tuple(_normalize_index_item(c)
                    for c in split_top_level(rest[1:end]))
    tail = rest[end + 1:].strip()
    include = ()
    where = None
    # INCLUDE (...) / WITH (...) / TABLESPACE x / WHERE pred 顺序不限于此
    while tail:
        mm = re.match(r"(?is)include\s*", tail)
        if mm and tail[mm.end():].strip().startswith("("):
            t2 = tail[mm.end():].strip()
            e2 = find_matching_paren(t2, 0)
            include = tuple(unquote_ident(c)
                            for c in split_top_level(t2[1:e2]))
            tail = t2[e2 + 1:].strip()
            continue
        mm = re.match(r"(?is)with\s*", tail)
        if mm and tail[mm.end():].strip().startswith("("):
            t2 = tail[mm.end():].strip()
            e2 = find_matching_paren(t2, 0)
            tail = t2[e2 + 1:].strip()
            continue
        mm = re.match(r"(?is)tablespace\s+[\w$\"]+\s*", tail)
        if mm:
            tail = tail[mm.end():].strip()
            continue
        mm = re.match(r"(?is)where\s+", tail)
        if mm:
            where = normalize_expr(tail[mm.end():].strip())
            tail = ""
            continue
        _warn(schema, source, stmt,
              "CREATE INDEX 未识别尾部: %s" % tail[:60])
        break
    if name and any(ix.name == name for ix in schema.indexes):
        if if_not_exists:
            return
        schema.indexes = [ix for ix in schema.indexes if ix.name != name]
    schema.indexes.append(Index(name, table, unique, method, columns,
                                where, include))


def _drop_index(schema, stmt):
    m = re.match(r"(?is)drop\s+index\s+(?:concurrently\s+)?"
                 r"(?:if\s+exists\s+)?", stmt)
    tail = re.sub(r"(?i)\s+(cascade|restrict)\s*$", "",
                  stmt[m.end():].strip())
    for part in split_top_level(tail):
        name, _ = parse_qualified_name(part, 0)
        schema.indexes = [ix for ix in schema.indexes if ix.name != name]


def _alter_sequence(schema, stmt):
    # ALTER SEQUENCE x OWNED BY tbl.col -> 标注该列 serial 形态；
    # OWNED BY NONE / RESTART / SET 等其余形态忽略（序列名差异不比对）
    m = re.search(r"(?is)owned\s+by\s+", stmt)
    if not m:
        return
    tail = stmt[m.end():].strip()
    if tail.lower().startswith("none"):
        return
    # tbl.col（可能带 schema 前缀，共三段）
    parts = [unquote_ident(p) for p in tail.split(".")]
    if len(parts) >= 2:
        table, column = parts[-2], parts[-1]
        tbl = schema.tables.get(table)
        if tbl and column in tbl.columns:
            col = tbl.columns[column]
            if col.form is None:
                col.form = "serial"
            if col.default is None:
                col.default = "nextval(<seq>)"


def _comment_on(schema, stmt):
    m = re.match(r"(?is)comment\s+on\s+(\w+)\s+", stmt)
    if not m:
        return
    kind = m.group(1).lower()
    rest = stmt[m.end():].strip()
    # 目标：表名 / tbl.col / 索引名 / CONSTRAINT name ON tbl
    if kind == "constraint":
        mm = re.match(r"(?is)(.+?)\s+on\s+(.+?)\s+is\s+(.+)$", rest)
        if not mm:
            return
        target = "constraint %s on %s" % (
            unquote_ident(mm.group(1).strip()),
            parse_qualified_name(mm.group(2).strip(), 0)[0])
        value = mm.group(3).strip()
    else:
        mm = re.match(r"(?is)(.+?)\s+is\s+(.+)$", rest)
        if not mm:
            return
        raw_target = mm.group(1).strip()
        parts = [unquote_ident(p) for p in raw_target.split(".")]
        # 去掉 schema 段：table -> 末段；column -> 末两段
        keep = 2 if kind == "column" else 1
        target = "%s %s" % (kind, ".".join(parts[-keep:]))
        value = mm.group(2).strip()
    if value.lower() == "null":
        schema.comments.pop(target, None)
    else:
        schema.comments[target] = value


# ---------------------------------------------------------------------------
# 比对
# ---------------------------------------------------------------------------

def _entry(kind, table, message, column=None, a=None, b=None):
    e = {"kind": kind, "table": table, "message": message}
    if column is not None:
        e["column"] = column
    if a is not None:
        e["a"] = a
    if b is not None:
        e["b"] = b
    return e


def _describe_index(ix):
    s = "%s%s index %s on %s(%s)" % (
        "unique " if ix.unique else "", ix.method,
        ix.name or "<unnamed>", ix.table, ", ".join(ix.columns))
    if ix.include:
        s += " include(%s)" % ", ".join(ix.include)
    if ix.where:
        s += " where %s" % ix.where
    return s


def _describe_constraint(c):
    if c.kind == "primary_key":
        body = "primary key (%s)%s" % (", ".join(c.columns), c.definition)
    elif c.kind == "unique":
        body = "unique (%s)%s" % (", ".join(c.columns),
                                  (" " + c.definition) if c.definition
                                  else "")
    elif c.kind == "check":
        body = "check (%s)" % c.definition
    elif c.kind == "foreign_key":
        body = "foreign key (%s) references %s" % (
            ", ".join(c.columns), c.definition)
    else:
        body = c.definition or c.kind
    return "%s%s" % (("%s: " % c.name) if c.name else "", body)


def _constraint_key(c):
    if c.kind == "primary_key":
        return (c.kind, tuple(sorted(c.columns)))
    if c.kind == "unique":
        return (c.kind, c.columns, c.definition)
    if c.kind == "foreign_key":
        return (c.kind, c.columns, c.definition)
    return (c.kind, c.definition)


def compare(a, b, with_comments=False):
    """比对两个 Schema，返回报告 dict（diffs / infos / summary）。"""
    diffs = {"tables": [], "columns": [], "indexes": [],
             "constraints": [], "comments": []}
    infos = []

    a_tables, b_tables = set(a.tables), set(b.tables)
    for name in sorted(a_tables - b_tables):
        diffs["tables"].append(_entry(
            "only_in_a", name,
            "[A有B无] 表 `%s`：B 缺失" % name))
    for name in sorted(b_tables - a_tables):
        diffs["tables"].append(_entry(
            "only_in_b", name,
            "[B有A无] 表 `%s`：B 多余" % name))
    common = sorted(a_tables & b_tables)

    # ---- 列 ----
    for tname in common:
        ta, tb = a.tables[tname], b.tables[tname]
        for cname in ta.columns:
            if cname not in tb.columns:
                diffs["columns"].append(_entry(
                    "only_in_a", tname,
                    "[A有B无] 列 `%s.%s`：B 缺失" % (tname, cname),
                    column=cname))
        for cname in tb.columns:
            if cname not in ta.columns:
                diffs["columns"].append(_entry(
                    "only_in_b", tname,
                    "[B有A无] 列 `%s.%s`：B 多余" % (tname, cname),
                    column=cname))
        for cname in ta.columns:
            if cname not in tb.columns:
                continue
            ca, cb = ta.columns[cname], tb.columns[cname]
            if ca.type != cb.type:
                diffs["columns"].append(_entry(
                    "type_differs", tname,
                    "[类型不同] 列 `%s.%s`：A=%s → B=%s"
                    % (tname, cname, ca.type, cb.type),
                    column=cname, a=ca.type, b=cb.type))
            if ca.nullable != cb.nullable:
                diffs["columns"].append(_entry(
                    "nullable_differs", tname,
                    "[可空不同] 列 `%s.%s`：A=%s → B=%s"
                    % (tname, cname,
                       "NULL" if ca.nullable else "NOT NULL",
                       "NULL" if cb.nullable else "NOT NULL"),
                    column=cname,
                    a="null" if ca.nullable else "not null",
                    b="null" if cb.nullable else "not null"))
            if ca.default != cb.default:
                diffs["columns"].append(_entry(
                    "default_differs", tname,
                    "[默认值不同] 列 `%s.%s`：A=%s → B=%s"
                    % (tname, cname, ca.default, cb.default),
                    column=cname, a=ca.default, b=cb.default))
            elif ca.form != cb.form and (ca.form or cb.form):
                # 自增形态标注：serial / identity / 裸 nextval 之间互转
                # 且默认值已归一相等时只报 info，不算差异
                infos.append(_entry(
                    "autoincrement_form", tname,
                    "[info] 列 `%s.%s` 自增形态不同：A=%s → B=%s"
                    "（默认值已归一相等）"
                    % (tname, cname, ca.form or "nextval-default",
                       cb.form or "nextval-default"),
                    column=cname, a=ca.form, b=cb.form))

    # ---- 约束（先于索引，供唯一约束↔唯一索引跨形态匹配）----
    unmatched_cons_a, unmatched_cons_b = [], []   # (table, Constraint)
    for tname in common:
        ta, tb = a.tables[tname], b.tables[tname]
        pka, pkb = ta.primary_key(), tb.primary_key()
        if (pka is None) != (pkb is None):
            diffs["constraints"].append(_entry(
                "primary_key_differs", tname,
                "[PK不同] 表 `%s`：A=%s → B=%s"
                % (tname,
                   _describe_constraint(pka) if pka else "<无>",
                   _describe_constraint(pkb) if pkb else "<无>")))
        elif pka and pkb:
            if set(pka.columns) != set(pkb.columns) or \
                    pka.definition != pkb.definition:
                diffs["constraints"].append(_entry(
                    "primary_key_differs", tname,
                    "[PK不同] 表 `%s`：A=%s → B=%s"
                    % (tname, _describe_constraint(pka),
                       _describe_constraint(pkb))))
            elif pka.columns != pkb.columns:
                infos.append(_entry(
                    "primary_key_column_order", tname,
                    "[info] 表 `%s` PK 列集相同但列序不同：A=(%s) → B=(%s)"
                    % (tname, ", ".join(pka.columns),
                       ", ".join(pkb.columns))))
            elif pka.name and pkb.name and pka.name != pkb.name:
                infos.append(_entry(
                    "constraint_renamed", tname,
                    "[info] 表 `%s` PK 约束改名：A=%s → B=%s"
                    % (tname, pka.name, pkb.name)))
        rest_a = [c for c in ta.constraints if c.kind != "primary_key"]
        rest_b = [c for c in tb.constraints if c.kind != "primary_key"]
        used_b = [False] * len(rest_b)
        left_a = []
        for ca in rest_a:
            hit = None
            for i, cb in enumerate(rest_b):
                if not used_b[i] and _constraint_key(ca) == \
                        _constraint_key(cb):
                    hit = i
                    break
            if hit is None:
                left_a.append(ca)
            else:
                used_b[hit] = True
                cb = rest_b[hit]
                if ca.name and cb.name and ca.name != cb.name:
                    infos.append(_entry(
                        "constraint_renamed", tname,
                        "[info] 表 `%s` 约束改名（定义相同）：A=%s → B=%s"
                        % (tname, ca.name, cb.name)))
        left_b = [cb for i, cb in enumerate(rest_b) if not used_b[i]]
        # 同名同类但定义不同：合并报一条「定义不同」
        still_a = []
        for ca in left_a:
            pair = None
            if ca.name:
                for cb in left_b:
                    if cb.name == ca.name and cb.kind == ca.kind:
                        pair = cb
                        break
            if pair is not None:
                left_b.remove(pair)
                diffs["constraints"].append(_entry(
                    "definition_differs", tname,
                    "[约束定义不同] 表 `%s`：A=%s → B=%s"
                    % (tname, _describe_constraint(ca),
                       _describe_constraint(pair))))
            else:
                still_a.append(ca)
        unmatched_cons_a.extend((tname, c) for c in still_a)
        unmatched_cons_b.extend((tname, c) for c in left_b)

    # ---- 索引（只比共同表；缺失表的索引不重复报）----
    idx_a = [ix for ix in a.indexes if ix.table in common]
    idx_b = [ix for ix in b.indexes if ix.table in common]
    used_b = [False] * len(idx_b)
    left_idx_a = []
    for ia in idx_a:
        hit = None
        for i, ib in enumerate(idx_b):
            if not used_b[i] and ia.key() == ib.key():
                hit = i
                break
        if hit is None:
            left_idx_a.append(ia)
        else:
            used_b[hit] = True
            ib = idx_b[hit]
            if ia.name and ib.name and ia.name != ib.name:
                infos.append(_entry(
                    "index_renamed", ia.table,
                    "[info] 索引改名（定义相同）：A=%s → B=%s（表 `%s`）"
                    % (ia.name, ib.name, ia.table)))
    left_idx_b = [ib for i, ib in enumerate(idx_b) if not used_b[i]]

    # 唯一约束 ↔ 等价唯一索引跨形态匹配（baseline 常用 CREATE UNIQUE
    # INDEX、pg_dump 呈现为 UNIQUE 约束，反之亦然）：只报 info
    def _cross_match(unmatched_cons, left_idx, cons_side):
        remaining_cons = []
        for tname, con in unmatched_cons:
            hit = None
            if con.kind == "unique" and not con.definition:
                for ix in left_idx:
                    if (ix.table == tname and ix.unique
                            and ix.method == "btree" and ix.where is None
                            and not ix.include
                            and ix.columns == con.columns):
                        hit = ix
                        break
            if hit is not None:
                left_idx.remove(hit)
                infos.append(_entry(
                    "unique_constraint_vs_index", tname,
                    "[info] 表 `%s` 唯一性形态不同（%s 为 UNIQUE 约束、"
                    "另一侧为唯一索引 %s，列相同）"
                    % (tname, cons_side, hit.name or "<unnamed>")))
            else:
                remaining_cons.append((tname, con))
        return remaining_cons

    unmatched_cons_a = _cross_match(unmatched_cons_a, left_idx_b, "A")
    unmatched_cons_b = _cross_match(unmatched_cons_b, left_idx_a, "B")

    for tname, con in unmatched_cons_a:
        diffs["constraints"].append(_entry(
            "only_in_a", tname,
            "[A有B无] 约束 表 `%s`：%s（B 缺失）"
            % (tname, _describe_constraint(con))))
    for tname, con in unmatched_cons_b:
        diffs["constraints"].append(_entry(
            "only_in_b", tname,
            "[B有A无] 约束 表 `%s`：%s（B 多余）"
            % (tname, _describe_constraint(con))))

    # 索引剩余：同名定义不同 / 仅唯一性不同 各合并报一条
    still_idx_a = []
    for ia in left_idx_a:
        pair = None
        pair_kind = None
        for ib in left_idx_b:
            if ia.name and ib.name == ia.name and ib.table == ia.table:
                pair = ib
                only_unique = (ib.columns == ia.columns
                               and ib.method == ia.method
                               and ib.where == ia.where
                               and ib.include == ia.include
                               and ib.unique != ia.unique)
                pair_kind = "unique_differs" if only_unique \
                    else "definition_differs"
                break
        if pair is None:
            for ib in left_idx_b:
                if (ib.table == ia.table and ib.columns == ia.columns
                        and ib.method == ia.method and ib.where == ia.where
                        and ib.include == ia.include
                        and ib.unique != ia.unique):
                    pair, pair_kind = ib, "unique_differs"
                    break
        if pair is not None:
            left_idx_b.remove(pair)
            label = "索引唯一性不同" if pair_kind == "unique_differs" \
                else "索引定义不同"
            diffs["indexes"].append(_entry(
                pair_kind, ia.table,
                "[%s] A=%s → B=%s"
                % (label, _describe_index(ia), _describe_index(pair))))
        else:
            still_idx_a.append(ia)
    for ia in still_idx_a:
        diffs["indexes"].append(_entry(
            "only_in_a", ia.table,
            "[A有B无] 索引 %s（B 缺失）" % _describe_index(ia)))
    for ib in left_idx_b:
        diffs["indexes"].append(_entry(
            "only_in_b", ib.table,
            "[B有A无] 索引 %s（B 多余）" % _describe_index(ib)))

    # ---- 注释（--with-comments 时）----
    if with_comments:
        for target in sorted(set(a.comments) | set(b.comments)):
            va, vb = a.comments.get(target), b.comments.get(target)
            if va == vb:
                continue
            if vb is None:
                diffs["comments"].append(_entry(
                    "only_in_a", target,
                    "[A有B无] 注释 %s：A=%s" % (target, va)))
            elif va is None:
                diffs["comments"].append(_entry(
                    "only_in_b", target,
                    "[B有A无] 注释 %s：B=%s" % (target, vb)))
            else:
                diffs["comments"].append(_entry(
                    "comment_differs", target,
                    "[注释不同] %s：A=%s → B=%s" % (target, va, vb)))

    summary = {
        "tables": len(diffs["tables"]),
        "columns": len(diffs["columns"]),
        "indexes": len(diffs["indexes"]),
        "constraints": len(diffs["constraints"]),
        "comments": len(diffs["comments"]),
        "infos": len(infos),
        "warnings_a": len(a.warnings),
        "warnings_b": len(b.warnings),
    }
    summary["total_diffs"] = (summary["tables"] + summary["columns"]
                              + summary["indexes"] + summary["constraints"]
                              + summary["comments"])
    return {"summary": summary, "diffs": diffs, "infos": infos,
            "warnings": {"a": list(a.warnings), "b": list(b.warnings)}}


# ---------------------------------------------------------------------------
# 报告渲染 / CLI
# ---------------------------------------------------------------------------

def render_markdown(report, a_label, b_label, a_schema, b_schema,
                    with_comments=False):
    s = report["summary"]
    lines = []
    lines.append("# Schema 对账报告")
    lines.append("")
    lines.append("- A（仓内基线）：`%s`（%d 表 / %d 索引）"
                 % (a_label, len(a_schema.tables), len(a_schema.indexes)))
    lines.append("- B（生产 pg_dump）：`%s`（%d 表 / %d 索引）"
                 % (b_label, len(b_schema.tables), len(b_schema.indexes)))
    lines.append("- 结论：%s" % ("无差异" if s["total_diffs"] == 0
                                 else "有 %d 项差异" % s["total_diffs"]))
    lines.append("")
    lines.append("## 汇总")
    lines.append("")
    lines.append("| 类别 | 差异数 |")
    lines.append("| --- | ---: |")
    lines.append("| 表 | %d |" % s["tables"])
    lines.append("| 列 | %d |" % s["columns"])
    lines.append("| 索引 | %d |" % s["indexes"])
    lines.append("| 约束 | %d |" % s["constraints"])
    if with_comments:
        lines.append("| 注释 | %d |" % s["comments"])
    lines.append("| **合计** | **%d** |" % s["total_diffs"])
    lines.append("| info 提示（不算差异） | %d |" % s["infos"])
    lines.append("| 解析警告 A / B | %d / %d |"
                 % (s["warnings_a"], s["warnings_b"]))
    lines.append("")

    sections = [("## 1. 表差异", report["diffs"]["tables"]),
                ("## 2. 列差异", report["diffs"]["columns"]),
                ("## 3. 索引差异", report["diffs"]["indexes"]),
                ("## 4. 约束差异", report["diffs"]["constraints"])]
    if with_comments:
        sections.append(("## 5. 注释差异", report["diffs"]["comments"]))
    for title, entries in sections:
        lines.append(title)
        lines.append("")
        if entries:
            for e in entries:
                lines.append("- %s" % e["message"])
        else:
            lines.append("（无）")
        lines.append("")

    lines.append("## 信息提示（info，不算差异）")
    lines.append("")
    if report["infos"]:
        for e in report["infos"]:
            lines.append("- %s" % e["message"])
    else:
        lines.append("（无）")
    lines.append("")

    lines.append("## 解析警告（未建模/未识别语句）")
    lines.append("")
    warns = report["warnings"]["a"] + report["warnings"]["b"]
    if warns:
        for w in warns:
            lines.append("- %s" % w)
    else:
        lines.append("（无）")
    lines.append("")
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="PG schema 对账：A=仓内基线 baseline.sql，"
                    "B=生产 pg_dump --schema-only 输出。"
                    "退出码 0=无差异 1=有差异 2=解析/用法错误。")
    parser.add_argument("a", help="A 侧 DDL 文件（仓内基线+增量拼装）")
    parser.add_argument("b", help="B 侧 DDL 文件（pg_dump --schema-only）")
    parser.add_argument("--out", help="报告输出文件（默认 stdout）")
    parser.add_argument("--json", action="store_true",
                        help="输出机器可读 JSON（替代 Markdown）")
    parser.add_argument("--with-comments", action="store_true",
                        help="同时比对 COMMENT ON 注释（默认忽略）")
    args = parser.parse_args(argv)

    schemas = []
    for path in (args.a, args.b):
        try:
            with open(path, "r", encoding="utf-8") as fh:
                text = fh.read()
        except OSError as exc:
            print("错误：无法读取 %s：%s" % (path, exc), file=sys.stderr)
            return 2
        try:
            schemas.append(parse_schema(text, source=path))
        except ParseError as exc:
            print("错误：解析 %s 失败：%s" % (path, exc), file=sys.stderr)
            return 2
    a_schema, b_schema = schemas
    report = compare(a_schema, b_schema, with_comments=args.with_comments)

    if args.json:
        payload = {
            "a": {"path": args.a, "tables": len(a_schema.tables),
                  "indexes": len(a_schema.indexes)},
            "b": {"path": args.b, "tables": len(b_schema.tables),
                  "indexes": len(b_schema.indexes)},
            "summary": report["summary"],
            "diffs": report["diffs"],
            "infos": report["infos"],
            "warnings": report["warnings"],
        }
        output = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    else:
        output = render_markdown(report, args.a, args.b, a_schema,
                                 b_schema,
                                 with_comments=args.with_comments)
    if args.out:
        try:
            with open(args.out, "w", encoding="utf-8") as fh:
                fh.write(output)
        except OSError as exc:
            print("错误：无法写入 %s：%s" % (args.out, exc),
                  file=sys.stderr)
            return 2
    else:
        sys.stdout.write(output)
    return 0 if report["summary"]["total_diffs"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
