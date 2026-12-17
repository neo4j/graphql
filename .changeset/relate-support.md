---
"@neo4j/graphql": minor
---

Support running against [Relate](https://github.com/relatedb/relate), an embedded openCypher database without APOC, out of the box:

- `DateTime` fields (including lists, relationship properties and aggregations) no longer use `apoc.date.convertFormat`, on any database. Values are returned as-is and formatted by the `DateTime` scalar, which now also supports date times with a time zone id.
- When the database reports itself as Relate (`dbms.components()` version ending in `-relate`):
    - `_PUSH`/`_POP` and `_INCREMENT`/`_ADD`/... operators skip the APOC NULL and 32 bit overflow checks. Pushing to a NULL list creates the list; popping from a NULL list or doing maths on a NULL property leaves it NULL.
    - `@authorization` validate rules throw a descriptive error, as they require `apoc.util.validate`. `@authorization` filter rules and `@authentication` are supported.
