---
"@neo4j/graphql": minor
---

`DateTime` fields (including lists, relationship properties and aggregations) no longer use `apoc.date.convertFormat`. Values are returned from the database as they are and formatted by the `DateTime` scalar, which already returned ISO-8601 UTC strings and now also supports date times with a time zone id (for example `2024-01-01T12:00:00+01:00[Europe/London]`). `apoc.date.convertFormat` is no longer required by `checkNeo4jCompat`.
